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

任何服务器拉下代码后，只需填写 `servers/<name>/env` 里的少量本机配置，然后一条命令启动。
Linux 与 Windows 使用同一套 Node 脚本，行为一致。

#### 目录约定

| 路径 | 是否入库 | 说明 |
|---|---|---|
| `configs/default.env` | 是 | 所有服务器一致的默认值（端口、时区、备份目录等） |
| `servers/_template/` | 是 | 模板：`env.example`、`start.sh`、`start.ps1`、`start.cmd` |
| `servers/<name>/env` | 否 | 每台服务器一份，写数据库、域名、密钥 |
| `servers/<name>/start.*` | 否 | 从模板复制，按需修改 |
| `scripts/deploy/` | 是 | `init.mjs`、`run.mjs`、`common.mjs` |

配置优先级：`configs/default.env` < `servers/<name>/env` < 进程环境变量。

#### 1. 准备

- Node.js **>=20.19 或 >=22.12**（推荐 22 LTS）
- pnpm（`corepack enable` 或 `npm i -g pnpm`）
- MySQL 8.0，已创建数据库与账号
- 可选：pm2 或 systemd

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
| `SESSION_SECRET` | 可留空，首次启动会自动生成并写回本文件 |

其余默认值见 `configs/default.env`，需要时在 `servers/prod/env` 覆盖（如 `PORT`、`COOKIE_SECURE`、`BACKUP_DIR`）。

#### 3. 启动

脚本会先执行 init（依赖缺失时安装、`prisma generate`、构建前端、`prisma migrate deploy`、无管理员时执行种子），
再启动 API。API 自身托管 `apps/web/dist`，只暴露 **3000** 端口。

Linux / macOS：

```bash
bash servers/prod/start.sh
```

Windows（双击 `servers\prod\start.cmd` 也可以）：

```powershell
powershell -ExecutionPolicy Bypass -File servers\prod\start.ps1
```

跳过初始化（例如已经部署过、只想重启）：

```bash
SKIP_INIT=1 bash servers/prod/start.sh
```

Windows PowerShell：`$env:SKIP_INIT='1'; .\servers\prod\start.ps1`。

#### 4. 无副作用预检

首次正式启动前，可以先校验环境、依赖、目录与脚本串联（不会装依赖、不会连数据库、不会启动服务）：

```bash
node scripts/deploy/init.mjs --check --server-dir servers/prod
```

#### 5. pm2

```bash
cd web
TIMETABLE_SERVER=prod pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Windows PowerShell：

```powershell
$env:TIMETABLE_SERVER='prod'; pm2 start ecosystem.config.cjs
```

`ecosystem.config.cjs` 会读取 `configs/default.env` 与 `servers/<name>/env`，`cwd` 固定为 `apps/api`。

#### 6. systemd

```bash
sudo cp deploy/timetable-api.service /etc/systemd/system/timetable-api.service
sudo vim /etc/systemd/system/timetable-api.service   # 改 User、WorkingDirectory、--server-dir
sudo systemctl daemon-reload
sudo systemctl enable --now timetable-api
```

常驻服务使用 `SKIP_INIT=1` 只执行 run；首次部署请先手动跑一次 `start.sh` 完成 init。

#### 7. Docker（复用宿主机已有 MySQL）

```bash
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env：MYSQL_PASSWORD、SESSION_SECRET、APP_ORIGIN
docker compose -f deploy/docker-compose.external-db.yml up -d --build
```

不启动 db 服务，连接宿主机 MySQL：Linux 用 `host-gateway`，Windows/macOS 用 Docker Desktop 内置的
`host.docker.internal`。宿主机 MySQL 需允许 Docker 网段连接，示例见该 compose 文件顶部注释。

### Docker 部署（内置 MySQL）

`web/deploy/` 提供 Docker Compose 模板（MySQL + API + Worker + Caddy）。复制 `deploy/.env.example` 为 `deploy/.env`，修改密码与域名后：

```bash
cd web/deploy
docker compose up -d --build
```

国内云主机绑定域名需要先完成 ICP 备案；Caddy 会自动申请 HTTPS 证书。
