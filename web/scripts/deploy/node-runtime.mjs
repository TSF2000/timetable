#!/usr/bin/env node
/**
 * 项目内便携 Node 运行时（稳定层）。
 *
 * 规则：
 *   - 当前 Node 满足 >=20.19 或 >=22.12 时直接复用；
 *   - 否则下载 Node 22 LTS 到 web/.runtime/node/，后续流程使用该路径；
 *   - 已存在合格的 .runtime/node 时直接复用，不重复下载；
 *   - pnpm 用 Node 自带 corepack 激活，COREPACK_HOME 指向 web/.runtime/corepack；
 *   - 下载默认走 nodejs.org，失败回退 npmmirror；可用 NODE_DOWNLOAD_MIRROR 覆盖；
 *   - 通过 SHASUMS256.txt 校验完整性，失败会清理半成品并报错。
 *
 * --check 只报告将使用哪个 Node、是否需要下载，不下载、不激活 corepack。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { get as httpGet } from 'node:http';
import { get as httpsGet } from 'node:https';
import { dirname, join } from 'node:path';
import {
  WEB_ROOT,
  log,
  isSupportedNodeVersion,
  runCommand,
} from './common.mjs';

const DEFAULT_NODE_VERSION = '22.12.0';
const OFFICIAL_BASE = 'https://nodejs.org/dist/';
const MIRROR_BASE = 'https://npmmirror.com/mirrors/node/';

export const RUNTIME_ROOT = join(WEB_ROOT, '.runtime');
export const RUNTIME_NODE_DIR = join(RUNTIME_ROOT, 'node');
export const RUNTIME_BIN_DIR = join(RUNTIME_ROOT, 'bin');
export const RUNTIME_COREPACK_HOME = join(RUNTIME_ROOT, 'corepack');

const NODE_EXE = process.platform === 'win32' ? 'node.exe' : 'node';

function runtimeNodePath() {
  return join(RUNTIME_NODE_DIR, NODE_EXE);
}

function readVersion(binPath) {
  if (!existsSync(binPath)) return null;
  const result = spawnSync(binPath, ['--version'], { encoding: 'utf8' });
  if (result.status !== 0 || !result.stdout) return null;
  return result.stdout.trim().replace(/^v/, '');
}

function platformArchive() {
  if (process.platform === 'win32') {
    if (process.arch !== 'x64') {
      throw new Error(`Windows 自动准备 Node 仅支持 win-x64，当前架构：${process.arch}`);
    }
    return { platform: 'win-x64', ext: 'zip' };
  }
  if (process.platform === 'linux') {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    return { platform: `linux-${arch}`, ext: 'tar.xz' };
  }
  if (process.platform === 'darwin') {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    return { platform: `darwin-${arch}`, ext: 'tar.gz' };
  }
  throw new Error(`不支持的平台：${process.platform}`);
}

function downloadBases(env) {
  const bases = [];
  if (env.NODE_DOWNLOAD_MIRROR) bases.push(env.NODE_DOWNLOAD_MIRROR);
  bases.push(OFFICIAL_BASE, MIRROR_BASE);
  const normalized = bases.map((base) => base.replace(/\/?$/, '/'));
  return [...new Set(normalized)];
}

function withGet(url, handler, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error(`重定向次数过多：${url}`));
      return;
    }
    const parsed = new URL(url);
    const getter = parsed.protocol === 'https:' ? httpsGet : httpGet;
    const request = getter(parsed, { headers: { 'User-Agent': 'timetable-deploy' } }, (res) => {
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        res.resume();
        const location = res.headers.location;
        if (!location) {
          reject(new Error(`重定向缺少 Location：${url}`));
          return;
        }
        resolve(withGet(new URL(location, parsed).toString(), handler, redirects + 1));
        return;
      }
      if (status !== 200) {
        res.resume();
        reject(new Error(`HTTP ${status}：${url}`));
        return;
      }
      resolve(handler(res));
    });
    request.on('error', reject);
    request.setTimeout(120000, () => request.destroy(new Error(`下载超时：${url}`)));
  });
}

function fetchText(url) {
  return withGet(
    url,
    (res) =>
      new Promise((resolve, reject) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => resolve(data));
        res.on('error', reject);
      }),
  );
}

function downloadToFile(url, dest) {
  return withGet(
    url,
    (res) =>
      new Promise((resolve, reject) => {
        const out = createWriteStream(dest);
        res.pipe(out);
        out.on('finish', resolve);
        out.on('error', reject);
        res.on('error', reject);
      }),
  );
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function expectedChecksum(text, filename) {
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2 && parts[1].replace(/^\*/, '') === filename) return parts[0];
  }
  return null;
}

async function resolveChecksum(dirUrl, version, filename) {
  // 优先使用官方 SHASUMS256.txt；官方不可达时退回下载源自身的校验和
  const candidates = [
    ...new Set([
      `${OFFICIAL_BASE}v${version}/SHASUMS256.txt`,
      `${dirUrl}SHASUMS256.txt`,
    ]),
  ];
  for (let index = 0; index < candidates.length; index += 1) {
    try {
      const text = await fetchText(candidates[index]);
      const expected = expectedChecksum(text, filename);
      if (expected) {
        if (index > 0) {
          log.warn(`无法获取官方 SHASUMS256.txt，改用镜像校验和：${candidates[index]}`);
        }
        return expected;
      }
    } catch {
      // 尝试下一个来源
    }
  }
  throw new Error(`无法获取 ${filename} 的 SHASUMS256.txt 校验和`);
}

async function downloadNodeArchive(version, env) {
  const { platform, ext } = platformArchive();
  const filename = `node-v${version}-${platform}.${ext}`;
  const downloadsDir = join(RUNTIME_ROOT, 'downloads');
  const archivePath = join(downloadsDir, filename);
  mkdirSync(downloadsDir, { recursive: true });

  let lastError = null;
  for (const base of downloadBases(env)) {
    const dirUrl = `${base}v${version}/`;
    try {
      log.info(`下载 Node ${version}：${dirUrl}${filename}`);
      const expected = await resolveChecksum(dirUrl, version, filename);

      const partPath = `${archivePath}.part`;
      rmSync(partPath, { force: true });
      await downloadToFile(`${dirUrl}${filename}`, partPath);
      const actual = await sha256File(partPath);
      if (actual.toLowerCase() !== expected.toLowerCase()) {
        rmSync(partPath, { force: true });
        throw new Error(`SHA256 校验失败（期望 ${expected}，实际 ${actual}）`);
      }
      rmSync(archivePath, { force: true });
      renameSync(partPath, archivePath);
      return { archivePath, platform };
    } catch (error) {
      lastError = error;
      rmSync(`${archivePath}.part`, { force: true });
      log.warn(`下载源不可用：${base}（${error.message}）`);
    }
  }

  throw new Error(
    `Node ${version} 下载失败，已尝试：${downloadBases(env).join(', ')}。最后错误：${
      lastError?.message ?? '未知错误'
    }`,
  );
}

async function extractArchive(archivePath, platform) {
  const tmpDir = join(RUNTIME_ROOT, `tmp-${process.pid}-${Date.now()}`);
  mkdirSync(tmpDir, { recursive: true });
  try {
    if (platform.endsWith('zip')) {
      const quote = (value) => value.replace(/'/g, "''");
      const command =
        `Expand-Archive -LiteralPath '${quote(archivePath)}' ` +
        `-DestinationPath '${quote(tmpDir)}' -Force`;
      await runCommand(
        'powershell',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
        { cwd: WEB_ROOT },
      );
    } else {
      const flag = archivePath.endsWith('.tar.gz') ? '-xzf' : '-xJf';
      await runCommand('tar', [flag, archivePath, '-C', tmpDir], { cwd: WEB_ROOT });
    }

    const entries = readdirSync(tmpDir).filter((name) => name.startsWith('node-v'));
    if (entries.length === 0) throw new Error('解压结果中未找到 node-v* 目录');

    rmSync(RUNTIME_NODE_DIR, { recursive: true, force: true });
    mkdirSync(dirname(RUNTIME_NODE_DIR), { recursive: true });
    renameSync(join(tmpDir, entries[0]), RUNTIME_NODE_DIR);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

function readPnpmVersion() {
  const pkg = JSON.parse(readFileSync(join(WEB_ROOT, 'package.json'), 'utf8'));
  const packageManager = pkg.packageManager;
  if (!packageManager || !packageManager.startsWith('pnpm@')) {
    throw new Error('package.json 的 packageManager 必须声明 pnpm@<version>');
  }
  return packageManager.slice('pnpm@'.length);
}

function pathKeyOf(env) {
  return Object.keys(env).find((key) => key.toUpperCase() === 'PATH') || 'PATH';
}

function buildRuntimeEnv(nodePath, env) {
  const key = pathKeyOf(env);
  const delimiter = process.platform === 'win32' ? ';' : ':';
  const original = env[key] ?? env.PATH ?? '';
  const prefix = `${RUNTIME_BIN_DIR}${delimiter}${dirname(nodePath)}${delimiter}`;
  return {
    ...env,
    COREPACK_HOME: RUNTIME_COREPACK_HOME,
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
    [key]: `${prefix}${original}`,
  };
}

function findCorepack(nodePath) {
  const js = join(dirname(nodePath), 'node_modules', 'corepack', 'dist', 'corepack.js');
  if (existsSync(js)) return { command: nodePath, prefix: [js], shell: false };

  // Node.js 25+ 已不再内置 corepack，回退前先确认可执行文件真实存在
  const command = process.platform === 'win32' ? 'corepack.cmd' : 'corepack';
  const shell = process.platform === 'win32';
  const probe = spawnSync(command, ['--version'], { shell, encoding: 'utf8' });
  if (probe.status === 0) return { command, prefix: [], shell };
  return null;
}

function hasSystemPnpm(env) {
  const shell = process.platform === 'win32';
  const probe = spawnSync('pnpm', ['--version'], { shell, encoding: 'utf8', env });
  return probe.status === 0;
}

async function activatePnpm({ nodePath, pnpmVersion, env }) {
  mkdirSync(RUNTIME_BIN_DIR, { recursive: true });
  mkdirSync(RUNTIME_COREPACK_HOME, { recursive: true });
  const runtimeEnv = buildRuntimeEnv(nodePath, env);
  const corepack = findCorepack(nodePath);

  if (!corepack) {
    // 没有 corepack 时，若系统已装 pnpm 则直接复用，避免 Node 25+ 启动中断
    if (hasSystemPnpm(runtimeEnv)) {
      log.warn(`未检测到 corepack，改用系统已安装的 pnpm（Node.js 25+ 不再内置 corepack）`);
      return runtimeEnv;
    }
    throw new Error(
      `未检测到 corepack 或 pnpm。Node.js 25+ 已不再内置 corepack，` +
        `请先执行 npm i -g corepack（推荐），或 npm i -g pnpm@${pnpmVersion} 后重试。`,
    );
  }

  try {
    await runCommand(
      corepack.command,
      [...corepack.prefix, 'prepare', `pnpm@${pnpmVersion}`, '--activate'],
      { cwd: WEB_ROOT, env: runtimeEnv, shell: corepack.shell },
    );
    await runCommand(
      corepack.command,
      [...corepack.prefix, 'enable', 'pnpm', '--install-directory', RUNTIME_BIN_DIR],
      { cwd: WEB_ROOT, env: runtimeEnv, shell: corepack.shell },
    );
  } catch (error) {
    throw new Error(`使用 corepack 激活 pnpm@${pnpmVersion} 失败：${error.message}`);
  }

  log.info(`已通过 corepack 激活 pnpm@${pnpmVersion}（COREPACK_HOME=${RUNTIME_COREPACK_HOME}）`);
  return runtimeEnv;
}

const NODE_MODES = new Set(['check', 'auto', 'system']);

function resolveNodeMode(env) {
  const mode = String(env.NODE_MODE ?? '').trim().toLowerCase() || 'check';
  if (!NODE_MODES.has(mode)) {
    throw new Error(`NODE_MODE 仅支持 check / auto / system，当前值：${env.NODE_MODE}`);
  }
  return mode;
}

function printInstallGuidance(mode, targetVersion, currentVersion) {
  if (mode === 'system') {
    log.error(
      `NODE_MODE=system 只接受系统 Node，当前 v${currentVersion} 不满足 >=20.19 或 >=22.12。`,
    );
    log.info('请升级系统 Node，或在 servers/<name>/env 设置 NODE_MODE=auto 自动下载便携运行时。');
    return;
  }

  log.error(`当前 Node v${currentVersion} 不满足 >=20.19 或 >=22.12，NODE_MODE=check 不会自动下载。`);
  log.info('请任选一种方式安装 Node 22 LTS 后重试：');
  log.info(`  Windows MSI:    https://nodejs.org/dist/v${targetVersion}/node-v${targetVersion}-x64.msi`);
  log.info('  Ubuntu/Debian:  https://github.com/nodesource/distributions');
  log.info('                  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs');
  log.info('  或 nvm:         https://github.com/nvm-sh/nvm');
  log.info(`  macOS 官方包:   https://nodejs.org/dist/v${targetVersion}/node-v${targetVersion}.pkg`);
  log.info('也可在 servers/<name>/env 设置 NODE_MODE=auto，让脚本自动下载便携 Node。');
}

function reportPlan({ mode, source, currentVersion, runtimeVersion, targetVersion, downloadNeeded, pnpmVersion }) {
  log.info(`Node 模式：${mode}`);
  if (mode === 'system') {
    log.info(`检测：忽略 .runtime，系统 Node v${currentVersion}`);
  } else {
    log.info(
      `检测：便携 .runtime/node ${
        runtimeVersion ? `v${runtimeVersion}` : '不存在'
      }；系统 Node v${currentVersion}`,
    );
  }

  if (downloadNeeded) {
    log.info(`将执行：下载 Node ${targetVersion} 到 ${RUNTIME_NODE_DIR}（--check 不下载）`);
  } else if (source === 'check-blocked' || source === 'system-blocked') {
    log.info('将执行：打印安装方式并退出（不下载）');
  } else if (source === 'runtime') {
    log.info(`将执行：复用 ${RUNTIME_NODE_DIR}，继续初始化/启动`);
  } else {
    log.info(`将执行：使用系统 Node v${currentVersion}，继续初始化/启动`);
  }

  log.info(
    `pnpm：将通过 corepack 激活 pnpm@${pnpmVersion}，COREPACK_HOME=${RUNTIME_COREPACK_HOME}`,
  );
}

/**
 * 准备 Node 运行时。
 * @returns {Promise<{
 *   checkOnly: boolean,
 *   mode: 'check'|'auto'|'system',
 *   nodePath: string|null,
 *   source: 'runtime'|'system'|'download'|'planned-download',
 *   downloadNeeded: boolean,
 *   currentVersion: string,
 *   runtimeVersion: string|null,
 *   targetVersion: string,
 *   pnpmVersion: string,
 *   env: Record<string,string>,
 * }>}
 */
export async function prepareNodeRuntime({ checkOnly = false, env = process.env } = {}) {
  const mode = resolveNodeMode(env);
  const simulated = env.NODE_RUNTIME_SIMULATE_VERSION;
  const currentVersion = String(simulated || process.versions.node).replace(/^v/, '');
  const runtimeVersion = mode === 'system' ? null : readVersion(runtimeNodePath());
  const targetVersion = DEFAULT_NODE_VERSION;
  const pnpmVersion = readPnpmVersion();

  let nodePath = null;
  let source = null;
  let downloadNeeded = false;

  if (mode === 'system') {
    if (isSupportedNodeVersion(currentVersion)) {
      nodePath = process.execPath;
      source = 'system';
    } else {
      source = 'system-blocked';
    }
  } else if (runtimeVersion && isSupportedNodeVersion(runtimeVersion)) {
    nodePath = runtimeNodePath();
    source = 'runtime';
  } else if (isSupportedNodeVersion(currentVersion)) {
    nodePath = process.execPath;
    source = 'system';
  } else if (mode === 'auto') {
    downloadNeeded = true;
    source = 'planned-download';
    if (!checkOnly) {
      log.step(
        `当前 Node ${currentVersion} 不满足要求，准备 Node ${targetVersion} 到 ${RUNTIME_NODE_DIR}`,
      );
      const { archivePath, platform } = await downloadNodeArchive(targetVersion, env);
      try {
        await extractArchive(archivePath, platform);
      } finally {
        rmSync(archivePath, { force: true });
      }
      const installed = readVersion(runtimeNodePath());
      if (!installed || !isSupportedNodeVersion(installed)) {
        throw new Error(
          `Node 运行时解压后版本校验失败（期望 ${targetVersion}，实际 ${installed ?? '未知'}）`,
        );
      }
      nodePath = runtimeNodePath();
      source = 'download';
    }
  } else {
    source = 'check-blocked';
  }

  if (source === 'check-blocked' || source === 'system-blocked') {
    if (checkOnly) {
      reportPlan({
        mode,
        source,
        currentVersion,
        runtimeVersion,
        targetVersion,
        downloadNeeded,
        pnpmVersion,
      });
    }
    printInstallGuidance(mode, targetVersion, currentVersion);
    throw new Error(
      mode === 'system'
        ? 'NODE_MODE=system 要求系统 Node 满足版本要求，已中止'
        : 'NODE_MODE=check 不自动下载 Node，版本不满足，已中止',
    );
  }

  if (checkOnly) {
    reportPlan({
      mode,
      source,
      currentVersion,
      runtimeVersion,
      targetVersion,
      downloadNeeded,
      pnpmVersion,
    });
    return {
      checkOnly: true,
      mode,
      nodePath,
      source,
      downloadNeeded,
      currentVersion,
      runtimeVersion,
      targetVersion,
      pnpmVersion,
      env: buildRuntimeEnv(nodePath ?? process.execPath, env),
    };
  }

  if (!nodePath) throw new Error('Node 运行时准备失败');

  const runtimeEnv = await activatePnpm({ nodePath, pnpmVersion, env });
  log.info(
    `Node 模式：${mode}；运行时：${
      source === 'runtime' ? '复用便携版本' : source === 'download' ? '已下载便携版本' : '使用系统版本'
    } ${nodePath}`,
  );
  return {
    checkOnly: false,
    mode,
    nodePath,
    source,
    downloadNeeded,
    currentVersion,
    runtimeVersion,
    targetVersion,
    pnpmVersion,
    env: runtimeEnv,
  };
}
