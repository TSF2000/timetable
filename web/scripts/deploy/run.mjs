#!/usr/bin/env node
/**
 * 启动 API（API 自身托管 apps/web/dist，仅暴露 3000 端口）。
 *
 * 用法：
 *   node scripts/deploy/run.mjs --server-dir servers/prod
 *
 * 配置来源：configs/default.env -> servers/<name>/env -> 进程环境变量。
 * 若 SESSION_SECRET 为空，会自动生成并写回本机 env 文件。
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  API_DIR,
  WEB_APP_DIR,
  log,
  checkNodeVersion,
  resolveServerDir,
  loadEnv,
  validateEnv,
  generateSecret,
  upsertEnvValue,
  resolvePnpm,
} from './common.mjs';

const argv = process.argv.slice(2);
const serverDir = resolveServerDir(argv);

try {
  checkNodeVersion();
} catch (error) {
  log.error(error.message);
  process.exit(1);
}

const { env, serverEnvPath } = loadEnv({ serverDir });

if (!env.SESSION_SECRET || !String(env.SESSION_SECRET).trim()) {
  if (serverEnvPath && existsSync(serverEnvPath)) {
    const secret = generateSecret();
    upsertEnvValue(serverEnvPath, 'SESSION_SECRET', secret);
    env.SESSION_SECRET = secret;
    log.info(`已自动生成 SESSION_SECRET 并写入 ${serverEnvPath}`);
  } else {
    log.error('SESSION_SECRET 未配置，且无法写入 servers/<name>/env；请先创建配置并运行 init');
    process.exit(1);
  }
}

const { errors, warnings } = validateEnv(env);
warnings.forEach((warning) => log.warn(warning));
if (errors.length > 0) {
  errors.forEach((error) => log.error(error));
  process.exit(1);
}

if (!existsSync(join(WEB_APP_DIR, 'dist'))) {
  log.warn('未找到 apps/web/dist，API 将只提供接口。请先运行 init，或在 SKIP_INIT=1 前确保前端已构建。');
}

let pnpm;
try {
  pnpm = resolvePnpm();
} catch (error) {
  log.error(error.message);
  process.exit(1);
}

const port = env.PORT ?? 3000;
log.step(`启动 API：${env.APP_ORIGIN}（监听 0.0.0.0:${port}）`);

const child = spawn(pnpm.command, [...pnpm.prefix, 'start'], {
  cwd: API_DIR,
  env: { ...env, NODE_ENV: env.NODE_ENV || 'production' },
  stdio: 'inherit',
  shell: process.platform === 'win32',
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
