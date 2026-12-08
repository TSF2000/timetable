#!/usr/bin/env node
/**
 * 初始化（幂等，可重复执行）：
 *   1. 校验 Node 版本
 *   2. 依赖缺失时安装
 *   3. prisma generate
 *   4. 构建前端
 *   5. prisma migrate deploy
 *   6. 没有管理员时执行种子
 *
 * 用法：
 *   node scripts/deploy/init.mjs --server-dir servers/prod
 *   node scripts/deploy/init.mjs --no-build --server-dir servers/prod
 *   node scripts/deploy/init.mjs --check --server-dir servers/prod
 *
 * --check 为无副作用预检：只校验环境、依赖、目录与脚本串联，
 * 不会安装依赖、不会生成客户端、不会构建、不会迁移数据库、不会启动服务。
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  API_DIR,
  WEB_APP_DIR,
  WEB_ROOT,
  log,
  checkNodeVersion,
  resolveServerDir,
  loadEnv,
  validateEnv,
  generateSecret,
  upsertEnvValue,
  resolvePnpm,
  runCommand,
  runCapture,
} from './common.mjs';

const argv = process.argv.slice(2);
const checkOnly = argv.includes('--check');
const noBuild = argv.includes('--no-build');
const serverDir = resolveServerDir(argv);

const problems = [];
const notes = [];

function addProblem(message) {
  problems.push(message);
  log.error(message);
}

function addNote(message) {
  notes.push(message);
  log.info(message);
}

function dependenciesPresent() {
  return (
    existsSync(join(WEB_ROOT, 'node_modules')) &&
    existsSync(join(API_DIR, 'node_modules')) &&
    existsSync(join(WEB_APP_DIR, 'node_modules'))
  );
}

function checkLayout() {
  const required = [
    ['configs/default.env', join(WEB_ROOT, 'configs', 'default.env')],
    ['scripts/deploy/common.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'common.mjs')],
    ['scripts/deploy/init.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'init.mjs')],
    ['scripts/deploy/run.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'run.mjs')],
    ['scripts/deploy/launch.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'launch.mjs')],
    ['scripts/deploy/update.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'update.mjs')],
    ['scripts/deploy/node-runtime.mjs', join(WEB_ROOT, 'scripts', 'deploy', 'node-runtime.mjs')],
    ['servers/_template/env.example', join(WEB_ROOT, 'servers', '_template', 'env.example')],
    ['servers/_template/start.sh', join(WEB_ROOT, 'servers', '_template', 'start.sh')],
    ['servers/_template/start.ps1', join(WEB_ROOT, 'servers', '_template', 'start.ps1')],
    ['servers/_template/start.cmd', join(WEB_ROOT, 'servers', '_template', 'start.cmd')],
    ['servers/_template/update.sh', join(WEB_ROOT, 'servers', '_template', 'update.sh')],
    ['servers/_template/update.ps1', join(WEB_ROOT, 'servers', '_template', 'update.ps1')],
    ['servers/_template/update.cmd', join(WEB_ROOT, 'servers', '_template', 'update.cmd')],
    ['ecosystem.config.cjs', join(WEB_ROOT, 'ecosystem.config.cjs')],
    ['deploy/timetable-api.service', join(WEB_ROOT, 'deploy', 'timetable-api.service')],
    ['deploy/docker-compose.external-db.yml', join(WEB_ROOT, 'deploy', 'docker-compose.external-db.yml')],
    ['.dockerignore', join(WEB_ROOT, '.dockerignore')],
    ['apps/api/prisma/schema.prisma', join(API_DIR, 'prisma', 'schema.prisma')],
    ['apps/api/prisma/migrations', join(API_DIR, 'prisma', 'migrations')],
    ['apps/web/vite.config.ts', join(WEB_APP_DIR, 'vite.config.ts')],
  ];

  for (const [label, file] of required) {
    if (!existsSync(file)) addProblem(`缺少文件或目录：${label}`);
  }
}

async function countAdmins(env) {
  const script = [
    "import pkg from '@prisma/client';",
    'const { PrismaClient } = pkg;',
    'const prisma = new PrismaClient();',
    'try {',
    "  const count = await prisma.user.count({ where: { role: 'admin' } });",
    '  process.stdout.write(String(count));',
    '} finally {',
    '  await prisma.$disconnect();',
    '}',
  ].join('\n');
  const { stdout } = await runCapture(
    process.execPath,
    ['--input-type=module', '--eval', script],
    // process.execPath 是绝对路径，直接 spawn，避免 Windows shell 对含空格路径的转义问题
    { cwd: API_DIR, env, shell: false },
  );
  return Number(stdout.trim()) || 0;
}

async function main() {
  try {
    checkNodeVersion();
  } catch (error) {
    log.error(error.message);
    process.exit(1);
  }
  log.info(`Node.js ${process.versions.node}`);

  const { env, serverEnvPath } = loadEnv({ serverDir });

  if (serverDir) {
    log.info(`服务器配置：${serverDir}`);
    if (!existsSync(serverEnvPath)) {
      addProblem(`未找到 ${serverEnvPath}，请复制 servers/_template/env.example 为 env 并填写`);
    }
  } else {
    log.warn('未指定 --server-dir，仅使用 configs/default.env 与进程环境变量');
  }

  // SESSION_SECRET 为空时自动生成；--check 只做内存占位，不写盘
  if (!env.SESSION_SECRET || !String(env.SESSION_SECRET).trim()) {
    const secret = generateSecret();
    env.SESSION_SECRET = secret;
    if (checkOnly) {
      addNote('SESSION_SECRET 为空：正式启动会自动生成并写回 servers/<name>/env（--check 不写盘）');
    } else if (serverEnvPath && existsSync(serverEnvPath)) {
      upsertEnvValue(serverEnvPath, 'SESSION_SECRET', secret);
      log.info(`已自动生成 SESSION_SECRET 并写入 ${serverEnvPath}`);
    } else {
      addProblem('SESSION_SECRET 为空且无法写回服务器 env，请手动设置');
    }
  }

  const { errors, warnings } = validateEnv(env);
  errors.forEach(addProblem);
  warnings.forEach((warning) => log.warn(warning));

  let pnpm = null;
  try {
    pnpm = resolvePnpm();
  } catch (error) {
    addProblem(error.message);
  }

  if (!existsSync(join(API_DIR, 'prisma', 'schema.prisma'))) {
    addProblem('缺少 apps/api/prisma/schema.prisma');
  }
  if (!existsSync(join(API_DIR, 'prisma', 'migrations'))) {
    addProblem('缺少 apps/api/prisma/migrations');
  }

  if (checkOnly) {
    log.step('预检模式（--check）：不安装依赖、不生成客户端、不构建、不迁移数据库、不启动服务');
    checkLayout();

    if (dependenciesPresent()) {
      log.info('依赖已安装');
    } else {
      addNote('依赖未安装：正式执行时会运行 pnpm install --frozen-lockfile');
    }

    addNote(
      `正式执行顺序：安装依赖 -> prisma generate -> ${
        noBuild ? '跳过前端构建' : '构建前端'
      } -> prisma migrate deploy -> 无管理员时 seed`,
    );
    addNote('正式执行时还会检查数据库是否已有管理员；--check 不连接数据库');

    if (problems.length > 0) {
      log.step(`预检失败：${problems.length} 个问题`);
      process.exit(1);
    }
    log.step('预检通过');
    return;
  }

  if (problems.length > 0) {
    log.step(`初始化中止：${problems.length} 个问题`);
    process.exit(1);
  }

  if (!pnpm) {
    throw new Error('未找到 pnpm，无法继续初始化');
  }

  if (dependenciesPresent()) {
    log.info('依赖已安装，跳过 install');
  } else {
    log.step('安装依赖');
    // 安装阶段需要 devDependencies，显式使用 development，避免受 NODE_ENV=production 影响
    await runCommand(pnpm.command, [...pnpm.prefix, 'install', '--frozen-lockfile'], {
      cwd: WEB_ROOT,
      env: { ...env, NODE_ENV: 'development' },
    });
  }

  log.step('生成 Prisma 客户端');
  await runCommand(pnpm.command, [...pnpm.prefix, 'exec', 'prisma', 'generate'], {
    cwd: API_DIR,
    env,
  });

  if (noBuild) {
    log.info('--no-build：跳过前端构建');
  } else {
    log.step('构建前端');
    await runCommand(pnpm.command, [...pnpm.prefix, '--filter', '@timetable/web', 'build'], {
      cwd: WEB_ROOT,
      env,
    });
  }

  log.step('应用数据库迁移');
  await runCommand(pnpm.command, [...pnpm.prefix, 'exec', 'prisma', 'migrate', 'deploy'], {
    cwd: API_DIR,
    env,
  });

  log.step('检查管理员账号');
  const admins = await countAdmins(env);
  if (admins > 0) {
    log.info(`已有 ${admins} 个管理员，跳过种子`);
  } else {
    log.step('未检测到管理员，执行种子');
    await runCommand(pnpm.command, [...pnpm.prefix, 'run', 'seed'], { cwd: API_DIR, env });
  }

  log.step('初始化完成');
}

main().catch((error) => {
  log.error(error.message ?? String(error));
  process.exit(1);
});
