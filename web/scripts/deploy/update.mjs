#!/usr/bin/env node
/**
 * 发布入口（稳定层）。
 *
 * 各服务器的 update.sh / update.ps1 / update.cmd 只负责定位自身目录并调用本脚本。
 *
 * 正式发布：
 *   1. 校验本机配置与 Git 工作区
 *   2. git pull --ff-only（工作区有未提交改动或无法快进时直接中止，绝不 force）
 *   3. 准备 Node 运行时（不足时自动下载，并用 corepack 激活 pnpm）
 *   4. init：依赖、prisma generate、构建前端、迁移、种子
 *   5. 提示重启服务
 *
 * 预检（无副作用）：
 *   node scripts/deploy/update.mjs --check --server-dir servers/prod
 */
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  WEB_ROOT,
  log,
  resolveServerDir,
  loadEnv,
  validateEnv,
  generateSecret,
  upsertEnvValue,
  runCommand,
  runCapture,
} from './common.mjs';
import { prepareNodeRuntime } from './node-runtime.mjs';

const argv = process.argv.slice(2);
const checkOnly = argv.includes('--check');
const serverDir = resolveServerDir(argv);

const problems = [];

function addProblem(message) {
  problems.push(message);
  log.error(message);
}

function restartHint(name) {
  log.info('请重启服务使其生效：');
  log.info('  pm2:     pm2 restart timetable-api');
  log.info('  systemd: sudo systemctl restart timetable-api');
  log.info(`  前台:    SKIP_INIT=1 bash servers/${name}/start.sh`);
}

async function git(args, { allowFail = false } = {}) {
  try {
    const { stdout } = await runCapture('git', args, {
      cwd: WEB_ROOT,
      shell: process.platform === 'win32',
    });
    return stdout.trim();
  } catch (error) {
    if (allowFail) return null;
    throw error;
  }
}

async function main() {
  if (!serverDir) {
    addProblem('未指定服务器目录（--server-dir）。请通过 servers/<name>/update.sh|ps1|cmd 发布。');
  }

  const envPath = serverDir ? join(serverDir, 'env') : null;
  if (envPath && !existsSync(envPath)) {
    addProblem(`未找到 ${envPath}，请复制 servers/_template/env.example 为 env 并填写。`);
  }

  const { env, serverEnvPath } = loadEnv({ serverDir });

  if (!env.SESSION_SECRET || !String(env.SESSION_SECRET).trim()) {
    const secret = generateSecret();
    env.SESSION_SECRET = secret;
    if (checkOnly) {
      log.info('SESSION_SECRET 为空：正式发布会自动生成并写回 env（--check 不写盘）');
    } else if (serverEnvPath && existsSync(serverEnvPath)) {
      upsertEnvValue(serverEnvPath, 'SESSION_SECRET', secret);
      log.info(`已自动生成 SESSION_SECRET 并写入 ${serverEnvPath}`);
    }
  }

  const { errors, warnings } = validateEnv(env);
  errors.forEach(addProblem);
  warnings.forEach((warning) => log.warn(warning));

  let repoRoot = null;
  try {
    repoRoot = await git(['rev-parse', '--show-toplevel']);
  } catch (error) {
    addProblem(`当前目录不在 Git 仓库中，无法发布：${error.message}`);
  }

  let branch = null;
  let upstream = null;
  if (repoRoot) {
    const status = await git(['status', '--porcelain'], { allowFail: true });
    if (status === null) {
      addProblem('无法读取 Git 工作区状态');
    } else if (status) {
      const lines = status.split('\n');
      const shown = lines.slice(0, 10).map((line) => `  ${line}`).join('\n');
      addProblem(
        `工作区存在未提交改动，发布已中止（不会执行 git pull）。请先提交或清理后再试：\n${shown}${
          lines.length > 10 ? '\n  ...' : ''
        }`,
      );
    }

    branch = await git(['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
    upstream = await git(
      ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'],
      { allowFail: true },
    );
    if (!upstream) {
      addProblem('当前分支没有上游分支，无法执行 git pull --ff-only，请先设置 upstream。');
    }
  }

  if (checkOnly) {
    log.step('发布预检（--check）：不会下载 Node、不会执行 git pull、不会构建、不会迁移、不会启动服务');
    if (repoRoot) log.info(`仓库：${repoRoot}`);
    if (branch) log.info(`分支：${branch}${upstream ? ` -> ${upstream}` : ''}`);

    try {
      await prepareNodeRuntime({ checkOnly: true, env });
    } catch (error) {
      addProblem(error.message);
    }

    log.info('正式发布顺序：git pull --ff-only -> 准备 Node 运行时 -> init（依赖、prisma generate、构建、迁移、种子）');
    if (serverDir) restartHint(basename(serverDir));

    if (problems.length > 0) {
      log.step(`发布预检未通过：${problems.length} 个问题`);
      process.exit(1);
    }
    log.step('发布预检通过');
    return;
  }

  if (problems.length > 0 || !repoRoot) {
    log.step('发布已中止');
    process.exit(1);
  }

  const runtime = await prepareNodeRuntime({ checkOnly: false, env });
  runtime.env.SESSION_SECRET = env.SESSION_SECRET;

  log.step('拉取代码：git pull --ff-only');
  try {
    await runCommand('git', ['pull', '--ff-only'], { cwd: repoRoot, env: runtime.env });
  } catch {
    log.error('无法快进更新，发布已中止。请手动处理分支后重试（本脚本不会 force）。');
    process.exit(1);
  }

  log.step('执行发布初始化（依赖、prisma generate、构建前端、迁移、种子）');
  await runCommand(
    runtime.nodePath,
    [join(WEB_ROOT, 'scripts', 'deploy', 'init.mjs'), '--server-dir', serverDir],
    { cwd: WEB_ROOT, env: runtime.env, shell: false },
  );

  log.step('发布完成');
  restartHint(basename(serverDir));
}

main().catch((error) => {
  log.error(error.message ?? String(error));
  process.exit(1);
});
