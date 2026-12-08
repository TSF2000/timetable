/**
 * PM2 配置（可选）。
 *
 * 使用前先在 web/ 下准备 servers/<name>/env，然后：
 *   Linux/macOS:  TIMETABLE_SERVER=prod pm2 start ecosystem.config.cjs
 *   Windows:      $env:TIMETABLE_SERVER='prod'; pm2 start ecosystem.config.cjs
 *
 * 配置来源与启动脚本一致：configs/default.env -> servers/<name>/env -> 进程环境变量。
 * cwd 固定指向 apps/api，API 自身托管 apps/web/dist。
 */
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

function parseEnvFile(file) {
  const result = {};
  if (!existsSync(file)) return result;
  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    result[key] = value;
  }
  return result;
}

const root = __dirname;
const serverName = process.env.TIMETABLE_SERVER || 'production';
const serverDir = process.env.TIMETABLE_SERVER_DIR || join(root, 'servers', serverName);

const mergedEnv = {
  ...parseEnvFile(join(root, 'configs', 'default.env')),
  ...parseEnvFile(join(serverDir, 'env')),
  ...process.env,
  NODE_ENV: process.env.NODE_ENV || 'production',
};

module.exports = {
  apps: [
    {
      name: 'timetable-api',
      // cwd 指向 apps/api；由 run.mjs 在该目录下启动 pnpm start
      cwd: join(root, 'apps', 'api'),
      script: join(root, 'scripts', 'deploy', 'run.mjs'),
      args: ['--server-dir', serverDir],
      interpreter: 'node',
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M',
      time: true,
      env: mergedEnv,
    },
  ],
};
