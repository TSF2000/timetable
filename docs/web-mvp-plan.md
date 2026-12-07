# 网页版排课应用（Web MVP）开发方案

> 文档性质：技术方案 / 实施计划，不包含实际工程代码。
> 目标：在保留现有 iOS 版使用习惯的前提下，做一个手机浏览器可用、可安装为 PWA 的网页版排课应用。第一阶段在作者 Mac 本地运行，后续迁移到云服务器。
> 现有 iOS 版参考：[Lesson.swift](../ios/Timetable/Models/Lesson.swift)、[Student.swift](../ios/Timetable/Models/Student.swift)、[Payment.swift](../ios/Timetable/Models/Payment.swift)、[LessonService.swift](../ios/Timetable/Support/LessonService.swift)、[BackupManager.swift](../ios/Timetable/Support/BackupManager.swift)、[ScheduleView.swift](../ios/Timetable/Views/Schedule/ScheduleView.swift)。

---

## 0. 一页结论

| 项目 | 决策 |
|---|---|
| 形态 | 响应式 Web SPA + PWA，手机优先，桌面可用 |
| 前端 | React 19 + TypeScript + Vite + React Router + TanStack Query + Tailwind CSS 4 |
| 后端 | Node.js 22 LTS + TypeScript + Fastify 5 + Prisma（当前稳定版） |
| 数据库 | MySQL 8.0（8.0.36+），InnoDB，utf8mb4 |
| 认证 | 邮箱 + 密码，Argon2id 哈希，服务端 Session（HttpOnly Cookie） |
| 多用户 | 所有业务表带 `user_id`，按账号强隔离；预留 `role` 与后续组织模型 |
| 提醒 | Web Push（VAPID）+ `.ics` 日历订阅，双路径 |
| 定时任务 | 独立 worker 进程，cron 每分钟扫描 `reminder_jobs`，MySQL `SKIP LOCKED` 防重复 |
| 本地部署 | Docker Compose：MySQL + API + Worker + Web + Caddy（本地 HTTPS） |
| 云上部署 | 同一套 Compose 迁到云主机；国内需域名备案，Caddy 自动签证书 |
| 数据迁移 | 网页版备份 JSON 与 iOS 版结构兼容，可直接导入 iOS 导出的备份 |
| 最小可用范围 | 账号、周课表、课程增删改、重复排课、学生档案、课时收款、统计、提醒、备份 |
| 明确不做 | 家长端、在线支付、多机构/共享课表、消息、退款分期、离线编辑、双向日历同步 |

---

## 1. 范围与边界

### 1.1 目标用户与使用方式

- 1–3 位老师，每人一个独立账号，各自只看到自己的学生、课程、收款。
- 主要使用设备：iPhone（Safari，添加到主屏幕后使用）和 Mac 桌面浏览器。
- 不做家长/学生登录，不做对外预约，不做机构管理。
- 数据模型预留多用户扩展：未来可能增加“机构/工作空间”和“管理员/教师/助理”角色，但 MVP 只实现 `admin` / `teacher` 两个角色值，不做角色管理界面。

### 1.2 本期必须实现（MVP）

1. **账号**：邮箱 + 密码注册、登录、登出、保持登录；数据按账号隔离。
2. **周课表**：周一至周日七列；上一周/下一周/回到本周；显示日期区间；今天高亮。
3. **课程卡片**：学生摘要（`张三、李四 +2`）、科目、阶段、课次类型、线上/线下、一对一/班课、时间段、已上/待上；按课次类型着色，已上置灰。
4. **顶部统计**：待上课/已上课切换，分别统计正课、复习课、试听数量及合计。
5. **课程增删改**：学生多选、课次类型、科目、阶段、线上/线下、一对一/班课、日期、起止时间、提醒开关与提前分钟数（默认 15）。
6. **重复排课**：每周重复，设置开始日期与结束日期；编辑/删除支持「仅此次 / 此后全部」。
7. **学生档案**：姓名、阶段、备注、课时单价、默认收款方式；列表 + 详情。
8. **课时与收款**：预收套餐（金额 + 课时数）、单次课收款；**正课**标为已上时每个学生各扣 1 节（复习/试听免费不扣）；学生页显示剩余课时、累计已上、累计收款、欠费；收款流水。
9. **统计**：时间范围 + 学生 + 阶段/科目/课次类型/线上或线下/一对一班课五个维度组合筛选，统计已上节数与收款合计。
10. **提醒**：Web Push + `.ics` 日历订阅，服务端定时任务触发。
11. **备份**：JSON 导出/导入；SQL dump 作为运维级备份路径。

### 1.3 明确不做（本期）

- 家长端、学生端、对外公开课表或预约。
- 在线支付、退款、分期、优惠券、课时转让。
- 多老师共享同一份课表、机构/团队协作、跨账号查看。
- 消息/聊天/评论、上课签到、作业与教材管理。
- 自定义科目/阶段/课次类型（枚举固定，后续可扩展）。
- 复杂重复规则（隔周、每月第几个周几、按工作日、跳过节假日）；寒暑假通过“结束旧系列 + 新建新系列”处理。
- 课程拖拽改期、冲突检测（同一学生同一时段重叠）。
- 离线编辑与离线冲突合并；PWA 只做应用壳缓存，不做离线写。
- 日历双向同步（只提供只读 `.ics` 订阅）。
- 邮件验证、邮件找回密码（本期不做，列入待确认）。
- 原生 App / 安卓专属推送。

### 1.4 与 iOS 现有行为对齐

为避免网页版和 iOS 版“同名不同义”，以下行为按 iOS 现状实现；有差异的地方已单独标注。

| 行为 | iOS 现状 | Web MVP 方案 |
|---|---|---|
| 一周起始 | 周一 | 周一 |
| 枚举值 | `regular/review/trial`、`vocabulary/grammar/reading/speaking/writing`、`junior1…ielts`、`offline/online`、`oneOnOne/group` | 数据库与 JSON 直接使用同一套原始值，零映射 |
| 阶段默认值 | 选第一个学生时自动取其阶段，用户可覆盖 | 相同 |
| 班课扣课时 | 标记已上时，每位参与学生各扣 1 节；复习课/试听课同样扣 | **已确认调整**：只有正课（`regular`）扣 1 节；复习课（`review`）与试听课（`trial`）免费，不扣套餐课时 |
| 套餐扣减顺序 | 收款日期最早的、且有剩余课时的套餐 | 相同，按 `paid_at ASC, id ASC` |
| 剩余课时不足 | 允许标记已上，`consumed_payment_id` 为空，欠费增加 | 相同，前端给出提示 |
| 欠费 | `已上节数 × 当前课时单价 - 累计收款`，最小 0 | 相同 |
| 重复排课 | 新建时按周物化课程行，最多 120 节 | 相同，服务端物化 |
| 系列编辑 | 仅此次 / 此后全部；改时间只改时分，不改发生日期 | 相同；「此后全部」不复活中间被单次删除的课 |
| 统计口径 | 只统计已上课程；收款按时间/学生/阶段过滤 | 相同；学生 + 时间 + 阶段/科目/课次类型/线上或线下/一对一班课（五维）筛选对课程生效，收款仅时间/学生/阶段生效 |
| 课时单价 | 学生各自一个单价 | 相同；每个学生可有不同 `price_per_lesson`，欠费按当前单价计算，不做历史价快照 |
| 备份 JSON | `version/exportedAt/students/lessons/payments` | 保持同结构、同字段名、同枚举值；导入时按 `seriesID` 重建 `lesson_series` |

---

## 2. 技术选型与理由

### 2.1 总览

```
┌─────────────────────────────┐
│ 浏览器 / iPhone PWA          │
│ React SPA + Service Worker  │
└──────────────┬──────────────┘
               │ HTTPS / REST JSON
┌──────────────▼──────────────┐
│ Caddy（本地/云上 TLS 终止）  │
└───────┬──────────────┬──────┘
        │              │
┌───────▼──────┐ ┌─────▼────────┐
│ Web 静态资源  │ │ API (Fastify)│
└──────────────┘ └─────┬────────┘
                       │
              ┌────────▼────────┐
              │ Worker (cron)   │
              └────────┬────────┘
                       │
              ┌────────▼────────┐
              │ MySQL 8.0       │
              └─────────────────┘
```

### 2.2 后端：Node.js 22 + Fastify + Prisma

**选择理由：**

- 前后端统一 TypeScript，可共享枚举、Zod 校验、日期与金额工具，减少“Swift 一套、Web 一套”的语义漂移。
- Fastify 轻量、启动快、插件生态够用；对 1–3 人的业务量完全过剩，不需要 NestJS 的模块/依赖注入体系。
- Prisma 提供类型安全查询、迁移和关系加载；MySQL 是明确要求，Prisma 对 MySQL 支持成熟。
- 提醒需要长驻进程与定时扫描，独立 Node worker 比 Serverless 更简单、更可控。

**不选其他方案的原因：**

- Next.js 全栈：SSR 对内部工具没有收益，且 worker 与 Web 部署耦合。
- Java/Spring 或 Go：可维护性没问题，但无法与前端共享类型，开发速度不占优。
- Python/FastAPI：同样可行，但团队现有 iOS 是 Swift，若后续还要写脚本，TypeScript 的前端复用价值更高。

**关键依赖：**

| 用途 | 库 |
|---|---|
| Web 框架 | `fastify`、`@fastify/cookie`、`@fastify/rate-limit`、`@fastify/static` |
| ORM/迁移 | `prisma`、`@prisma/client` |
| 校验 | `zod` |
| 密码 | `@node-rs/argon2`（Argon2id） |
| 日期/时区 | `luxon` |
| Web Push | `web-push` |
| ICS | `ical-generator` |
| 定时 | `node-cron` |
| 日志 | `pino`（Fastify 内置） |
| 测试 | `vitest`、`@testcontainers/mysql` |

### 2.3 前端：React + Vite + TanStack Query + Tailwind

- **React 19 + TypeScript**：生态成熟，移动端组件与表单方案多；若更熟悉 React 18，方案不依赖 19 的新特性。
- **Vite**：本地开发快；`vite-plugin-pwa` 直接产出 Service Worker 与 manifest。
- **React Router**：周次、筛选条件、课程编辑弹层都用 URL 表达，刷新和浏览器后退不会丢状态。
- **TanStack Query**：服务端状态缓存、失效、乐观更新；避免自己写一套请求状态机。
- **Tailwind CSS 4**：按现有 iOS `Theme.swift` 的颜色做设计变量，快速实现七列紧凑布局；若团队使用 3.4 也可，样式方案不变。
- **react-hook-form + Zod**：表单校验与后端共享 schema。
- **lucide-react**：轻量图标（线上/线下、一对一班课、提醒、删除等）。
- **sonner** 或自研 Toast：操作反馈（扣课时、保存成功、推送结果）。

不做 SSR、不做微前端、不引入 Redux。服务端状态交给 TanStack Query，URL 状态交给 React Router，表单状态交给 react-hook-form。

### 2.4 数据库：MySQL 8.0

- 使用 **MySQL 8.0.36+**（LTS 线），InnoDB，`utf8mb4_0900_ai_ci`。
- 选择 8.0 而不是 5.7：需要 `CHECK` 约束、`SKIP LOCKED`、生成列、窗口函数（统计备用）。
- 金额用 `DECIMAL(10,2)`，不使用 `FLOAT/DOUBLE`。
- 时间统一存 UTC 的 `DATETIME(3)`，展示时按用户时区转换。
- 字符主键用 `CHAR(36)` UUID，便于与 iOS 备份中的 UUID 直接对应；用户表用自增 `BIGINT`。

### 2.5 PWA

- `manifest.webmanifest`：`display: standalone`，`start_url: /schedule`，主题色沿用 iOS 的青绿色。
- 自定义 Service Worker（`vite-plugin-pwa` 的 `injectManifest` 模式）：
  - 预缓存应用壳（HTML/JS/CSS/图标）。
  - API GET 采用 network-first，超时回退缓存；不做离线写。
  - 处理 `push` 与 `notificationclick`。
- 更新策略：提示“有新版本”，用户确认后刷新，避免编辑中途被强制刷新。

### 2.6 部署方式

- 本地：Docker Compose 起 MySQL；API/Web 可在宿主机热更新开发；需要手机测试时用 Caddy 提供本地 HTTPS。
- 云上：同一套 Compose，Caddy 自动申请 Let's Encrypt 证书；MySQL 数据卷或云数据库；每日 `mysqldump` 到对象存储。
- 不引入 Kubernetes、不引入消息队列。1–3 人的规模，单机 Compose + 定时备份足够。

---

## 3. 数据库设计

### 3.1 设计原则

1. **账号隔离**：`students`、`lessons`、`payments`、`lesson_series`、`reminder_jobs`、`push_subscriptions`、`calendar_tokens` 都带 `user_id`。所有查询必须带 `user_id`，禁止只按主键查。
2. **时间**：业务时间统一 UTC `DATETIME(3)`。`repeat_start`、`repeat_until` 是“用户本地日期”，用 `DATE`；`paid_at` 为了兼容 iOS 备份保留为 `DATETIME(3)`。**MySQL 服务端与会话时区必须设为 UTC**（`--default-time-zone=+00:00`，连接后 `SET time_zone='+00:00'`），否则 `CURRENT_TIMESTAMP` 会按服务器本地时区写入，导致 8 小时偏移；容器 `TZ=Asia/Shanghai` 只影响日志。
3. **金额**：`DECIMAL(10,2)`；API 输出为元（number 或字符串，见 4.1），备份 JSON 输出为 number，兼容 iOS 的 `Double`。
4. **重复课程**：像 iOS 一样**物化**每一节课，`series_id` 关联；另设极简 `lesson_series` 表保存重复结束日期，避免“最后一节被单独删除后找不到系列边界”。
5. **扣课时可逆**：`lesson_students.consumed_payment_id` 记录“这节已上扣的是哪个套餐”，取消已上或删除课程时据此恢复。
6. **硬删除 + 事务**：MVP 不做软删除；删除学生/课程/收款都在事务内完成，并在 UI 二次确认。学生删除会级联删除其收款与参与关系，风险在 10.3 说明。
7. **不建冗余统计表**：学生剩余课时、累计已上、累计收款都用聚合查询实时计算；1–3 人数据量下完全够用，避免双写不一致。
8. **多用户扩展路径**：未来若需要机构/共享，新增 `organizations(id, name)` 与 `memberships(user_id, org_id, role)`，业务表增加 `org_id`，把现有 `user_id` 视为“个人默认工作空间”的所有者；本期不实现，避免为假设需求增加复杂度。

### 3.2 实体关系

```
users 1 ── N students
users 1 ── N lessons
users 1 ── N payments
users 1 ── N lesson_series
users 1 ── N push_subscriptions
users 1 ── N calendar_tokens
users 1 ── N sessions

students 1 ── N payments
students N ── M lessons        （通过 lesson_students）
lesson_series 1 ── N lessons
lessons 1 ── N lesson_students
lessons 1 ── 1 reminder_jobs   （每节课最多一条提醒任务）
payments 1 ── N lesson_students.consumed_payment_id
```

| 表 | 作用 | 关键关系 |
|---|---|---|
| `users` | 账号、角色、时区、默认提醒 | 1:N 所有业务表 |
| `sessions` | 登录会话，仅存 token 哈希 | N:1 `users` |
| `students` | 学生档案、阶段、课时单价 | 1:N `payments`；N:M `lessons` |
| `payments` | 收款流水：套餐 / 单次 | N:1 `students`；1:N 扣课记录 |
| `lesson_series` | 每周重复系列的起止日期 | 1:N `lessons` |
| `lessons` | 物化后的单节课 | N:1 `lesson_series`；N:M `students`；1:1 `reminder_jobs` |
| `lesson_students` | 课程-学生参与关系与扣课来源 | N:1 `lessons` / `students` / `payments` |
| `reminder_jobs` | 待发送的提醒任务 | 1:1 `lessons` |
| `push_subscriptions` | Web Push 设备订阅 | N:1 `users` |
| `calendar_tokens` | ICS 订阅 token | N:1 `users` |

### 3.3 建表 DDL

> 以下 DDL 是目标物理结构，作为首个 migration 的基线。Prisma schema 与之对应；`CHECK` 约束、生成列等 Prisma schema 不便表达的部分，放在手写 SQL migration 中。

#### users

```sql
CREATE TABLE users (
  id                        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email                     VARCHAR(255)    NOT NULL,
  password_hash             VARCHAR(255)    NOT NULL,
  display_name              VARCHAR(64)     NOT NULL DEFAULT '',
  role                      ENUM('admin','teacher') NOT NULL DEFAULT 'teacher',
  timezone                  VARCHAR(64)     NOT NULL DEFAULT 'Asia/Shanghai',
  default_reminder_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 15,
  created_at                DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at                DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                              ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

说明：

- `utf8mb4_0900_ai_ci` 让邮箱唯一索引大小写不敏感；注册/登录时仍统一 `trim().toLowerCase()`。
- `role` 本期只用于“是否可管理用户”，没有管理界面；首个账号由 seed 脚本创建为 `admin`。
- 预留 `timezone`，MVP 固定 `Asia/Shanghai`，但查询和 ICS 生成按该字段处理。

#### sessions

```sql
CREATE TABLE sessions (
  id            CHAR(36)        NOT NULL,
  user_id       BIGINT UNSIGNED NOT NULL,
  token_hash    CHAR(64) COLLATE ascii_bin NOT NULL, -- SHA-256(随机 token) 的十六进制
  expires_at    DATETIME(3)     NOT NULL,
  last_used_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ip            VARCHAR(45)     NULL,
  user_agent    VARCHAR(255)    NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_sessions_token (token_hash),
  KEY idx_sessions_user_exp (user_id, expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

- Cookie 里只放随机 token，数据库只存哈希；登出即删行。
- 过期时间 30 天，滑动续期（每次请求超过 24 小时未续期则更新 `expires_at`）。
- 定时清理 `expires_at < NOW()` 的行。

#### students

```sql
CREATE TABLE students (
  id                CHAR(36)        NOT NULL,
  user_id           BIGINT UNSIGNED NOT NULL,
  name              VARCHAR(50)     NOT NULL,
  stage             ENUM('junior1','junior2','junior3',
                         'senior1','senior2','senior3','ielts') NOT NULL,
  note              VARCHAR(500)    NOT NULL DEFAULT '',
  price_per_lesson  DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  payment_method    VARCHAR(20)     NOT NULL DEFAULT '微信',
  created_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at        DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                      ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_students_user_name (user_id, name),
  CONSTRAINT fk_students_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_students_price CHECK (price_per_lesson >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

#### payments

```sql
CREATE TABLE payments (
  id                 CHAR(36)        NOT NULL,
  user_id            BIGINT UNSIGNED NOT NULL,
  student_id         CHAR(36)        NOT NULL,
  kind               ENUM('package','single') NOT NULL,
  amount             DECIMAL(10,2)   NOT NULL,
  lesson_count       INT UNSIGNED    NOT NULL DEFAULT 0,
  remaining_lessons  INT UNSIGNED    NOT NULL DEFAULT 0,
  paid_at            DATETIME(3)     NOT NULL,
  payment_method     VARCHAR(20)     NOT NULL DEFAULT '',
  note               VARCHAR(500)    NOT NULL DEFAULT '',
  created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                       ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_payments_user_paid (user_id, paid_at),
  KEY idx_payments_student_paid (student_id, paid_at),
  CONSTRAINT fk_payments_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT chk_payments_amount CHECK (amount >= 0),
  CONSTRAINT chk_payments_lessons CHECK (remaining_lessons <= lesson_count)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

说明：

- `single`（单次课收款）的 `lesson_count = remaining_lessons = 0`。
- `remaining_lessons` 是可用余额的唯一事实来源；`lesson_students.consumed_payment_id` 只用于撤销时知道还给哪个套餐。
- 删除收款：如果 `remaining_lessons < lesson_count`（已被扣过），API 返回 409，要求先取消对应课程的“已上”，避免余额与扣课记录漂移。
- 跨用户一致性（`payments.user_id` 与 `students.user_id` 一致）由应用层校验 + 集成测试保证；1–3 人规模不引入复合外键的复杂度。

#### lesson_series

```sql
CREATE TABLE lesson_series (
  id             CHAR(36)        NOT NULL,
  user_id        BIGINT UNSIGNED NOT NULL,
  repeat_start   DATE            NOT NULL,
  repeat_until   DATE            NOT NULL,
  created_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                   ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_series_user (user_id),
  CONSTRAINT fk_series_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_series_range CHECK (repeat_until >= repeat_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

只存“系列的时间边界”，课程属性（科目、阶段、时间、学生等）都存在 `lessons` 上。这样：

- 单独删除中间某节课，不会破坏系列边界；
- “此后全部”编辑时，用 `repeat_until` 判断是“缩短删除”还是“延长补齐”；
- 系列最后一节被删后，仍能正确结束系列。

#### lessons

```sql
CREATE TABLE lessons (
  id                 CHAR(36)        NOT NULL,
  user_id            BIGINT UNSIGNED NOT NULL,
  series_id          CHAR(36)        NULL,
  kind               ENUM('regular','review','trial') NOT NULL,
  subject            ENUM('vocabulary','grammar','reading','speaking','writing') NOT NULL,
  stage              ENUM('junior1','junior2','junior3',
                         'senior1','senior2','senior3','ielts') NOT NULL,
  format             ENUM('offline','online') NOT NULL,
  class_kind         ENUM('oneOnOne','group') NOT NULL,
  start_at           DATETIME(3)     NOT NULL,      -- UTC
  end_at             DATETIME(3)     NOT NULL,      -- UTC
  is_completed       TINYINT(1)      NOT NULL DEFAULT 0,
  completed_at       DATETIME(3)     NULL,
  reminder_enabled   TINYINT(1)      NOT NULL DEFAULT 1,
  reminder_minutes   SMALLINT UNSIGNED NOT NULL DEFAULT 15,
  created_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at         DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                                       ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_lessons_user_start (user_id, start_at),
  KEY idx_lessons_user_completed_start (user_id, is_completed, start_at),
  KEY idx_lessons_series_start (series_id, start_at),
  CONSTRAINT fk_lessons_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_lessons_series FOREIGN KEY (series_id)
    REFERENCES lesson_series(id) ON DELETE SET NULL,
  CONSTRAINT chk_lessons_time CHECK (end_at > start_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

#### lesson_students

```sql
CREATE TABLE lesson_students (
  lesson_id           CHAR(36)        NOT NULL,
  student_id          CHAR(36)        NOT NULL,
  sort_order          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  consumed_payment_id CHAR(36)        NULL,
  PRIMARY KEY (lesson_id, student_id),
  KEY idx_ls_student_lesson (student_id, lesson_id),
  KEY idx_ls_payment (consumed_payment_id),
  CONSTRAINT fk_ls_lesson FOREIGN KEY (lesson_id)
    REFERENCES lessons(id) ON DELETE CASCADE,
  CONSTRAINT fk_ls_student FOREIGN KEY (student_id)
    REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_ls_payment FOREIGN KEY (consumed_payment_id)
    REFERENCES payments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

对应 iOS 的 `Participant`。`sort_order` 决定学生摘要顺序；`consumed_payment_id` 支持撤销扣课。

#### reminder_jobs

```sql
CREATE TABLE reminder_jobs (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     BIGINT UNSIGNED NOT NULL,
  lesson_id   CHAR(36)        NOT NULL,
  fire_at     DATETIME(3)     NOT NULL,             -- UTC
  status      ENUM('pending','sending','sent','skipped','failed')
                              NOT NULL DEFAULT 'pending',
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error  VARCHAR(255)    NULL,
  sent_at     DATETIME(3)     NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
                               ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_reminder_lesson (lesson_id),
  KEY idx_reminder_due (status, fire_at),
  CONSTRAINT fk_reminder_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reminder_lesson FOREIGN KEY (lesson_id)
    REFERENCES lessons(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

每节课最多一条提醒任务。修改课程时间/提醒设置时更新；课程完成或删除时置 `skipped` 或级联删除。

#### push_subscriptions

```sql
CREATE TABLE push_subscriptions (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          BIGINT UNSIGNED NOT NULL,
  endpoint         VARCHAR(500)    NOT NULL,
  endpoint_hash    CHAR(64) GENERATED ALWAYS AS (SHA2(endpoint, 256)) STORED,
  p256dh           VARCHAR(255)    NOT NULL,
  auth             VARCHAR(255)    NOT NULL,
  user_agent       VARCHAR(255)    NULL,
  failure_count    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  last_success_at  DATETIME(3)     NULL,
  created_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_push_endpoint (endpoint_hash),
  KEY idx_push_user (user_id),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

- 同一个浏览器 endpoint 唯一，重复订阅执行 upsert。
- 推送返回 404/410 时删除该订阅；连续失败累计，超过阈值也删除。

#### calendar_tokens

```sql
CREATE TABLE calendar_tokens (
  id            CHAR(36)        NOT NULL,
  user_id       BIGINT UNSIGNED NOT NULL,
  token         CHAR(43) COLLATE ascii_bin NOT NULL, -- 32 字节随机数的 base64url，区分大小写
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  rotated_at    DATETIME(3)     NULL,
  last_used_at  DATETIME(3)     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_calendar_token (token),
  KEY idx_calendar_user (user_id),
  CONSTRAINT fk_calendar_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
```

日历客户端无法带 Cookie/Authorization，只能把 token 放在 URL 里。该 token 只授予“只读课表”权限，可随时轮换；风险与取舍见 10.4。

### 3.4 关键查询与索引说明

| 查询 | 走索引 |
|---|---|
| 某用户某周课程 | `idx_lessons_user_start (user_id, start_at)` |
| 某用户已上课程统计 | `idx_lessons_user_completed_start` |
| 某系列全部课程 | `idx_lessons_series_start` |
| 某学生全部课程 | `idx_ls_student_lesson` |
| 某学生收款流水 | `idx_payments_student_paid` |
| 某用户时间范围收款 | `idx_payments_user_paid` |
| 到期提醒任务 | `idx_reminder_due (status, fire_at)` |

**不要做的事：**

- 不要只按 `id` 查询课程后返回（必须先带 `user_id` 条件），防止 IDOR。
- 不要在 `lessons` 上存学生姓名/科目文案等冗余字段；枚举用原始值，文案由前端映射。
- 不要用 `DATETIME` 存本地时间；所有计算边界在应用层用 Luxon 完成。

### 3.5 重复排课的存储与展开规则

**新建重复课程：**

1. 以用户选择的本地日期为起点，按每 7 天生成一节，直到 `repeat.until`（含当天）。
2. 单次创建最多 120 节（与 iOS 一致），超过则 422。
3. 插入一条 `lesson_series`（`repeat_start` / `repeat_until`），每节课 `series_id` 指向它。
4. 每节课按所选学生写入 `lesson_students`；**单节**创建时若勾选“已上完”，且课次类型为正课，立即执行扣课时（复习/试听不扣）；**重复创建一律按待上生成**，避免一次误扣整个系列。

**「仅此次」编辑：**

- 只更新该 `lesson` 行（含日期/时间/属性/学生）。
- 学生变化时做 diff：新增学生若已上则扣课；移除学生若已扣课则恢复。
- 修改“已上”状态走统一的完成/撤销逻辑。

**「此后全部」编辑：**

- 定位该节在系列中的本地日期 `anchorDate`。
- 对 `series_id` 相同且本地日期 `>= anchorDate` 的所有课程，更新课程属性与**时分**；不改变各自的发生日期（避免整段平移）。
- 学生名单变化时，对每节已上的正课分别做 diff：新增学生扣 1 节，移除学生恢复 1 节；复习/试听不涉及扣减。不能只改 `lesson_students` 关系表。
- 若 `repeat_until` 缩短：删除新结束日期之后的课程（先恢复已扣课时），更新系列结束日期。
- 若 `repeat_until` 延长：从**旧结束日期之后**按周补齐到新结束日期；旧范围内被单次删除的课不会被复活。
- “已上完”状态只作用于当前这节课，不批量改整个系列（与 iOS 一致）。

**「仅此次」/「此后全部」删除：**

- 仅此次：恢复该节每个学生的扣课，删除该节；如果系列已无课程，删除系列。
- 此后全部：删除 `>= anchorDate` 的所有系列课程并恢复扣课；若 `anchorDate` 之前还有课，则把 `repeat_until` 改成“剩余最后一节的日期”；否则删除系列。

**寒暑假：**

- 编辑系列，把 `repeat_until` 调到放假前；再新建一个从开学日开始的系列。UI 在重复结束日期下方提示这一用法。

### 3.6 扣课时与收款的原子操作

**标记已上：**

扣减规则（已确认）：**只有正课（`lessons.kind = 'regular'`）扣课时**；复习课与试听课免费，`consumed_payment_id` 始终为 `NULL`，也不计入欠费的应收部分。

```text
BEGIN;
SELECT * FROM lessons WHERE id = ? AND user_id = ? FOR UPDATE;
-- 幂等：若 is_completed 已为 true，直接返回
UPDATE lessons SET is_completed = 1, completed_at = UTC_TIMESTAMP(3) WHERE id = ?;

IF lesson.kind = 'regular' THEN
  FOR each student IN lesson_students(lesson_id):
    SELECT id, remaining_lessons
      FROM payments
     WHERE student_id = ? AND kind = 'package' AND remaining_lessons > 0
     ORDER BY paid_at ASC, id ASC
     LIMIT 1
     FOR UPDATE;

    IF found:
      UPDATE payments SET remaining_lessons = remaining_lessons - 1 WHERE id = ?;
      UPDATE lesson_students
         SET consumed_payment_id = ?
       WHERE lesson_id = ? AND student_id = ?;
    ELSE:
      -- 不阻断，记欠费；consumed_payment_id 保持 NULL
    END IF;
  END FOR;
END IF;

UPDATE reminder_jobs SET status = 'skipped' WHERE lesson_id = ?;
COMMIT;
```

**撤销已上：**

```text
BEGIN;
SELECT * FROM lessons WHERE id = ? AND user_id = ? FOR UPDATE;
UPDATE lessons SET is_completed = 0, completed_at = NULL WHERE id = ?;

FOR each student IN lesson_students(lesson_id):
  IF consumed_payment_id IS NOT NULL:
    UPDATE payments
       SET remaining_lessons = LEAST(lesson_count, remaining_lessons + 1)
     WHERE id = consumed_payment_id AND user_id = ?;
    UPDATE lesson_students SET consumed_payment_id = NULL
     WHERE lesson_id = ? AND student_id = ?;
  END IF;
END FOR;

-- 若课程在未来且提醒开启，重新计算提醒任务
COMMIT;
```

**删除课程 / 删除学生 / 删除套餐：**

- 删除课程：先逐学生恢复扣课，再删 `lessons`（`lesson_students`、`reminder_jobs` 级联删除）。
- 删除学生：`students` 级联删除 `payments` 与 `lesson_students`；随后删除“没有任何学生”的课程，避免课表出现空课。
- 删除套餐：若 `remaining_lessons < lesson_count`（已使用），拒绝删除并提示先取消对应课程的已上；未使用的套餐可直接删。
- 所有多步操作使用事务；遇到死锁重试 2 次。

**学生财务聚合（实时查询）：**

```text
remainingLessons = SUM(payments.remaining_lessons) WHERE student_id=? AND kind='package'
completedCount   = COUNT(lesson_students JOIN lessons ON ... WHERE student_id=? AND lessons.is_completed=1)
billableCount    = COUNT(lesson_students JOIN lessons ON ...
                         WHERE student_id=? AND lessons.is_completed=1 AND lessons.kind='regular')
totalReceived    = SUM(payments.amount) WHERE student_id=?
totalDue         = billableCount * students.price_per_lesson     -- 当前单价；试听/复习不计应收
outstanding      = MAX(0, totalDue - totalReceived)
```

> 说明：`completedCount` 用于学生页展示“累计已上”，包含正课/复习/试听；欠费只按正课计算。`price_per_lesson` 是每个学生各自的字段，不同学生可以不同；欠费按**当前**单价回溯计算，不保存历史单价快照（已确认）。

---

## 4. API 设计

### 4.1 通用约定

- 基础路径：`/api`。
- 认证：生产使用 `__Host-sid`（HttpOnly + Secure + SameSite=Lax，Path=/，无 Domain）。本地 `http://localhost` 开发时通过 Vite 代理 `/api`，使用 `COOKIE_SECURE=false` 与普通 Cookie 名 `sid`（`__Host-` 前缀要求 Secure，不能在 HTTP 下使用），避免 Safari 拒绝 Cookie。
- 请求/响应：`application/json; charset=utf-8`。
- 成功响应直接返回业务对象；错误统一：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "结束时间需要晚于开始时间",
    "details": [{ "field": "endAt", "message": "..." }]
  }
}
```

- 时间参数：
  - 日期型参数（周查询、统计范围）用 `YYYY-MM-DD`，按 `users.timezone` 解释，结束日期为**开区间**。
  - 日期时间型参数用带偏移的 ISO 8601，例如 `2026-12-08T18:00:00+08:00`，服务端转 UTC 存储。
- 金额：API 普通响应用 number（元，最多 2 位小数）；备份 JSON 也用 number，保证与 iOS 互通。
- 分页：学生/课程量小，列表不分页；收款流水与上课记录支持 `limit`（默认 100，最大 500）。
- 鉴权中间件统一解析 Session，把 `request.user` 注入；所有业务查询必须带 `user_id`。
- 登录/注册接口限流：每 IP 每分钟 10 次；登录失败 5 次后指数退避。
- **CSRF 防护**：所有非 GET/HEAD/OPTIONS 请求校验 `Origin`（缺失时回退 `Referer`）必须与 `APP_ORIGIN` 同源；`SameSite=Lax` 只作为第二道防线。校验不通过返回 `403 CSRF_ORIGIN_MISMATCH`。
- **JSON 体积上限**：单请求 body 默认 1 MB；备份导入单独放宽到 20 MB，超出返回 `413 PAYLOAD_TOO_LARGE`。
- **不可信文件名**：导入前快照的下载接口只接受 `^pre-import-\d+-\d{4}-\d{2}-\d{2}T[\d-]+Z?\.json$` 形式的名字，且必须校验文件位于 `BACKUP_DIR` 内、属于当前用户；禁止路径分隔符与 `..`。

### 4.2 认证

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| POST | `/api/auth/register` | `email`, `password`, `displayName?`, `inviteCode?` | `201 { user }` + Set-Cookie |
| POST | `/api/auth/login` | `email`, `password` | `200 { user }` + Set-Cookie |
| POST | `/api/auth/logout` | — | `204` |
| GET | `/api/auth/me` | — | `200 { user }` |
| PATCH | `/api/auth/me` | `displayName?`, `timezone?`, `defaultReminderMinutes?` | `200 { user }` |
| POST | `/api/auth/password` | `currentPassword`, `newPassword` | `204` |

校验规则：

- 邮箱：长度 ≤ 255，格式校验，统一小写。
- 密码：8–72 字符；Argon2id 哈希。
- 注册模式由 `REGISTRATION_MODE` 控制：
  - `open`：本地开发默认，任何人可注册；
  - `invite`：云上默认，必须提供 `REGISTRATION_INVITE_CODE`；
  - `closed`：只允许 seed 创建的账号登录。
- 不做邮箱验证；忘记密码本期由管理员在服务器上用 CLI 重置（见 12 节）。

`user` 返回结构：

```json
{
  "id": 1,
  "email": "teacher@example.com",
  "displayName": "王老师",
  "role": "admin",
  "timezone": "Asia/Shanghai",
  "defaultReminderMinutes": 15
}
```

### 4.3 学生

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/students` | `q?`, `stage?` | `{ students: [...] }` |
| POST | `/api/students` | `name`, `stage`, `note?`, `pricePerLesson`, `paymentMethod` | `201 { student }` |
| GET | `/api/students/:id` | — | `{ student, finance }` |
| PATCH | `/api/students/:id` | 同创建字段，部分更新 | `{ student }` |
| DELETE | `/api/students/:id` | — | `{ deletedLessons: number }` |
| GET | `/api/students/:id/lessons` | `from?`, `to?`, `limit?` | `{ lessons: [...] }` |
| GET | `/api/students/:id/payments` | `from?`, `to?`, `limit?` | `{ payments: [...] }` |

学生列表返回附带聚合，避免前端 N+1：

```json
{
  "students": [
    {
      "id": "uuid",
      "name": "张三",
      "stage": "junior2",
      "note": "",
      "pricePerLesson": 200,
      "paymentMethod": "微信",
      "remainingLessons": 6,
      "completedCount": 12,
      "totalReceived": 2400,
      "outstanding": 0
    }
  ]
}
```

删除学生：

- 事务内删除学生（级联收款、参与关系），再删除无学生的课程。
- 返回被清理的课程数，前端提示“已同时移除 X 节仅属于该学生的课程”。

### 4.4 课程

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/lessons` | `from`, `to`, `studentId?`, `stage?`, `subject?`, `kind?`, `format?`, `classKind?` | `{ lessons: [...] }` |
| GET | `/api/lessons/:id` | — | `{ lesson }` |
| POST | `/api/lessons` | 见下方 | `201 { seriesId?, createdCount, lessonIds }` |
| PATCH | `/api/lessons/:id` | `scope=single\|future` + 部分字段 | `{ updatedCount, deletedCount, createdCount }` |
| DELETE | `/api/lessons/:id` | `scope=single\|future` | `{ deletedCount }` |
| POST | `/api/lessons/:id/completion` | `completed: boolean` | `{ lesson, studentCredits: [...] }` |

**创建请求：**

```json
{
  "students": ["uuid-a", "uuid-b"],
  "kind": "regular",
  "subject": "vocabulary",
  "stage": "junior1",
  "format": "offline",
  "classKind": "group",
  "startAt": "2026-12-08T18:00:00+08:00",
  "endAt": "2026-12-08T18:45:00+08:00",
  "reminderEnabled": true,
  "reminderMinutes": 15,
  "isCompleted": false,
  "repeat": { "weekly": true, "until": "2027-01-31" }
}
```

规则：

- `students` 至少 1 个，且都属于当前用户；`oneOnOne` 必须恰好 1 个。
- `endAt > startAt`，且两者同一本地日期（MVP 不支持跨天课程）。
- `reminderMinutes` 允许 0–120，默认取用户设置；0 表示到点提醒。
- `repeat.until >= 本地开始日期`，展开后最多 120 节。
- 班级课（`group`）允许 1 个学生，但 UI 提示“班课建议至少 2 人”。
- 单节创建时若 `isCompleted=true` 且 `kind='regular'`，逐学生执行扣课时；复习/试听不扣。
- `repeat.weekly=true` 时忽略 `isCompleted`，全部按待上创建；要标记已上请在生成后的单节上操作。

**PATCH `scope`：**

- 课程无 `series_id`：忽略 `scope`，按单节更新。
- 课程有 `series_id` 且未传 `scope`：422 `SCOPE_REQUIRED`，避免误改整段。
- `scope=future` 时可带 `repeat: { until }`；请求里的 `startAt/endAt` 只取**时分**，日期部分被忽略，不能修改发生日期；需要换周几时请删除后续并新建。

**完成/撤销响应：**

```json
{
  "lesson": { "...": "..." },
  "studentCredits": [
    { "studentId": "uuid-a", "paymentId": "uuid-pay", "deducted": true, "remainingLessons": 5 },
    { "studentId": "uuid-b", "paymentId": null, "deducted": false, "remainingLessons": 0 }
  ]
}
```

前端用 `studentCredits` 显示“张三剩余 5 节；李四无套餐，已记欠费”。

### 4.5 收款

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/payments` | `from?`, `to?`, `studentId?`, `stage?`, `limit?` | `{ payments, total }` |
| POST | `/api/payments` | `studentId`, `kind`, `amount`, `lessonCount?`, `paidAt`, `paymentMethod?`, `note?` | `201 { payment, finance }` |
| PATCH | `/api/payments/:id` | `note?`, `paymentMethod?` | `{ payment }` |
| DELETE | `/api/payments/:id` | — | `204` 或 `409 PAYMENT_IN_USE` |

规则：

- `kind=package`：`amount > 0`，`lessonCount > 0`，`remainingLessons = lessonCount`。
- `kind=single`：`amount > 0`，`lessonCount = remainingLessons = 0`。
- `paidAt` 接受 ISO datetime；UI 只选日期，时间固定为本地 00:00。
- 删除已被扣课的套餐返回 409，提示先撤销相关课程的“已上”。

### 4.6 统计

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/stats` | `from`, `to`, `studentId?`, `stage?`, `subject?`, `kind?`, `format?`, `classKind?` | 见下 |

语义：

- **课程节数**：`lessons.is_completed = 1` 且 `start_at` 落在范围内的课程行数（应用全部筛选）。
- **学生课时**：上述课程对应的 `lesson_students` 行数（应用学生筛选）。
- **收款合计**：`payments.paid_at` 在范围内，按 `studentId` 和 `stage` 过滤；`subject/kind/format/classKind` 不参与收款过滤（收款记录没有这些属性）。这一点与 iOS 一致，需在产品上明确说明。
- **阶段口径**：收款按学生**当前**阶段过滤；学生改阶段后，历史统计会随之变化（与 iOS 一致）。若需要按“收款当时的阶段”统计，需在收款记录上冗余阶段快照。

响应：

```json
{
  "range": { "from": "2026-12-01", "to": "2026-12-08" },
  "filters": { "stage": null, "subject": "vocabulary", "kind": null,
               "format": null, "classKind": null, "studentId": null },
  "lessons": {
    "total": 9,
    "byKind": { "regular": 6, "review": 2, "trial": 1 }
  },
  "studentLessons": 14,
  "payments": { "total": 3600, "count": 3 },
  "byStudent": [
    { "studentId": "uuid-a", "name": "张三",
      "regular": 4, "review": 1, "trial": 0, "total": 5,
      "received": 1200 }
  ]
}
```

服务端用 2–3 条聚合 SQL 完成，避免把全部课程拉到 Node 里再算。

### 4.7 提醒与日历

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/push/public-key` | — | `{ publicKey }` |
| POST | `/api/push/subscriptions` | `endpoint`, `expirationTime?`, `keys.p256dh`, `keys.auth` | `201` |
| DELETE | `/api/push/subscriptions` | `endpoint` | `204` |
| POST | `/api/push/test` | — | `{ sent, failed }` |
| GET | `/api/calendar/token` | — | `{ token, path, webcalUrl }`（无则创建） |
| POST | `/api/calendar/token/rotate` | — | 新的 `{ token, path, webcalUrl }` |
| GET | `/api/calendar/:token.ics` | `includeCompleted?`, `pastDays?`, `futureDays?` | `text/calendar` |

说明：

- `GET /api/calendar/token` 需要登录；`GET /api/calendar/:token.ics` 不需要登录，token 即凭证。
- `.ics` 默认返回“过去 7 天 + 未来 90 天、未完成”的课程；`includeCompleted=1` 可包含已上课程。
- `.ics` 支持 `ETag` / `If-None-Match`，减少日历客户端轮询开销。
- 轮换 token 后旧 URL 立即 404，用户需重新订阅。

### 4.8 备份

| 方法 | 路径 | 关键参数 | 返回 |
|---|---|---|---|
| GET | `/api/backup/export` | — | `application/json` 附件，iOS 兼容结构 |
| POST | `/api/backup/import` | JSON body，`mode=replace` | `{ students, lessons, payments }` 恢复数量 |
| GET | `/api/backup/pre-import/:name` | — | 下载导入前的自动快照（仅本人） |

- 导入是**覆盖当前账号**的数据，不影响其他账号。
- 结构双向兼容：iOS 导出的 JSON 可导入 Web；Web 导出的 JSON 也可导入 iOS。
- **DTO 字段名与 iOS `BackupManager.swift` 完全一致（camelCase）**：
  - `version`、`exportedAt`
  - `students[{id,name,stage,note,pricePerLesson,paymentMethod,createdAt}]`
  - `lessons[{id,kind,subject,stage,format,classKind,startDate,endDate,isCompleted,reminderEnabled,reminderMinutes,seriesID,createdAt,participants[{studentID,order,consumedPaymentID}]}]`
  - `payments[{id,studentID,kind,amount,lessonCount,remainingLessons,date,note}]`
  - 不要改成 snake_case，也不要把 `participants` 简化为 `studentIDs`，否则 iOS 无法解码回导。
- **日期格式**：`exportedAt`、`startDate`、`endDate`、`date`、`createdAt` 一律输出 ISO 8601 UTC，**不带毫秒**（`2026-12-07T02:30:00Z`），与 iOS `ISO8601DateFormatter` 默认输出一致；导入时同时接受带毫秒/带偏移的等价格式。
- **导入校验**：版本、字段类型、UUID 引用完整性（`participants[].studentID`、`payments[].studentID` 必须存在于 `students`）、金额/课时非负、`remainingLessons <= lessonCount`、枚举值合法、同一系列内同一本地日期不重复；全部通过后才在一个事务里删旧写新。
- **导入执行顺序**（同一事务）：
  1. 写 pre-import 快照文件；
  2. `DELETE FROM lesson_students WHERE lesson_id IN (当前用户的课程)`；
  3. `DELETE FROM reminder_jobs WHERE lesson_id IN (当前用户的课程)`；
  4. `DELETE FROM lessons WHERE user_id = ?`；
  5. `DELETE FROM lesson_series WHERE user_id = ?`；
  6. `DELETE FROM payments WHERE user_id = ?`；
  7. `DELETE FROM students WHERE user_id = ?`；
  8. 按 JSON 顺序插入 `students` → `payments`；
  9. 遍历 `lessons`：**按 iOS 的 `seriesID` 分组重建 `lesson_series`**（`repeat_start` 取组内最早本地日期，`repeat_until` 取最晚本地日期；`seriesID` 为空的课程不建系列）；插入 `lessons` 与 `lesson_students`；
  10. **重建 `reminder_jobs`**：对每节 `isCompleted = false` 且 `reminderEnabled = true` 的课程，按 `startDate - reminderMinutes` 生成 `pending` 任务（已过期的不生成）；
  11. 校验插入数量与 JSON 声明一致，否则回滚。
- 导入接口 body 上限 20 MB；超过返回 413。导入前必须校验文件名/内容大小，避免内存打满。
- 导入前服务端自动写一份 `pre-import-<userId>-<timestamp>.json` 到数据目录，保留 7 天；前端同时引导用户下载当前备份。
- 快照下载接口只允许当前用户自己的、符合命名规则的文件，且做路径规范化校验（见 4.1）。
- SQL dump 不通过 API 暴露，作为运维命令执行（见 7.4）。

### 4.9 错误码

| HTTP | code | 场景 |
|---|---|---|
| 400 | `BAD_REQUEST` | 参数缺失/JSON 解析失败 |
| 401 | `UNAUTHORIZED` | 未登录或 Session 过期 |
| 403 | `FORBIDDEN` | 资源不属于当前用户 |
| 404 | `NOT_FOUND` | 学生/课程/收款不存在 |
| 409 | `PAYMENT_IN_USE` | 删除已扣课的套餐 |
| 409 | `EMAIL_TAKEN` | 注册邮箱已存在 |
| 409 | `SCOPE_REQUIRED` | 修改系列课程未指定 scope |
| 422 | `VALIDATION_ERROR` | 字段校验失败 |
| 422 | `REPEAT_TOO_LONG` | 重复展开超过 120 节 |
| 422 | `IMPORT_VALIDATION_FAILED` | 备份内容不合法 |
| 429 | `RATE_LIMITED` | 登录/注册过于频繁 |
| 500 | `INTERNAL_ERROR` | 未预期错误 |

---

## 5. 页面与交互结构

### 5.1 信息架构与路由

```text
/login                 登录
/register              注册
/schedule              周课表（默认首页）
/schedule/lessons/new  新增课程（弹层/全屏 Sheet）
/schedule/lessons/:id  编辑课程（弹层/全屏 Sheet）
/students              学生列表
/students/:id          学生详情
/stats                 统计 / 收款 / 备份入口
/settings              账号、提醒、日历订阅
```

- 周次用查询参数保存：`/schedule?week=2026-12-07&stage=junior1&kind=regular`。
- 课程编辑用 URL 驱动的弹层：桌面从右侧滑出 480px 抽屉，手机为全屏 Sheet；浏览器后退可关闭。
- 未登录访问任意业务路由 → 重定向 `/login?next=...`；登录后回到原页面。

底部导航（手机）/顶部导航（桌面）：

```text
课表 | 学生 | 统计 | 设置
```

### 5.2 登录 / 注册

- 单列卡片，居中，最大宽度 380px。
- 登录：邮箱、密码、登录按钮；错误提示在字段下方。
- 注册：邮箱、密码、确认密码、昵称（可选）、邀请码（`invite` 模式显示）。
- 登录成功后写入 HttpOnly Cookie，前端只拿 `user` 信息。
- 不做“记住我”勾选：Session 默认 30 天。

### 5.3 周课表页

**页面结构（从上到下）：**

```text
┌──────────────────────────────────────────────┐
│ 待上课 / 已上课        共 4 节                │
│ 正课 3 节   复习课 1 节   试听课 0 节         │
├──────────────────────────────────────────────┤
│ ‹   2026年12月7日 — 12月13日   本周   ›  [+新增] │
├──────────────────────────────────────────────┤
│ 周一 12-07 │ 周二 12-08 │ 周三 12-09 │ …      │
│ ┌────────┐ │ ┌────────┐ │            │        │
│ │张三、李四+2│ │ 无课    │ │            │        │
│ │正课·单词·初二│ │        │ │            │        │
│ │18:00-18:45│ │        │ │            │        │
│ │📍线下 👥班课│ │        │ │            │        │
│ │  [已上]  │ │        │ │            │        │
│ └────────┘ │ └────────┘ │            │        │
│    [+]     │    [+]     │    [+]     │        │
└──────────────────────────────────────────────┘
```

**顶部统计卡：**

- 分段控件：待上课 / 已上课。
- 三格：正课、复习课、试听，数字 + “节”。
- 右侧显示合计。
- 统计范围是“当前周 + 当前筛选”，由前端基于已加载的周课程计算，不再发请求。
- 筛选生效时，统计跟随筛选结果（与 iOS 一致）。

**周切换栏：**

- 左箭头上一周、右箭头下一周。
- 中间显示日期区间：同年 `2026年12月7日 — 12月13日`，跨年显示完整年份。
- 非本周时显示“回到本周”快捷按钮；本周显示“本周”。
- 新增按钮：默认在“今天（若在本周）或本周周一”新建课程。

**筛选：**

- 入口放在周切换栏右侧（漏斗图标），打开底部/侧边筛选面板。
- 维度：阶段、科目、课次类型、线上/线下、班型、指定学生（六项，包含学生）。
- 激活数量显示在图标角标；已筛选时在统计卡下方显示一行 chips + “清除”。
- 筛选条件写入 URL，刷新不丢。

**七列布局：**

- 桌面宽屏：7 列等分，最小列宽 140px。
- 手机：横向滚动容器，列宽 `max(104px, calc((100vw - 24px) / 7))`；375px 屏幕下约显示 3.3 列。
- 使用 `scroll-snap-type: x proximity`，滑动时按列吸附。
- 首次进入自动把“今天”滚动到可视区域中部。
- 每列头部：周几 + 月-日；今天整列头部用主题色浅底高亮。
- 无课时显示“无课”，底部有虚线“+”按钮。
- 列内课程按开始时间升序。

**课程卡片：**

- 左侧 3px 色条：正课绿、复习金黄、试听蓝；已上整体置灰。
- 第一行：学生摘要（最多两个名字 + `+N`），已上显示为次要色。
- 第二行：`正课 · 单词 · 初二`（课次类型 · 科目 · 阶段）。
- 第三行：`18:00-18:45`，后面跟线上/线下与一对一班课图标。
- 右下角/右上角小徽标：`已上` / `待上`。
- 提醒开启且未完成时显示小铃铛。
- 卡片点击：打开编辑。
- 卡片右上角“✓”圆形按钮：快速切换已上/未上，乐观更新 + Toast 显示扣课结果。
- 卡片右上角“⋯”菜单：编辑、删除。
- 手机上不依赖 hover；所有操作按钮常驻但低透明度。

**空状态：**

- 整周无课：显示插画/文案“本周还没有课”，按钮“新增课程”。
- 学生为空时新增课程：提示先添加学生，并跳转学生页。

### 5.4 课程编辑器

手机全屏 Sheet，桌面右侧抽屉，宽 480px。分区如下：

1. **学生**
   - 点击打开学生选择器：搜索框 + 列表 + 勾选。
   - 一对一：单选，选中后自动关闭。
   - 班课：多选，显示“已选 3 人”，底部“完成”。
   - 每个学生行显示：姓名、阶段、剩余课时。
   - 切换班型为一对一且已选多人：弹确认“将保留第一位学生”。
   - 班课提示：“正课标记已上时，每位学生各扣 1 节课时；复习/试听不扣。”

2. **课程属性**
   - 课次类型：分段控件（正课/复习课/试听课）。
   - 科目：下拉（单词/语法/阅读/听口/写作）。
   - 阶段：下拉（初一…高三/雅思）；默认取第一个学生的阶段，用户手动改过后不再自动跟随。
   - 上课形式：分段控件（线下/线上）。
   - 班型：分段控件（一对一/班课）。

3. **时间**
   - 日期（本地日期）。
   - 开始时间、结束时间（`HH:mm`）。
   - 已上完开关；打开时提示：只有正课扣课时，复习/试听免费。

4. **提醒**
   - 开关“课前提醒”。
   - 提前时间：5/10/15/20/30/60 分钟，默认 15。
   - 显示六种选项，不做自由输入。

5. **重复**
   - 新建时：开关“每周重复”；打开后显示“重复结束日期”，默认 12 周后。
   - 编辑系列时：显示“重复结束日期”，并提示：
     - 缩短会删除之后的课程；
     - 延长会从旧结束日期之后补齐；
     - 修改日期只对“仅此次”生效。
   - 关闭重复（针对新建）：只创建单节课。

6. **底部操作**
   - 取消、保存。
   - 编辑已有系列课程时，保存先弹“仅此次 / 此后全部”。
   - 编辑已有课程时显示“删除课程”；系列课程删除也弹范围选择。

**校验提示：**

- 未选学生、结束时间不晚于开始时间、跨天、重复超过 120 节、一对一多选。
- 表单错误就地显示，不弹系统 alert。

**保存后的反馈：**

- 单节：关闭编辑器，刷新周数据，Toast“已保存”。
- 重复：Toast“已创建 8 节课”。
- 完成切换：Toast“张三剩余 5 节；李四无套餐，已记欠费”。

### 5.5 学生列表与详情

**学生列表：**

- 搜索框（按姓名）。
- 行内容：首字母圆形头像、姓名、阶段胶囊、`剩余 X 课时 · 已上 Y 节`；右侧欠费金额（>0 时红色）。
- 右上角“+ 添加学生”。
- 空状态引导先添加学生。
- 支持左滑/菜单删除，二次确认。

**学生详情：**

```text
张三  [初二]
┌──────────────┬──────────────┐
│ 剩余课时 6 节  │ 累计已上 12 节 │
├──────────────┼──────────────┤
│ 累计收款 ¥2400 │ 欠费 ¥0       │
└──────────────┴──────────────┘
[记一笔收款] [编辑档案]
基本信息：阶段、课时单价、默认收款方式、备注
收款记录：类型、金额、套餐课时/剩余、日期、备注；可删除
上课记录：日期时间、类型·科目·阶段·班型、已上/待上
```

- 收款记录与上课记录按时间倒序，默认各显示最近 20 条，可“加载更多”。
- 删除学生：二次确认，文案明确“会删除其收款记录，并从所有课程中移除；仅属于该学生的课程会被删除”。

### 5.6 统计页

从上到下：

1. **时间范围**
   - 快捷 chips：本周、本月、近 30 天、全部、自定义。
   - 自定义显示两个日期选择器，自动纠正开始 > 结束。
2. **筛选**
   - “组合筛选”入口，面板包含：阶段、科目、课次类型、线上/线下、班型、学生。
   - 显示已选 chips、清除按钮；条件写入 URL。
3. **汇总卡**
   - 正课/复习/试听三个数字（仅已上）。
   - 课程节数、学生课时、收款合计。
   - 明确标注“仅统计已上完的课程”。
4. **按学生统计**
   - 每行：姓名、正/复/试三个小计数、合计。
   - 按合计降序。
5. **收款记录**
   - 合计金额 + 笔数。
   - 列表：学生姓名、类型、套餐信息、备注、金额、日期。
   - “记一笔”按钮打开收款编辑器。
   - 删除收款（受 4.5 限制）。
6. **数据备份**
   - 导出 JSON、导入 JSON。
   - 文案提示“导入会覆盖当前账号全部数据”。

### 5.7 设置页

- 账号：邮箱、昵称、角色（只读）、修改密码。
- 提醒：
  - 默认提前分钟数。
  - “开启推送提醒”按钮 / “已开启”状态 / “发送测试通知”。
  - iOS 未安装到主屏幕时，显示安装指引（Safari 分享 → 添加到主屏幕）。
  - 浏览器不支持时显示原因。
- 日历订阅：
  - 显示订阅 URL、复制按钮、`webcal://` 按钮（iOS 一键订阅）。
  - “重新生成链接”按钮，提示旧链接立即失效。
- 数据：导出备份、导入备份（与统计页共用组件）。
- 退出登录。

### 5.8 移动端布局策略（重点）

- **绝不把 7 列硬塞进 375px**。使用横向滚动 + 最小列宽，保证文字可读；这是与 iOS 版一致的交互。
- 列头可吸顶（页面纵向滚动时保持可见），横向滚动时随之移动。
- 统计卡、周切换栏在手机上保持单行/两行紧凑排列，避免占掉太多首屏。
- 课程卡片固定三行，超出省略；阶段用文字，线上/班型用图标 + `aria-label`，桌面 hover 显示 tooltip。
- 触控目标不小于 40×40px；快速完成按钮和菜单按钮之间留足间距，避免误触。
- 桌面端最大内容宽度 1200px，居中；七列全部展开。
- 横屏 iPhone 仍可滚动，不强制锁定方向。
- 字体使用系统栈：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`。

### 5.9 设计变量

沿用 iOS `Theme.swift` 的颜色，前端用 CSS 变量：

| 变量 | 值 | 用途 |
|---|---|---|
| `--accent` | `#269E8A` | 主题色、按钮、今天高亮 |
| `--regular` | `#339E6B` | 正课 |
| `--regular-tint` | `#E6F5EC` | 正课卡片底 |
| `--review` | `#D9A126` | 复习课 |
| `--review-tint` | `#FFF5D9` | 复习课卡片底 |
| `--trial` | `#388FE0` | 试听课 |
| `--trial-tint` | `#E6F2FF` | 试听课卡片底 |
| `--done-bg` | `#E9EAEC` | 已上卡片底 |
| `--done-text` | `#8E8E93` | 已上文字 |
| `--page` | `#F2F4F7` | 页面背景 |
| `--card` | `#FFFFFF` | 卡片背景 |

### 5.10 前端代码组织建议

```text
apps/web/src/
  app/           路由、Provider、布局
  api/           fetch 封装、错误映射
  features/
    auth/        登录注册、Session
    schedule/    周网格、统计卡、筛选、课程编辑器
    students/    列表、详情、收款编辑器
    stats/       范围、筛选、汇总、备份
    settings/    账号、推送、日历订阅
  components/    通用 UI（Sheet、Select、Toast、ConfirmDialog）
  lib/           datetime、money、enums、studentSummary
  sw.ts          Service Worker
```

服务端共享包：

```text
packages/shared/src/
  enums.ts       与 iOS 原始值一致的枚举 + 中文文案
  schemas.ts     Zod 请求/响应 schema
  datetime.ts    周起始、日期区间、时区转换
  money.ts       金额格式化
  backup.ts      iOS 兼容备份类型
```

---

## 6. 提醒与定时任务方案

### 6.1 两条路径

| 路径 | 适用场景 | 优点 | 限制 |
|---|---|---|---|
| Web Push | 已安装 PWA 的 iPhone / 桌面浏览器 | 接近原生通知，点击可跳转 | iOS 16.4+，必须添加到主屏幕；权限需用户手势；不保证送达 |
| `.ics` 日历订阅 | 所有设备，尤其是未安装 PWA 或推送被限制 | 稳定、系统日历原生提醒 | 客户端刷新有延迟，删除/改时间不会立即同步 |

产品上把 Web Push 作为主路径，`.ics` 作为兜底；两者都可单独使用。

### 6.2 VAPID 与密钥

- 使用 `web-push generate-vapid-keys` 生成一对 VAPID 密钥。
- 私钥只放服务端环境变量 `VAPID_PRIVATE_KEY`，公钥放 `VAPID_PUBLIC_KEY`，两者必须长期稳定。
- `VAPID_SUBJECT` 用 `mailto:你的邮箱`。
- **不要随意轮换 VAPID 密钥**，否则所有已订阅设备都会失效，需要用户重新授权。
- 域名变化同样会导致用户重新订阅（Service Worker 作用域变了）；上线前确定最终域名。

### 6.3 订阅流程与存储

前端：

1. 用户点击“开启推送提醒”（必须是用户手势）。
2. 检查 `serviceWorker`、`PushManager`、`Notification` 是否可用。
3. 非 standalone 模式且是 iOS：提示先“添加到主屏幕”。
4. `Notification.requestPermission()`。
5. `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`。
6. `POST /api/push/subscriptions`，发送 `endpoint`、`keys.p256dh`、`keys.auth`。
7. 每次应用启动/回到前台时，检查现有订阅并重新上报（iOS 的 `pushsubscriptionchange` 不可靠）。

服务端：

- 按 `endpoint` 哈希 upsert，同一设备只保留一条。
- 发送时遍历该用户所有订阅；单个订阅失败不影响其他订阅。
- 404/410：立即删除。
- 429/5xx：计入 `failure_count`，保留重试；连续失败超过 5 次删除。
- 推送 payload：

```json
{
  "title": "上课提醒 · 正课",
  "body": "张三  18:00-18:45 · 单词 · 线下",
  "url": "/schedule?date=2026-12-08",
  "tag": "lesson-<lessonId>"
}
```

- `tag` 用课程 ID，避免同一节课重复弹出。
- TTL 1 小时；紧急度 `high`。

### 6.4 定时任务

**独立 worker 进程**（与 API 同一个镜像，不同入口）：

- 每 30 秒或每分钟执行一次。
- 原子领取到期任务：

```sql
START TRANSACTION;

SELECT id
  FROM reminder_jobs
 WHERE status = 'pending'
   AND fire_at <= UTC_TIMESTAMP(3)
 ORDER BY fire_at
 LIMIT 50
 FOR UPDATE SKIP LOCKED;

UPDATE reminder_jobs
   SET status = 'sending', attempts = attempts + 1
 WHERE id IN (...);

COMMIT;
```

- 领取后逐条加载课程与用户订阅，再次校验：
  - 课程仍存在、未完成、未删除；
  - `reminder_enabled = 1`；
  - `fire_at` 未过期太久（例如超过 2 小时则跳过，避免服务器停机后补发骚扰）。
- 发送成功：`status='sent', sent_at=NOW()`。
- 无订阅：`status='sent'`（表示无需发送），避免无限重试。
- 临时失败：`status='pending'`，`fire_at = NOW() + 2 分钟`，最多 3 次；超过则 `failed`。
- 每天清理 7 天前的 `sent/skipped/failed` 记录。
- 进程崩溃恢复：启动时及每 10 分钟把 `status='sending'` 且 `updated_at < NOW() - 5 分钟` 的任务改回 `pending`，避免任务永久卡死。

**任务生成/更新规则：**

- 课程创建：若 `reminder_enabled && !is_completed && start_at > now`，upsert 一条 `fire_at = start_at - reminder_minutes`。若 `fire_at <= now`，不创建。
- 课程编辑：重新计算 `fire_at`；若时间/开关变化，状态重置为 `pending`。
- 课程完成：`status='skipped'`。
- 课程删除：级联删除任务。
- 服务启动时做一次对账：为未来 90 天内、未完成、开启提醒但缺少任务的课程补建任务。

### 6.5 时区处理

- `fire_at` 存 UTC；`start_at` 存 UTC。
- 计算 `fire_at` 时直接用 UTC 减法（提前 N 分钟与时区无关）。
- 周视图、统计范围、重复展开用 `users.timezone`（MVP 固定 `Asia/Shanghai`）。
- ICS 中 `DTSTART/DTEND` 用 UTC（带 `Z`），并在日历级别声明 `X-WR-TIMEZONE:Asia/Shanghai`；这样客户端会按本地时区显示。
- 中国无夏令时，但仍用 Luxon 处理，避免未来支持其他时区时返工。

### 6.6 ICS 生成

**订阅 URL：**

```text
https://your-domain/api/calendar/<token>.ics
webcal://your-domain/api/calendar/<token>.ics
```

**内容示例：**

```text
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Timetable//Web MVP//CN
CALSCALE:GREGORIAN
METHOD:PUBLISH
X-WR-CALNAME:排课表
X-WR-TIMEZONE:Asia/Shanghai
REFRESH-INTERVAL;VALUE=DURATION:PT1H
X-PUBLISHED-TTL:PT1H

BEGIN:VEVENT
UID:<lesson-id>@timetable
DTSTAMP:20261207T040000Z
DTSTART:20261208T100000Z
DTEND:20261208T104500Z
SUMMARY:张三、李四 +2 · 正课 · 单词
DESCRIPTION:阶段：初二\n形式：线下\n班型：班课\n学生：张三、李四、王五
LOCATION:线下
STATUS:CONFIRMED
BEGIN:VALARM
TRIGGER:-PT15M
ACTION:DISPLAY
DESCRIPTION:上课提醒
END:VALARM
END:VEVENT
END:VCALENDAR
```

**实现细节：**

- 用 `ical-generator` 处理转义、换行折叠（75 octets）和 CRLF。
- `UID` 用课程 UUID，稳定不变；课程改时间时同一个 UID 更新，客户端会移动事件。
- 只包含未完成课程；`VALARM` 仅在 `reminder_enabled` 时添加，提前分钟数取 `reminder_minutes`。
- 默认窗口：过去 7 天 + 未来 90 天，避免日历无限膨胀。
- 响应头：
  - `Content-Type: text/calendar; charset=utf-8`
  - `Content-Disposition: inline; filename="timetable.ics"`
  - `ETag` 基于 `MAX(updated_at)` + 课程数量；支持 304。
- token 错误/轮换后返回 404，不泄露任何信息。
- 日历客户端刷新频率由客户端决定（iOS 通常每小时或更久），因此 `.ics` 不适合“精确到分钟”的提醒，只作为兜底。

---

## 7. 部署方案

### 7.1 本地 Docker Compose 起步

**目录结构（已确认 iOS 与 Web 并列）：**

```text
timetable/
  ios/                    现有 SwiftUI + SwiftData 原生应用（原样迁入，不改代码）
    Timetable/
    Timetable.xcodeproj/
  web/                    新增网页版（pnpm workspace）
    apps/
      api/                Fastify API + Prisma + worker
      web/                React SPA + PWA
    packages/
      shared/             共享枚举、Zod、日期、备份类型
    deploy/
      docker-compose.yml
      Caddyfile
      mysql/              初始化 SQL（可选）
    package.json
    pnpm-workspace.yaml
  docs/
    web-mvp-plan.md
  README.md               说明 ios/ 与 web/ 两个子项目
```

**iOS 迁移步骤：**

```bash
mkdir -p ios
git mv Timetable Timetable.xcodeproj ios/    # 非 git 仓库时用 mv
xcodebuild -list -project ios/Timetable.xcodeproj
```

`project.pbxproj` 中使用的是相对路径 `path = Timetable;`，因此 `Timetable/` 与 `Timetable.xcodeproj/` 一起移动后仍能正常打开；迁移后必须用 `xcodebuild -list` 验证。

**Compose 服务：**

| 服务 | 镜像/构建 | 端口 | 说明 |
|---|---|---|---|
| `db` | `mysql:8.0` | 仅内网 3306 | 数据卷；健康检查；启动参数 `--default-time-zone=+00:00` |
| `api` | `apps/api`（同一镜像内构建 `apps/web/dist`） | 内网 3000 | 启动时执行 `prisma migrate deploy`，并通过 `@fastify/static` 托管 Web 静态资源，SPA 回退到 `index.html` |
| `worker` | 同 `api` 镜像 | 无 | 入口 `pnpm worker`，只跑提醒与清理任务 |
| `caddy` | `caddy:2` | 443/80 | 自动 HTTPS，反代 `api:3000` |

**本地开发模式：**

- 首选：API/Web 用 `pnpm dev` 在宿主机跑，热更新快；MySQL 二选一：
  - **本机 Homebrew MySQL 8.0**（当前开发机没有 Docker，默认走这条）：
    ```bash
    brew services start mysql@8.0
    mysql -uroot -e "CREATE DATABASE timetable CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
    mysql -uroot -e "CREATE USER 'timetable'@'127.0.0.1' IDENTIFIED BY 'TimetableDev_2026!'; GRANT ALL ON timetable.* TO 'timetable'@'127.0.0.1'; FLUSH PRIVILEGES;"
    ```
  - **Docker Compose**：`docker compose up -d db`（需已安装 Docker Desktop）。
- 需要手机访问时再起 Caddy 或使用 Tailscale。

**启动步骤（示意）：**

```bash
cd web
pnpm install
cp apps/api/.env.example apps/api/.env
# 二选一：本机 MySQL 已启动，或 docker compose up -d db
pnpm db:migrate                 # prisma migrate dev
pnpm seed                       # 创建首个管理员账号
pnpm dev                        # API :3000, Web :5173
```

### 7.2 本地 HTTPS 与手机测试（Web Push 的前置条件）

Web Push 要求安全上下文：

- `http://localhost` 在桌面浏览器算安全上下文，可以直接测试推送。
- iPhone 通过 `http://192.168.x.x:5173` 访问**不是**安全上下文，无法订阅推送，Service Worker 也不可用。
- iOS 对自签名证书较严格，即使安装并信任根证书，Service Worker/Push 也可能异常。

**推荐顺序：**

1. **桌面 Chrome/Safari**：直接 `http://localhost:5173` 开发推送。
2. **iPhone 本地测试**：
   - 首选 **Tailscale Serve**：给 Mac 一个 `https://mac-name.tailxxxx.ts.net` 的合法证书地址，iPhone 安装 Tailscale 后访问；PWA 与推送都能工作。
   - 备选 **Caddy `tls internal`**：在 iPhone 上安装 Caddy 根证书并在“关于本机 → 证书信任设置”中启用完全信任；访问 `https://mac-name.local:8443`。如果推送异常，改用 Tailscale。
   - 不推荐 ngrok 免费版：每次重启域名变化，推送订阅全部失效。
3. 正式验证推送前，先把站点添加到主屏幕，再从主屏幕启动。

**Caddyfile（本地示意）：**

```text
https://mac-name.local:8443 {
  tls internal
  handle /api/* {
    reverse_proxy api:3000
  }
  handle {
    reverse_proxy web:80
  }
}
```

### 7.3 云上迁移路径

**前置决策：**

- 国内云主机（阿里云/腾讯云）绑定域名必须完成 ICP 备案；备案周期通常按周计，需提前准备。
- 如果暂时不想备案：可选香港/新加坡轻量服务器，免备案，但大陆访问延迟和稳定性不如国内；也可用 Cloudflare Tunnel，但大陆访问质量不稳定。
- 无论哪种，最终域名一旦确定就不要再换，否则 PWA 推送订阅全部失效。

**推荐配置（1–3 人）：**

- 2 核 2G / 2 核 4G 云主机，Ubuntu 22.04/24.04，Docker + Compose。
- MySQL 可用容器 + 数据卷；数据重要时改用云数据库 MySQL 8.0（自动备份）。
- 对象存储（OSS/COS）存每日备份。
- Caddy 自动申请 Let's Encrypt 证书；安全组只开放 22（限制来源 IP）、80、443。
- 不把 3306 暴露公网。

**迁移步骤：**

1. 本地导出：`mysqldump --single-transaction`。
2. 云主机安装 Docker、拉代码、配置 `.env`（数据库密码、Session 密钥、VAPID 密钥、`APP_ORIGIN=https://最终域名`）。
3. 启动 MySQL，导入 dump；或运行 `prisma migrate deploy` 后导入业务数据。
4. 启动 API/Worker/Web/Caddy；确认 `/api/health`。
5. DNS A 记录指向云主机；Caddy 自动签证书。
6. 用 iPhone 访问域名，添加到主屏幕，重新授权推送，重新订阅日历。
7. 观察 1 周后关闭本地服务；保留本地备份。

**注意：**

- VAPID 公钥/私钥必须原样迁移；不要在新环境重新生成。
- `APP_ORIGIN`、Cookie `Secure`、Caddy 反代头要配置正确，否则登录 Cookie 不生效。
- 迁移后提醒任务的时间仍是 UTC，无需转换。

### 7.4 备份与恢复

**应用内（按账号）：**

- 导出 JSON：与 iOS 结构一致，包含学生、课程、参与关系、收款、剩余课时。
- 导入 JSON：覆盖当前账号；导入前自动快照。
- 适合换机、误删恢复、iOS ↔ Web 迁移。

**运维级（全库）：**

```bash
# 每日备份
docker compose exec -T db \
  mysqldump --single-transaction --routines --triggers \
  -u root -p"$DB_ROOT_PASSWORD" timetable \
  | gzip > /backup/timetable-$(date +%F).sql.gz

# 恢复
gunzip -c /backup/timetable-2026-12-07.sql.gz | \
  docker compose exec -T db mysql -u root -p"$DB_ROOT_PASSWORD" timetable
```

- 用宿主机 cron/systemd timer 每天 03:00 执行，上传对象存储，保留 30 天。
- 每季度做一次恢复演练（导入到临时库，检查学生/课程/收款数量）。
- 如果使用云数据库，开启自动备份和 binlog；自建 MySQL 默认没有时间点恢复能力，只能恢复到最近一次 dump。

### 7.5 环境变量与密钥

| 变量 | 说明 |
|---|---|
| `DATABASE_URL` | MySQL 连接串 |
| `SESSION_SECRET` | Session/签名相关密钥（至少 32 字节随机） |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web Push 密钥，长期不变 |
| `VAPID_SUBJECT` | `mailto:` 地址 |
| `APP_ORIGIN` | 站点完整 origin，用于 Cookie、CORS、日历链接 |
| `COOKIE_SECURE` | 生产 `true`；本地 `http://localhost` 开发为 `false` |
| `REGISTRATION_MODE` | `open` / `invite` / `closed` |
| `REGISTRATION_INVITE_CODE` | invite 模式下的邀请码 |
| `BACKUP_DIR` | 导入前快照目录 |
| `TZ` | 进程时区，建议 `Asia/Shanghai`；数据库时间仍按 UTC 处理 |
| `LOG_LEVEL` | pino 日志级别 |

密钥只放在服务器 `.env` 或密钥管理服务，不提交仓库。`.env.example` 提供占位值。

---

## 8. 开发里程碑与排期

> 以下为 1 名开发者的粗略人日估算，按“最小可用、每阶段可验收”拆分；实际排期受 iOS 维护、备案、设计调整影响。建议按垂直切片推进：每完成一个 API 就接上对应 UI，避免最后集中联调。

| 里程碑 | 内容 | 粗略人日 | 验收标准 |
|---|---|---:|---|
| **M0 基础骨架** | monorepo、MySQL 8（本机 Homebrew 或 Docker）、Prisma 基线、Session 认证、登录/注册页、`/me`、路由守卫 | 2–3 | 能注册/登录/登出；未登录访问课表被拦截；数据库表创建成功 |
| **M1 学生与单节课表** | 学生 CRUD、学生列表/详情骨架、单节课程 CRUD、周查询、七列周视图、顶部统计、课程卡片、新增/编辑表单 | 4–5 | 能在手机尺寸下切换周、看到今天高亮；能新增/编辑/删除单节课；学生摘要与颜色正确 |
| **M2 重复排课 + 课时收款** | 系列创建、仅此次/此后全部编辑与删除、完成/撤销扣课时、套餐与单次收款、学生财务聚合、收款流水 | 5–6 | 重复排课生成正确节数；扣课/恢复余额准确；套餐删除保护生效；学生页四项指标正确 |
| **M3 统计** | 时间范围、五维 + 学生筛选、汇总、按学生统计、收款列表、URL 状态 | 2–3 | 五维 + 学生组合筛选结果与手工核算一致；收款合计口径正确；刷新后筛选不丢 |
| **M4 PWA 与提醒** | manifest、Service Worker、安装指引、VAPID、订阅、worker cron、推送测试、ICS 订阅与轮换 | 4–5 | iPhone 主屏幕安装后可授权推送并收到测试通知；系统日历可通过 URL 订阅并显示课程 |
| **M5 备份与上线** | iOS 兼容 JSON 导出/导入、导入前快照、事务化覆盖、Docker 生产 Compose、Caddy HTTPS、云迁移、备份任务 | 3–4 | iOS 导出的 JSON 能导入 Web 并完整恢复；Web 导出能再导入；云上 HTTPS 可访问；每日备份成功 |
| **M6 打磨与验收**（可与 M5 合并） | 空状态、错误提示、加载态、手机端细节、跨用户隔离测试、完整回归 | 2–3 | 主要流程无阻塞；两个账号数据互不可见；iPhone/桌面双端可用 |

**合计约 22–29 人日。** 如果只有晚上和周末投入，按每周 2–3 个有效人日估算，大约 2–3 个月；全职投入约 1–1.5 个月。备案时间不计入开发排期。

**关键路径与风险顺序：**

1. M2 的“扣课时事务”和“系列编辑”是正确性风险最高的部分，先写服务层测试，再做 UI。
2. M4 的 iOS 推送依赖 HTTPS 与安装体验，建议在 M3 结束前就把本地 HTTPS 通道（Tailscale/Caddy）打通。
3. M5 的 iOS JSON 兼容需要拿真实 iOS 备份做金标准测试，不要自己造样例。

---

## 9. 测试与验收

### 9.1 自动化测试

| 层级 | 工具 | 覆盖 |
|---|---|---|
| 单元测试 | Vitest | 重复展开、日期区间、金额格式、学生摘要、ICS 生成、备份字段映射 |
| 服务层测试 | Vitest + Testcontainers MySQL | 扣课/恢复、套餐扣减顺序、系列编辑、统计聚合、导入事务 |
| API 集成测试 | `fastify.inject` | 认证、权限、422/409、跨用户访问 |
| 前端组件测试 | Testing Library | 课程卡片、统计卡、筛选、表单校验 |
| E2E（可选） | Playwright | 登录 → 新建学生 → 排课 → 标记已上 → 统计 → 导出 |

**必须有的回归用例：**

1. 两个账号各自创建学生和课程，A 无法读取/修改 B 的任何资源。
2. 正课班课 3 人，标记已上：3 人各扣 1 节；撤销后各恢复 1 节；重复点两次幂等。复习/试听课标记已上：余额不变。
3. 套餐按最早收款日期扣；最早套餐用完后自动用下一个。
4. 无套餐时标记已上：课程成功，剩余课时不变，欠费增加。
5. 删除已上课程：课时恢复；删除未上课程：不影响余额。
6. 每周重复到 1 月 31 日：节数正确，跨年周次正确。
7. 「此后全部」缩短结束日期：之后课程删除且余额恢复；延长：从旧末尾补齐，不复活中间删除的课。
8. 统计按五维 + 学生筛选，已上节数与手工核算一致；收款按时间/学生/阶段过滤。
9. 导出 JSON → 清空 → 导入 → 学生/课程/收款/剩余课时完全一致。
10. iOS 真实备份导入 Web：字段、枚举、参与关系、剩余课时一致。

### 9.2 手动验收矩阵

- iPhone Safari（添加到主屏幕）：周视图横向滚动、今天高亮、编辑器、推送授权、测试通知、日历订阅。
- iPhone Safari（普通标签页）：提示需要添加到主屏幕；页面功能正常（除推送）。
- 桌面 Chrome/Safari：七列完整展示、筛选、统计、导入导出。
- 375px 窄屏、390px、430px、768px、1280px 五档宽度。
- 弱网/断网：应用壳可加载，API 失败有错误提示，不出现白屏。
- 时区：系统时区改为非中国时区，课程时间仍按用户配置时区显示（或明确提示固定时区）。

### 9.3 实施前检查清单

- [x] 确认第 12.1 节中的数据模型决策（账号隔离、扣课时、欠费、套餐删除、统计口径、目录结构）。
- [ ] 确定最终域名（影响 PWA 推送订阅与日历链接）。
- [ ] 生成并妥善保存 VAPID 密钥。
- [ ] 准备一份真实的 iOS 导出 JSON，作为导入兼容性的金标准。
- [ ] 确认本地手机测试通道（Tailscale / Caddy 根证书）。
- [ ] 确认云主机与备案计划。
- [ ] 确认备份保留策略与恢复演练频率。
- [ ] 在 M2 开始前先写扣课时与系列编辑的服务层测试。

---

## 10. 风险与取舍

### 10.1 iOS Web Push 的限制

**事实：**

- iOS 16.4+ 才支持 Web Push；必须把网站添加到主屏幕，并从主屏幕图标启动。
- 普通 Safari 标签页里无法订阅推送。
- 权限请求必须由用户手势触发；用户拒绝后只能到系统设置里改。
- 推送经 APNs 投递，不保证准时送达；低电量模式、专注模式、网络代理都可能延迟或拦截。
- 删除主屏幕图标会取消订阅；换设备、清空 Safari 数据后需要重新授权。
- `pushsubscriptionchange` 在 iOS 上不可靠，不能依赖它自动续订。

**取舍：**

- 不承诺“一定准时提醒”。Web Push 是增强体验，`.ics` 是稳定兜底。
- 每次打开应用都检查并重新上报订阅；设置页提供“发送测试通知”让用户自检。
- 提醒时间只支持固定的提前分钟数，不做重复提醒/稍后提醒。
- 如果用户强依赖提醒，建议同时订阅系统日历。

### 10.2 手机上的七列布局

- 375px 宽度下 7 列每列仅 53px，文字不可读。因此必须横向滚动，最小列宽 104px。
- 代价是一屏只能看到约 3 列，用户需要左右滑动；这与 iOS 版一致，可接受。
- 不采用“压缩字体/旋转屏幕/隐藏信息”等取巧方案。
- 后续可选增强：窄屏增加“日视图”切换（本期不做，避免扩大范围）。

### 10.3 数据备份与删除

- JSON 导入是破坏性操作：覆盖当前账号全部数据。通过“导入前自动快照 + 二次确认 + 先下载当前备份”降低风险。
- 学生硬删除会级联删除其收款流水，历史财务记录丢失。MVP 与 iOS 行为一致；如果后续重视审计，改为软删除/归档。
- 自建 MySQL 默认无 binlog 时间点恢复，只有每日 dump；误删最多丢一天数据。用云数据库可改善。
- SQL dump 导入不做 UI，避免用户误传大文件或执行恶意 SQL；运维通过命令行恢复。

### 10.4 日历订阅 token 的安全

- token 放在 URL 中，等价于“可读取课表的只读密码”；日历客户端无法携带 Cookie。
- 数据库以明文保存 token（便于随时展示订阅链接），风险是可接受的低敏感数据；提供一键轮换。
- 不要把 token 写进日志、错误信息或前端埋点。
- 如果未来要求更高安全，可改为加密存储或短期签名 URL，但会牺牲“随时复制订阅链接”的便利。

### 10.5 时区

- 所有时间存 UTC，展示按用户时区；周/统计边界用用户时区计算。
- 中国无夏令时，问题较小；但代码仍用 Luxon，避免未来支持其他时区时出现“周起点偏移”。
- 课程开始/结束必须同一天；跨夜课程不支持（会与“七列按天分组”冲突）。
- 日历订阅用 UTC 时间 + `X-WR-TIMEZONE`，客户端显示本地时间。

### 10.6 金额与扣课时一致性

- 金额用 `DECIMAL(10,2)`，避免浮点误差；API 输出保留 2 位小数。
- 扣课时用事务 + 行锁；并发点击“已上”不会重复扣。
- 删除已使用套餐被禁止，避免 `consumed_payment_id` 悬空导致余额不可恢复。
- 学生欠费按“当前单价 × 已上**正课**节数 - 累计收款”计算，改单价会影响历史欠费；这与 iOS 一致，若需要历史价格需另建价格快照表（本期不做）。
- 试听/复习免费不扣课时，也不计入应收；这是与 iOS 现有行为的**有意差异**（已确认），需在 UI 与导出说明中写清楚。

### 10.7 其他风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| 账号隔离漏洞 | 数据泄露 | 所有查询强制 `user_id`；集成测试覆盖 IDOR；Code Review 检查 |
| Session/Cookie 配置错误 | 登录态丢失 | 本地与云端分别验证 `Secure/SameSite/Domain`；Caddy 反代保留 Host |
| PWA 缓存旧版本 | 功能异常 | 使用“提示更新”，关键 API 不走缓存写；版本号写入构建 |
| iOS 存储清理 | 登录态/订阅丢失 | 数据都在服务端；重新登录/重新订阅即可；设置页提供测试 |
| MySQL 容器数据丢失 | 全量数据丢失 | 数据卷 + 每日 dump + 对象存储；迁移前手动备份 |
| 备案周期 | 上线延迟 | 提前提交备案；先用香港节点或本地使用 |
| 域名更换 | 推送订阅全部失效 | 上线前确定域名；VAPID 不变；换域名后引导重新订阅 |
| 课程时间冲突 | 排课重叠 | MVP 不做检测；前端可后续加“同学生重叠”警告 |

---

## 11. 待确认事项与假设

### 11.1 当前假设（若未确认，按此实现）

1. 1–3 位老师各自独立账号，**不共享**课表、学生、收款数据。
2. 界面仅中文，货币仅人民币，金额最多两位小数。
3. 时区固定 `Asia/Shanghai`；不处理跨时区排课。
4. 课程开始与结束必须在同一天；不支持跨夜。
5. **只有正课（`regular`）标记已上时扣 1 课时**；复习课（`review`）与试听课（`trial`）免费，不扣套餐、不计应收（已确认）。
6. 套餐扣减按收款日期最早的、有剩余课时的套餐；无套餐时允许完成课程并记欠费。
7. 欠费按“当前课时单价 × **已上正课节数** - 累计收款”计算，最小 0；复习/试听不计应收。每个学生可有不同的 `price_per_lesson`，按当前单价回溯，不保存历史价（已确认）。
8. 重复排课只支持“每周同一天、同一时间”，最多 120 节；寒暑假通过结束旧系列 + 新建系列处理。
9. `webcal://` 日历订阅是只读的，日历客户端刷新延迟可接受。
10. 备份 JSON 与 iOS 结构兼容；SQL dump 仅运维使用。
11. 本期不做邮箱验证、密码找回、退款、优惠、家长端、共享课表。
12. 云上优先国内备案；若备案未完成，可先用香港/新加坡节点过渡。

---

## 12. 已确认决策与剩余开放点

### 12.1 已确认（已按此实现）

| # | 问题 | 决策 |
|---|---|---|
| 1 | 账号是否完全隔离 | **完全隔离**：每人只看自己的数据；表结构预留多用户，但不做共享/机构模型 |
| 2 | 试听/复习是否扣课时 | **免费不扣**：只有 `regular` 扣 1 节；`review`/`trial` 不扣套餐、不计应收 |
| 3 | 无剩余套餐能否标记已上 | **允许**：`consumed_payment_id` 为空，欠费增加，前端提示 |
| 4 | 课时单价与历史价 | **每个学生可有不同单价**；欠费按当前单价回溯，不做历史价快照 |
| 5 | 删除已使用的套餐 | **禁止删除**；要求先撤销相关课程的“已上” |
| 6 | 注册方式 | **本地 `open`，云上 `invite`**；不做邮箱验证与密码找回 |
| 7 | 统计收款口径 | 收款只受时间/学生/阶段影响；科目/课次类型/线上/班型只筛选课程节数，UI 注明 |
| 8 | 班课阶段默认值 | 取第一个学生的阶段，可手动覆盖 |
| 9 | 手机七列布局 | 横向滚动，最小列宽 104px，今天自动居中；不做单日视图 |
| 10 | 课程冲突检测 | 不做 |
| 11 | iOS 备份兼容 | **作为验收项**：iOS 导出的 JSON 必须能直接导入 Web，Web 导出能回导 iOS |
| 12 | 提醒对象 | 只推送给课程所属账号的所有已订阅设备；不做家长/学生提醒 |
| 13 | 部署地点 | 开发期本地运行；上线前确认域名与备案，未完成可先用香港/新加坡节点过渡 |
| 14 | iOS/Web 目录 | **iOS 移入 `ios/`，Web 放 `web/`**，两套代码互不影响 |

### 12.2 仍需确认（不阻塞 M0–M3 开发）

1. **正式域名与备案**：决定 `APP_ORIGIN`、Cookie/PWA/推送订阅的最终 origin；上线前必须确定，之后不能再换。
2. **云主机与数据库形态**：自建 MySQL 容器，还是云数据库（自动备份/binlog）。影响 M5 的备份脚本与成本。
3. **密码找回方式**：本期用 CLI 重置；若后续要邮件找回，需要选定 SMTP 服务商。
4. **提醒是否要额外推给第二个人**：当前只推给账号本人；如需家长/助教，需要新增联系人与订阅模型。
5. **是否需要冲突检测/拖拽改期**：当前不做；若需要会显著增加 M2/M6 工作量。

