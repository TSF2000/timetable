#!/usr/bin/env node
/**
 * 启动入口（稳定层）。
 *
 * 各服务器的 start.sh / start.ps1 / start.cmd 只负责定位自身目录并把
 * 服务器目录传进来，加载 env、准备 Node 运行时、init、run 的逻辑统一在这里：
 *   1. 加载 configs/default.env -> servers/<name>/env -> 进程环境变量
 *   2. 校验必填项，SESSION_SECRET 为空时自动生成并写回本机 env
 *   3. 准备 Node 运行时（不足时自动下载到 .runtime/node，并用 corepack 激活 pnpm）
 *   4. SKIP_INIT=1 时直接启动；否则执行轻量 init（不构建前端）
 *   5. 启动 API
 *
 * 用法：
 *   node scripts/deploy/launch.mjs --server-dir servers/prod
 *   node scripts/deploy/launch.mjs --check --server-dir servers/prod
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  WEB_ROOT,
  WEB_APP_DIR,
  log,
  resolveServerDir,
  loadEnv,
  validateEnv,
  generateSecret,
  upsertEnvValue,
  runCommand,
} from './common.mjs';
import { prepareNodeRuntime } from './node-runtime.mjs';

const argv = process.argv.slice(2);
const checkOnly = argv.includes('--check');
const serverDir = resolveServerDir(argv);

if (!serverDir) {
  log.error('未指定服务器目录（--server-dir）。请通过 servers/<name>/start.sh|ps1|cmd 启动。');
  process.exit(1);
}
log.info(`服务器目录：${serverDir}`);

const envPath = join(serverDir, 'env');
if (!existsSync(envPath)) {
  log.error(`未找到 ${envPath}，请复制 servers/_template/env.example 为 env 并填写。`);
  process.exit(1);
}

const { env, serverEnvPath } = loadEnv({ serverDir });

if (!env.SESSION_SECRET || !String(env.SESSION_SECRET).trim()) {
  const secret = generateSecret();
  env.SESSION_SECRET = secret;
  if (checkOnly) {
    log.info('SESSION_SECRET 为空：正式启动会自动生成并写回 env（--check 不写盘）');
  } else {
    upsertEnvValue(serverEnvPath, 'SESSION_SECRET', secret);
    log.info(`已自动生成 SESSION_SECRET 并写入 ${serverEnvPath}`);
  }
}

const { errors, warnings } = validateEnv(env);
warnings.forEach((warning) => log.warn(warning));
errors.forEach((error) => log.error(error));
if (!checkOnly && errors.length > 0) process.exit(1);

let runtime;
try {
  runtime = await prepareNodeRuntime({ checkOnly, env });
} catch (error) {
  log.error(error.message);
  process.exit(1);
}
runtime.env.SESSION_SECRET = env.SESSION_SECRET;

const skipInit = String(env.SKIP_INIT ?? '').trim() === '1';
const webDistPath = join(WEB_APP_DIR, 'dist');
const needsBuild = !existsSync(webDistPath);
const initPath = join(WEB_ROOT, 'scripts', 'deploy', 'init.mjs');
const runPath = join(WEB_ROOT, 'scripts', 'deploy', 'run.mjs');

if (checkOnly) {
  log.step('启动预检（--check）：不下载 Node、不安装、不构建、不迁移数据库、不启动服务');
  if (errors.length > 0) {
    log.step(`启动预检失败：${errors.length} 个问题`);
    process.exit(1);
  }

  if (runtime.nodePath) {
    try {
      await runCommand(
        runtime.nodePath,
        [initPath, '--check', '--no-build', '--server-dir', serverDir],
        { cwd: WEB_ROOT, env: runtime.env, shell: false },
      );
    } catch {
      log.error('初始化预检未通过，请先修复上述问题。');
      process.exit(1);
    }
  } else {
    log.warn('当前 Node 不满足要求；正式启动会先自动下载 Node 运行时，--check 跳过 init 预检。');
  }

  log.info(
    skipInit
      ? '启动计划：SKIP_INIT=1，直接运行 run'
      : needsBuild
        ? '启动计划：未找到前端构建产物，先执行 init（自动构建前端），再运行 run'
        : '启动计划：先执行轻量 init（前端已构建，跳过构建），再运行 run',
  );
  log.step('启动预检通过');
  process.exit(0);
}

if (skipInit) {
  log.info('SKIP_INIT=1，跳过初始化，直接启动服务');
  if (needsBuild) {
    log.warn(
      `未找到前端构建产物（${webDistPath}），根路径可能返回 404；` +
        '如需自动构建请去掉 SKIP_INIT，或先执行 update 入口',
    );
  }
} else {
  log.step(
    needsBuild
      ? '未找到前端构建产物，执行初始化并自动构建前端'
      : '执行轻量初始化（前端已构建，跳过构建）',
  );
  const initArgs = [initPath, '--server-dir', serverDir];
  if (!needsBuild) initArgs.push('--no-build');
  await runCommand(runtime.nodePath, initArgs, {
    cwd: WEB_ROOT,
    env: runtime.env,
    shell: false,
  });
}

log.step('启动服务');
const child = spawn(runtime.nodePath, [runPath, '--server-dir', serverDir], {
  cwd: WEB_ROOT,
  env: runtime.env,
  stdio: 'inherit',
  shell: false,
});

child.on('error', (error) => {
  log.error(`启动失败：${error.message}`);
  process.exit(1);
});

child.on('close', (code, signal) => {
  if (signal) log.warn(`API 已退出（信号 ${signal}）`);
  process.exit(code ?? 0);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    log.info(`收到 ${signal}，正在停止 API`);
    try {
      child.kill(signal);
    } catch {
      // 子进程可能已退出
    }
  });
}
