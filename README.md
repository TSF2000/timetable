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

### 部署

`web/deploy/` 提供 Docker Compose 模板（MySQL + API + Worker + Caddy）。复制 `deploy/.env.example` 为 `deploy/.env`，修改密码与域名后：

```bash
cd web/deploy
docker compose up -d --build
```

国内云主机绑定域名需要先完成 ICP 备案；Caddy 会自动申请 HTTPS 证书。
