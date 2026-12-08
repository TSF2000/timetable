# 排课应用

本仓库包含两个相互独立的实现，共享同一套业务语义（枚举、备份 JSON 格式）：

| 目录 | 内容 | 状态 |
|---|---|---|
| [`ios/`](ios/) | iOS 原生版（SwiftUI + SwiftData） | 原有实现，代码未改动，仅移动目录 |
| [`web/`](web/) | 网页版（React PWA + Fastify + MySQL） | 新增，MVP |
| [`docs/`](docs/) | 方案与文档 | [网页版 MVP 方案](docs/web-mvp-plan.md) |

## MCP（本机 MySQL）

项目级 MCP 配置在 `.trae/mcp.json`，已添加 `mysql-local`：

- 服务：`@benborla29/mcp-server-mysql@2.0.9`
- 数据库：`timetable@127.0.0.1:3306`
- 权限：默认只读，提供 `mysql_query` 工具；如需写入，把 `ALLOW_INSERT_OPERATION` / `ALLOW_UPDATE_OPERATION` / `ALLOW_DELETE_OPERATION` 改为 `true`
- 该文件含数据库密码，已加入 `.gitignore`，权限为 `600`

启用方式：Trae 设置 → MCP → 开启“项目级 MCP”，然后刷新 MCP 或重载窗口。之后可在 MCP 面板看到 `mysql-local`。

## iOS

用 Xcode 打开 `ios/Timetable.xcodeproj`。项目使用相对路径，移动目录后无需修改工程文件。

## Web

详细方案见 [docs/web-mvp-plan.md](docs/web-mvp-plan.md)。

### 本地启动

前置：Node.js 20+、pnpm、MySQL 8.0。

```bash
cd web
pnpm install
cp apps/api/.env.example apps/api/.env
# 按需修改 apps/api/.env 中的 DATABASE_URL
pnpm db:migrate
pnpm seed
pnpm dev
```

默认地址：Web `http://localhost:5173`，API `http://localhost:3000`。
种子账号：`teacher` / `password123`（邮箱 `teacher@example.com`）。

### 本地 MySQL

默认连接串：`mysql://timetable:TimetableDev_2026%21@127.0.0.1:3306/timetable`。
用本机 Homebrew MySQL 初始化：

```bash
brew services start mysql@8.0
mysql -uroot -e "CREATE DATABASE IF NOT EXISTS timetable CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
mysql -uroot -e "CREATE USER IF NOT EXISTS 'timetable'@'127.0.0.1' IDENTIFIED BY 'TimetableDev_2026!'; GRANT ALL ON timetable.* TO 'timetable'@'127.0.0.1'; FLUSH PRIVILEGES;"
```

> 注意：MySQL 密码含 `!`，写在 URL 中需要转义为 `%21`；`.env.example` 已处理。
> Prisma 首次迁移需要创建 shadow database，因此本地开发账号额外授予了 `CREATE/ALTER/DROP/REFERENCES`。

### 本机 MySQL 排障

如果 `brew services start mysql@8.0` 或 `mysqld` 报 `libabsl_base...dylib` 缺失，说明 Homebrew 的 MySQL 与 abseil 版本不匹配，执行：

```bash
brew reinstall mysql@8.0
```

临时绕过（本次开发环境使用的方式）：

```bash
DYLD_LIBRARY_PATH=/opt/homebrew/Cellar/abseil/20260107.1/lib \
  /opt/homebrew/opt/mysql@8.0/bin/mysqld \
  --datadir=/opt/homebrew/var/mysql --socket=/tmp/mysql.sock --port=3306 &
```

> 当前开发环境已把本机 MySQL 的 root 密码重置为空（Homebrew 默认），并创建了 `timetable` 开发账号。

### 部署到服务器（配置分层）

任何服务器拉下代码后，只需填写 `servers/<name>/env` 里的少量本机配置。
`servers/<name>/start.*` 与 `update.*` 只是薄壳，真正的加载配置、初始化、发布、启动逻辑都在
`scripts/deploy/`；以后流程变化只改稳定层，各服务器的入口脚本不用动。

#### 目录约定

| 路径 | 是否入库 | 说明 |
|---|---|---|
| `configs/default.env` | 是 | 所有服务器一致的默认值（端口、时区、备份目录等） |
| `servers/_template/` | 是 | 模板：`env.example`、`start.*`、`update.*` |
| `servers/<name>/env` | 否 | 每台服务器一份，写数据库、域名、密钥 |
| `servers/<name>/start.*` | 否 | 启动入口（薄壳） |
| `servers/<name>/update.*` | 否 | 发布入口（薄壳） |
| `scripts/deploy/` | 是 | `launch.mjs`、`update.mjs`、`node-runtime.mjs`、`init.mjs`、`run.mjs`、`common.mjs` |
| `.runtime/` | 否 | 自动准备的便携 Node 与 corepack 缓存 |

配置优先级：`configs/default.env` < `servers/<name>/env` < 进程环境变量。

### 首次部署

#### 1. 准备

- git（update 发布时拉代码）
- MySQL 8.0，已创建数据库与账号
- Node.js **>=20.19 或 >=22.12**（默认 `check` 模式要求系统已安装，或预先放好 `.runtime/node`）
- 可选：pm2 或 systemd

Node 运行时策略由 `NODE_MODE` 控制，默认 `check`：

| NODE_MODE | 行为 |
|---|---|
| `check`（默认） | 检测 `.runtime/node` 或系统 Node；满足继续；不满足打印官方安装方式并非零退出，不下载 |
| `auto` | 满足就复用；不满足时下载 Node 22.12.0 到 `web/.runtime/node/`（SHA256 校验，官方源失败回退 npmmirror） |
| `system` | 忽略 `.runtime`，只接受系统 Node；不满足直接报错 |

想一键自动准备（例如国内服务器），在 `servers/prod/env` 写：

```bash
NODE_MODE=auto
NODE_DOWNLOAD_MIRROR=https://npmmirror.com/mirrors/node/
```

`NODE_MODE=check` 不满足时的安装方式：

- Windows：`https://nodejs.org/dist/v22.12.0/node-v22.12.0-x64.msi`
- Ubuntu/Debian：NodeSource `https://github.com/nodesource/distributions`，或 nvm
- macOS：`https://nodejs.org/dist/v22.12.0/node-v22.12.0.pkg`

pnpm 由 Node 自带 corepack 激活（`COREPACK_HOME` 在 `web/.runtime/corepack`），不污染全局。

#### 2. 创建本机配置

```bash
cd web
cp -r servers/_template servers/prod
cp servers/prod/env.example servers/prod/env
```

Windows PowerShell：

```powershell
cd web
Copy-Item -Recurse servers\_template servers\prod
Copy-Item servers\prod\env.example servers\prod\env
```

编辑 `servers/prod/env`，只需改这几个变量：

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | MySQL 连接串，如 `mysql://user:pass@127.0.0.1:3306/timetable` |
| `APP_ORIGIN` | 浏览器访问地址（含协议），如 `https://timetable.example.com` |
| `SESSION_SECRET` | 可留空，首次发布/启动会自动生成并写回本文件 |

其余默认值见 `configs/default.env`，需要时在 `servers/prod/env` 覆盖（如 `PORT`、`COOKIE_SECURE`、`BACKUP_DIR`）。

#### 3. 发布并初始化

首次部署使用 **update** 入口：`git pull --ff-only` → 安装依赖 → `prisma generate` → 构建前端 →
`prisma migrate deploy` → 无管理员时执行种子。

Linux / macOS：

```bash
cd web
bash servers/prod/update.sh
```

Windows（也可以双击 `servers\prod\update.cmd`）：

```powershell
cd web
powershell -ExecutionPolicy Bypass -File servers\prod\update.ps1
```

> 工作区有未提交改动或无法快进时，发布脚本会直接中止并说明原因，不会执行 `force`。

#### 4. 启动并验证

```bash
bash servers/prod/start.sh
```

Windows：

```powershell
powershell -ExecutionPolicy Bypass -File servers\prod\start.ps1
# 也可以双击 servers\prod\start.cmd
```

`start` 不拉代码、默认不构建，适合日常重启；它会在缺少依赖/未迁移时做轻量初始化。
设置 `SKIP_INIT=1` 时跳过初始化，直接启动服务（适合 pm2/systemd 重启）。
API 自身托管 `apps/web/dist`，只暴露 **3000** 端口。

前台启动后先验证健康检查：

```bash
curl -fsS http://127.0.0.1:3000/api/health
# {"ok":true,"time":...}
```

确认成功后按 `Ctrl+C` 停止前台进程，再交给 pm2 或 systemd，避免 3000 端口被同时占用。

#### 5. 首次登录（Kozume，强制改密）

首次初始化在没有管理员时会创建种子账号。建议在首次初始化**之前**就在 `servers/prod/env` 里明确设置：

```bash
SEED_USERNAME=Kozume
SEED_EMAIL=kozume@midocean.com
SEED_PASSWORD="请替换为强密码"
```

`configs/default.env` 里的种子默认值只用于本地演示，部署时请用上面的值覆盖。

- 登录名：`Kozume`（写入数据库时会转成小写 `kozume`），邮箱：`kozume@midocean.com`
- 初始密码：上面配置的 `SEED_PASSWORD`（不能为空）
- 账号创建时带 `mustChangePassword=true`。首次登录后会被强制跳转到 `/change-password`；
  改密完成前，除查看自身信息、修改密码、退出登录外的接口都会被拒绝
- seed 是幂等的：同名账号已存在时跳过，**不会重置密码**
- 完成改密后，该账号即为管理员

#### 6. 无副作用预检

```bash
node scripts/deploy/init.mjs --check --server-dir servers/prod
bash servers/prod/update.sh --check
```

第一条校验环境、依赖、目录与脚本串联；第二条是发布预检（只检查配置与 Git 状态，不会 pull）。

Windows：

```powershell
node scripts\deploy\init.mjs --check --server-dir servers\prod
powershell -ExecutionPolicy Bypass -File servers\prod\update.ps1 --check
```

#### 7. 交给 pm2 / systemd 常驻

> pm2 与 systemd 二选一。切换前先停掉第 4 步的前台进程。

pm2：

```bash
cd web
TIMETABLE_SERVER=prod pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # 按提示执行它输出的 sudo 命令，开机自启
```

Windows PowerShell：

```powershell
cd web
$env:TIMETABLE_SERVER='prod'; pm2 start ecosystem.config.cjs
pm2 save
```

`ecosystem.config.cjs` 的 `cwd` 指向 `apps/api`，通过 `launch.mjs` 启动，并设置 `SKIP_INIT=1`。
常用命令：`pm2 status`、`pm2 logs timetable-api --lines 200`、`pm2 restart timetable-api`。

systemd：

```bash
sudo cp deploy/timetable-api.service /etc/systemd/system/timetable-api.service
sudo vim /etc/systemd/system/timetable-api.service   # 改 User/Group、WorkingDirectory、--server-dir
sudo systemctl daemon-reload
sudo systemctl enable --now timetable-api
```

需要改的路径与用户：

- `User` / `Group`：改成实际运行服务的系统用户
- `WorkingDirectory`：改成实际的 `web` 目录
- `ExecStart` 里的 `--server-dir`：改成实际的 `servers/prod` 路径

常用命令：`systemctl status timetable-api`、`journalctl -u timetable-api -f`。
只有修改 unit 文件才需要 `daemon-reload`；只改 `servers/prod/env` 时重启服务即可。

#### 8. Docker（可选，复用宿主机已有 MySQL）

```bash
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env：MYSQL_PASSWORD、SESSION_SECRET、APP_ORIGIN
docker compose -f deploy/docker-compose.external-db.yml up -d --build
```

不启动 db 服务，连接宿主机 MySQL：Linux 用 `host-gateway`，Windows/macOS 用 Docker Desktop 内置的
`host.docker.internal`。宿主机 MySQL 需允许 Docker 网段连接，示例见该 compose 文件顶部注释。

### 日常更新

1. 发布（拉代码 + 构建 + 迁移）：

   ```bash
   bash servers/prod/update.sh
   ```

   Windows：

   ```powershell
   powershell -ExecutionPolicy Bypass -File servers\prod\update.ps1
   # 也可以双击 servers\prod\update.cmd
   ```

   `update` 会执行 `git pull --ff-only`、安装依赖、`prisma generate`、构建前端、迁移和种子，
   但**不会自动重启服务**。工作区有未提交改动或无法快进时会中止，不会 force。

2. 重启（发布完成后按部署方式选一条）：

   - pm2：`pm2 restart timetable-api`
   - systemd：`sudo systemctl restart timetable-api`
   - 前台：`SKIP_INIT=1 bash servers/prod/start.sh`
   - Windows pm2：`$env:TIMETABLE_SERVER='prod'; pm2 restart ecosystem.config.cjs --update-env`

   **发布用 update，重启用 start / pm2 restart / systemctl restart**。重启入口不会拉代码，也不会构建。

### 运维操作（首次启动之后）

#### 查看状态

```bash
pm2 status                                   # pm2
sudo systemctl status timetable-api          # systemd
curl -fsS http://127.0.0.1:3000/api/health   # 健康检查
ss -lntp | grep :3000                        # 确认 3000 监听
```

Windows 查看端口：`Get-NetTCPConnection -LocalPort 3000`。

#### 查看日志

API 会把日志按天写入文件，默认目录是 `web/logs/`（`LOG_DIR` 默认 `../../logs`，相对 API 工作目录 `apps/api`）：

```text
web/logs/<年>/<月>/<日>/app.log     # 全部级别
web/logs/<年>/<月>/<日>/error.log   # 仅 error 及以上
```

日志为一行中文可读格式，控制台与文件内容一致，例如：

```text
2026-12-08 10:21:33 WARN  登录失败 user=Kozume ip=1.2.3.4
```

默认只记录排障需要的事件，正常成功的请求（200/201/204）不会写入：

- 服务启动、停止、未捕获异常；
- 所有 500 与未处理错误；
- 4xx 请求（方法、路径、状态码、IP）；
- 耗时超过 1 秒的慢请求（方法、路径、耗时）；
- 业务事件：登录成功/失败、修改密码、管理员创建账号/重置密码、备份导入/导出（含条数）。

临时排查需要完整访问日志时，在启动前设置 `LOG_REQUESTS=1`（默认 `0`）。

- 日期按 `TZ`（默认 `Asia/Shanghai`）的本地日期计算，跨零点自动切换到新日期目录，无需重启。
- 文件写入失败时会降级为仅控制台输出并打印一次警告，不影响服务。
- `LOG_RETENTION_DAYS` 默认 90，启动时与每次跨天时自动清理更早的日期目录；`LOG_DIR` 可用环境变量覆盖。

快速查看错误日志：

```bash
cat logs/2026/12/08/error.log                 # Linux / macOS（在 web/ 下）
tail -f logs/2026/12/08/app.log               # 实时跟踪
```

Windows PowerShell（日志为 UTF-8）：

```powershell
Get-Content .\logs\2026\12\08\error.log -Encoding UTF8 -Tail 100
Get-Content .\logs\2026\12\08\app.log -Encoding UTF8 -Wait
```

pm2 / systemd 仍会另行收集 stdout：

```bash
pm2 logs timetable-api --lines 200           # pm2 另存一份在 ~/.pm2/logs/
sudo journalctl -u timetable-api -f          # systemd 实时日志
sudo journalctl -u timetable-api --since "1 hour ago"
```

这些是进程 stdout 的副本，和上面按天分目录的文件日志相互独立；排查历史问题优先看 `logs/` 下的文件。

#### 修改 env 后重启

编辑 `servers/prod/env`（该文件不入库，不要提交），然后按部署方式重启：

```bash
# pm2：重新读取 ecosystem 里的 env 文件
TIMETABLE_SERVER=prod pm2 restart ecosystem.config.cjs --update-env

# systemd：launch.mjs 每次启动都会重新读取 servers/prod/env
sudo systemctl restart timetable-api

# 前台
SKIP_INIT=1 bash servers/prod/start.sh
```

Windows：

```powershell
$env:TIMETABLE_SERVER='prod'; pm2 restart ecosystem.config.cjs --update-env
```

改 `PORT` 后同步调整反向代理/防火墙；改 `BACKUP_DIR` 后确认目录存在且服务用户可写。

#### 回滚到上一个版本

1. 确认没有需要保留的未提交改动（`servers/prod/env` 等 gitignore 文件不受影响）：

   ```bash
   cd web
   git status --short
   git log --oneline -5
   ```

2. 回到上一个提交（只改本机，**不要 force push**）：

   ```bash
   git reset --hard <上一个提交的 SHA>
   ```

3. 重新构建 / 迁移 / 重启：

   ```bash
   node scripts/deploy/init.mjs --server-dir servers/prod
   # 若系统 Node 不满足、依赖 NODE_MODE=auto 的便携运行时：
   # .runtime/node/bin/node scripts/deploy/init.mjs --server-dir servers/prod
   # 然后 pm2 restart timetable-api 或 sudo systemctl restart timetable-api
   ```

注意：

- `init.mjs` 会重新安装依赖、生成 Prisma 客户端、构建前端并执行 `prisma migrate deploy`
- 代码回滚**不会自动回滚数据库迁移**；如果回滚跨过迁移，先做数据库备份并评估手动回滚
- `git reset --hard` 后下一次 `update.sh` 仍会拉回远端最新；想长期停留在旧版，请使用分支或 tag
- 如果错误提交已经推送且需要对外回滚，优先用 `git revert <commit>` 生成新提交，再正常走 `update`，不要 force push

#### 备份与 `BACKUP_DIR`

`BACKUP_DIR` 默认是 `./backups`，相对 API 的工作目录 `apps/api`，即 `web/apps/api/backups/`。
它存放的是**导入前快照**（`pre-import-<userId>-<timestamp>.json`），不是完整数据库备份；
生产环境建议改成绝对路径（如 `/var/backups/timetable`），并确保服务用户可写、定期清理/转存。

应用内也提供按用户的 JSON 导出/导入（`/api/backup/export`、`/api/backup/import`），导入前会自动写入上述快照。

数据库本身的备份使用 `mysqldump`（Linux/macOS）：

```bash
mysqldump --single-transaction --quick --routines --triggers \
  -h 127.0.0.1 -u timetable -p timetable \
  | gzip > /var/backups/timetable-$(date +%F-%H%M).sql.gz
```

恢复：

```bash
gunzip -c /var/backups/timetable-YYYY-MM-DD-HHMM.sql.gz \
  | mysql -h 127.0.0.1 -u timetable -p timetable
```

Windows PowerShell：

```powershell
mysqldump --single-transaction --quick --routines --triggers `
  -h 127.0.0.1 -u timetable -p timetable > timetable-backup.sql
```

建议用 cron / 计划任务每天备份并保留最近 14 天。

#### Windows 入口对照

| 操作 | Windows |
|---|---|
| 启动 | `powershell -ExecutionPolicy Bypass -File servers\prod\start.ps1` 或双击 `start.cmd` |
| 发布 | `powershell -ExecutionPolicy Bypass -File servers\prod\update.ps1` 或双击 `update.cmd` |
| 预检 | `node scripts\deploy\init.mjs --check --server-dir servers\prod` / `update.ps1 --check` |
| pm2 常驻 | `$env:TIMETABLE_SERVER='prod'; pm2 start ecosystem.config.cjs` |
| pm2 重启（含改 env） | `$env:TIMETABLE_SERVER='prod'; pm2 restart ecosystem.config.cjs --update-env` |
| 日志 / 状态 | `pm2 logs timetable-api --lines 200` / `pm2 status` |
| 回滚 | git 命令同上；`node scripts\deploy\init.mjs --server-dir servers\prod` |
| 数据库备份 | `mysqldump ... > timetable-backup.sql` |

### Docker 部署（内置 MySQL）

`web/deploy/` 提供 Docker Compose 模板（MySQL + API + Worker + Caddy）。复制 `deploy/.env.example` 为 `deploy/.env`，修改密码与域名后：

```bash
cd web/deploy
docker compose up -d --build
```

国内云主机绑定域名需要先完成 ICP 备案；Caddy 会自动申请 HTTPS 证书。
