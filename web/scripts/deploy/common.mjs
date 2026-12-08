#!/usr/bin/env node
/**
 * 部署脚本公共逻辑：日志、配置分层加载、校验、命令执行。
 *
 * 配置优先级（后者覆盖前者）：
 *   configs/default.env  ->  servers/<name>/env  ->  进程环境变量
 *
 * 本文件入库且保持稳定，具体服务器的差异只放在 servers/<name>/env。
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

export const WEB_ROOT = resolve(HERE, '..', '..');
export const API_DIR = join(WEB_ROOT, 'apps', 'api');
export const WEB_APP_DIR = join(WEB_ROOT, 'apps', 'web');
export const DEFAULT_ENV_PATH = join(WEB_ROOT, 'configs', 'default.env');

const PREFIX = '[deploy]';

export const log = {
  info: (...args) => console.log(PREFIX, ...args),
  step: (message) => console.log(`${PREFIX} ==> ${message}`),
  warn: (...args) => console.warn(PREFIX, '[warn]', ...args),
  error: (...args) => console.error(PREFIX, '[error]', ...args),
};

/** 解析 KEY=VALUE 形式的 env 文本，支持注释、空行与成对引号。 */
export function parseEnvFile(content) {
  const result = {};
  for (const rawLine of content.split(/\r?\n/)) {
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

function readEnvFile(filePath) {
  if (!filePath || !existsSync(filePath)) return {};
  return parseEnvFile(readFileSync(filePath, 'utf8'));
}

/** 解析 --server-dir 参数；也支持 TIMETABLE_SERVER_DIR / TIMETABLE_SERVER 环境变量。 */
export function resolveServerDir(argv = [], env = process.env) {
  let raw = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--server-dir') {
      raw = argv[i + 1] ?? null;
      break;
    }
    if (arg.startsWith('--server-dir=')) {
      raw = arg.slice('--server-dir='.length);
      break;
    }
  }
  if (!raw) raw = env.TIMETABLE_SERVER_DIR || null;
  if (!raw && env.TIMETABLE_SERVER) raw = join(WEB_ROOT, 'servers', env.TIMETABLE_SERVER);
  if (!raw) return null;
  return isAbsolute(raw) ? resolve(raw) : resolve(WEB_ROOT, raw);
}

/** 加载分层配置：default.env、servers/<name>/env、进程环境变量依次覆盖。 */
export function loadEnv({ serverDir } = {}) {
  const defaults = readEnvFile(DEFAULT_ENV_PATH);
  const serverEnvPath = serverDir ? join(serverDir, 'env') : null;
  const serverValues = readEnvFile(serverEnvPath);
  const merged = { ...defaults, ...serverValues, ...process.env };
  return { env: merged, defaults, serverValues, serverEnvPath, serverDir };
}

const REQUIRED_KEYS = ['DATABASE_URL', 'SESSION_SECRET', 'APP_ORIGIN'];

/** 校验必填项与格式，返回错误/警告列表。 */
export function validateEnv(env) {
  const errors = [];
  const warnings = [];

  for (const key of REQUIRED_KEYS) {
    if (!env[key] || !String(env[key]).trim()) errors.push(`缺少必填项 ${key}`);
  }

  if (env.SESSION_SECRET && String(env.SESSION_SECRET).length < 16) {
    errors.push('SESSION_SECRET 至少需要 16 个字符');
  }

  if (env.APP_ORIGIN && String(env.APP_ORIGIN).trim()) {
    try {
      new URL(env.APP_ORIGIN);
    } catch {
      errors.push(`APP_ORIGIN 不是合法 URL：${env.APP_ORIGIN}`);
    }
  }

  if (env.DATABASE_URL && !/^mysql:\/\//.test(String(env.DATABASE_URL))) {
    warnings.push('DATABASE_URL 不是 mysql:// 连接串，请确认数据库类型与 schema.prisma 一致');
  }

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) errors.push(`PORT 需为正整数，当前值：${env.PORT}`);

  return { ok: errors.length === 0, errors, warnings };
}

/** 判断 Node 版本是否满足 >=20.19 或 >=22.12。 */
export function isSupportedNodeVersion(version) {
  const [major, minor] = String(version).replace(/^v/, '').split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19);
}

/** Node 版本要求：>=20.19 或 >=22.12。 */
export function checkNodeVersion(version = process.versions.node) {
  if (!isSupportedNodeVersion(version)) {
    throw new Error(
      `Node.js 版本过低（当前 ${version}），需要 >=20.19 或 >=22.12，推荐 Node 22 LTS。升级后重试。`,
    );
  }
  return version;
}

export function generateSecret() {
  // 48 字节 base64url，约 64 字符，满足 SESSION_SECRET 至少 16 字符的要求
  return randomBytes(48).toString('base64url');
}

/** 将 KEY=VALUE 写入 env 文件：已存在则替换该行，否则追加。 */
export function upsertEnvValue(filePath, key, value) {
  const line = `${key}=${value}`;
  let content = '';
  try {
    content = readFileSync(filePath, 'utf8');
  } catch {
    content = '';
  }
  const pattern = new RegExp(`^${key}\\s*=.*$`, 'm');
  if (pattern.test(content)) {
    content = content.replace(pattern, line);
  } else if (content.length === 0) {
    content = `${line}\n`;
  } else {
    content = `${content.replace(/\n*$/, '')}\n${line}\n`;
  }
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, { encoding: 'utf8', mode: 0o600 });
}

/** 判断 pnpm 是否可用；不可用时回退到 corepack pnpm。 */
export function resolvePnpm() {
  const shell = process.platform === 'win32';
  const pnpm = spawnSync('pnpm', ['--version'], { shell, encoding: 'utf8' });
  if (pnpm.status === 0) return { command: 'pnpm', prefix: [] };

  const corepack = spawnSync('corepack', ['--version'], { shell, encoding: 'utf8' });
  if (corepack.status === 0) return { command: 'corepack', prefix: ['pnpm'] };

  throw new Error('未找到 pnpm。请安装 pnpm（npm i -g pnpm）或启用 corepack（corepack enable）后重试。');
}

function formatCommand(command, args) {
  return [command, ...args].join(' ');
}

/** 执行命令并等待结束，输出直接透传到当前终端。 */
export function runCommand(
  command,
  args,
  { cwd, env = process.env, shell = process.platform === 'win32' } = {},
) {
  return new Promise((resolvePromise, reject) => {
    log.info(`$ ${formatCommand(command, args)}`);
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: 'inherit',
      shell,
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`命令失败（${code ?? signal}）：${formatCommand(command, args)}`));
    });
  });
}

/** 执行命令并收集输出，用于读取数据库状态等。 */
export function runCapture(
  command,
  args,
  { cwd, env = process.env, shell = process.platform === 'win32' } = {},
) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      shell,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(stderr.trim() || `命令退出码 ${code}`));
    });
  });
}
