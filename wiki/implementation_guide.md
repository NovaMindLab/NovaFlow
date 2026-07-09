# AI 内容发布平台 (AI Publisher) 工程实现指南

本指南详细记录了 **AI 内容发布平台 (AI Publisher)** 的工程实现细节、目录代码结构、环境安装配置、数据库模型说明以及启动运行测试指南，供开发、调试与运维团队使用。

---

## 1. 物理目录与代码文件结构

项目核心代码均位于 `src/` 下，遵循 Clean Architecture 架构风格：

* **环境与配置文件**
  * [package.json](file:///mnt/d/AI_serach_image/NovaFlow/package.json) - 定义了 Playwright、SQLite3、TypeScript 以及周边工具包依赖。
  * [tsconfig.json](file:///mnt/d/AI_serach_image/NovaFlow/tsconfig.json) - 编译配置文件。

* **[core/](file:///mnt/d/AI_serach_image/NovaFlow/src/core) (核心契约层)**
  * [interfaces/platform.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/platform.interface.ts) - 平台元数据与 Adapter 接口协议。
  * [interfaces/account.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/account.interface.ts) - 账号模型与免密/扫码登录管理器契约。
  * [interfaces/browser.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/browser.interface.ts) - Playwright 浏览器和 Context 上下文池定义。
  * [interfaces/article.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/article.interface.ts) - 文章实体结构、草稿及数据库 Repository 规范。
  * [interfaces/ai.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/ai.interface.ts) - 润色、翻译、SEO、标题生成统一协议。
  * [interfaces/image.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/image.interface.ts) - 图片压缩、裁剪与 CDN 上传协议。
  * [interfaces/scheduler.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/scheduler.interface.ts) - 优先级任务模型、发布 Worker 及调度器规范。
  * [interfaces/eventbus.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/eventbus.interface.ts) - 事件发布与订阅接口。

* **[modules/](file:///mnt/d/AI_serach_image/NovaFlow/src/modules) (核心业务实现)**
  * [browser/browser.manager.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/browser/browser.manager.ts) - 实现多账号独立 Profile 沙盒的 Playwright 隔离 Context 管理器。
  * [account/login.manager.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/account/login.manager.ts) - 管理免密登录状态与自动登录检测逻辑。
  * [scheduler/scheduler.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/scheduler/scheduler.ts) - 支持高低优先级、指数退避延迟重试的内存任务队列。
  * [scheduler/publish.worker.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/scheduler/publish.worker.ts) - 任务执行器，串联账号、文章及发布适配器逻辑。
  * [publish/publish.pipeline.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/publish/publish.pipeline.ts) - 内容发布流水线逻辑，驱动状态机状态转换。
  * [ai/ai.provider.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/ai/ai.provider.ts) - 集成 OpenAI, DeepSeek, Claude, Gemini 及本地大模型工厂实现。
  * [image/image.manager.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/image/image.manager.ts) - 图片前置裁剪压缩与 CDN 分发辅助实现。
  * [database/sqlite.db.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/database/sqlite.db.ts) - 本地 SQLite 连接及全套数据表结构定义。
  * [database/article.repository.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/database/article.repository.ts) - SQLite 读写 Repository 的具体映射。

* **[platforms/](file:///mnt/d/AI_serach_image/NovaFlow/src/platforms) (外部发布渠道)**
  * [adapters/juejin.adapter.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/platforms/adapters/juejin.adapter.ts) - 掘金平台自动化登录及草稿提交脚本。
  * [adapters/toutiao.adapter.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/platforms/adapters/toutiao.adapter.ts) - 今日头条发布渠道适配。
  * [platform.registry.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/platforms/platform.registry.ts) - 统一管理和分发多平台适配器的注册中心。

* **[common/](file:///mnt/d/AI_serach_image/NovaFlow/src/common) (安全与基础类)**
  * [security.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/common/security.ts) - AES-256-GCM 双向加解密类，支持常规日志脱敏。
  * [logger.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/common/logger.ts) - 敏感项（Cookie, Token）安全过滤记录器。
  * [uuid.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/common/uuid.ts) - 基于 Node crypto 的 UUID 生成器。

* **[main.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/main.ts)**
  * 主上下文入口。控制各层组件初始化加载并演示了一条测试草稿流转自动发布的执行。

---

## 2. 系统数据库 Schema

系统运行后会在运行根目录下生成 `database.sqlite` 文件，核心表结构创建 SQL 如下：

```sql
-- 1. 账号数据表 (包含 Profile 文件路径隔离)
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,          -- 账号 ID, 格式为: platformId_username
  platformId TEXT NOT NULL,      -- toutiao / zhihu / juejin 等
  username TEXT NOT NULL,        -- 登录用户名
  nickname TEXT NOT NULL,        -- 从平台拉取的昵称
  avatarUrl TEXT,                -- 用户头像外部链接
  isExpired INTEGER NOT NULL,    -- Cookie 授权是否失效
  lastLoginAt TEXT NOT NULL,     -- 上次检测登录成功的时间戳
  profilePath TEXT NOT NULL,     -- 物理持久化 Profile 目录 (免密数据源)
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

-- 2. 文章草稿表
CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,           -- UUID
  title TEXT NOT NULL,
  subtitle TEXT,
  content TEXT NOT NULL,         -- 正文 HTML 源码
  markdown TEXT,                 -- Markdown 源码
  html TEXT,
  tags TEXT NOT NULL,            -- JSON Array string (e.g. '["TS","Clean"]')
  cover TEXT,                    -- 封面图 URL / 本地文件路径
  images TEXT NOT NULL,          -- JSON Array string (关联内容内所有图片 URL)
  aiGenerated INTEGER NOT NULL,  -- 是否为 AI 生成标识
  publishStatus TEXT NOT NULL,   -- DRAFT / REVIEW / READY / PUBLISHING / PUBLISHED / FAILED
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

-- 3. 分发发布调度任务表
CREATE TABLE IF NOT EXISTS publish_tasks (
  id TEXT PRIMARY KEY,           -- 任务 UUID
  articleId TEXT NOT NULL,       -- 对应文章外键
  accountId TEXT NOT NULL,       -- 分发账号外键
  status TEXT NOT NULL,          -- PENDING / RUNNING / SUCCESS / FAILED / PAUSED / CANCELLED
  priority INTEGER NOT NULL,     -- 任务权重，值越大越优先运行
  scheduledAt TEXT NOT NULL,     -- 定时运行时间
  retryCount INTEGER NOT NULL,   -- 已重试次数
  maxRetries INTEGER NOT NULL,   -- 最大可重试限额
  errorMessage TEXT,             -- 运行报错栈信息
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
```

---

## 3. 环境配置与启动说明

如果需要在新的系统或服务器上重新部署运行此系统，可按以下步骤操作：

### 步骤 1. 解压及安装 Node.js 运行时 (如果系统中没有)
```bash
# 下载合适版本的 Node.js LTS
wget https://nodejs.org/dist/v20.11.0/node-v20.11.0-linux-x64.tar.xz
tar -xf node-v20.11.0-linux-x64.tar.xz

# 将 Node 路径动态并入系统 PATH 环境中
export PATH=/home/houqi/node-v20.11.0-linux-x64/bin:$PATH
```

### 步骤 2. 安装项目依赖
```bash
# 在 NovaFlow 目录下，执行依赖安装
npm install
```

### 步骤 3. 下载 Playwright 浏览器内核
```bash
# 补充 Chromium / Firefox / WebKit 自动化所需要的二进制执行文件
npx playwright install
```

### 步骤 4. 编译 TypeScript 代码
```bash
# 调用 ts 编译，生成目标 dist/ 文件夹
npm run build
```

### 步骤 5. 启动项目运行
```bash
# 启动 main 流程演示。该流程会自动启动调度队列并在数据库内插入测试案例运行
node dist/main.js
```

---

## 4. 运行逻辑与自动化交互解析

### 1. 登录持久化原理
在 `AppLoginManager` 启动登录流程时，系统并不会保存用户的用户名和密码。它通过调用：
`chromium.launchPersistentContext(profilePath)`
在指定的宿主目录生成隔离的用户数据存储，包含完整的 Cookies 和 StorageState。用户通过在 Page 弹窗内进行一次扫码登录后，后续的发布和探测动作均加载该目录，从而实现完全物理隔离的高安全**免密登录分发**。

### 2. 状态机防错流转
文章在发布流转中，从 `DRAFT` 切换到 `REVIEW` 状态，流水线会进行多次异常拦截：
* **AI 协助优化（AIGenerate）**
* **本地广告法/违禁词敏感词过滤（SensitiveCheck）**
* **SEO 数据优化生成（SEOOptimize）**
* **图片自动压缩与平台 CDN 转移上传（UploadImages）**

如中途发生异常（例如图片上传超时或文章内容发现违禁词），状态机会安全回退并自动释放当前调用的浏览器实例池。

### 3. 指数退避重试 (Exponential Backoff)
当发布任务执行出错导致失败进入 `FAILED` 时，调度器检测到如果当前重试次数 `retryCount < maxRetries`，会根据公式：
`delayMs = Math.pow(retryCount, 2) * 10000;`
计算下次计划启动时间 `scheduledAt`，实现重试防拥堵。
