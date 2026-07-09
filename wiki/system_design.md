# AI 内容发布平台 (AI Publisher) 企业级系统设计文档

本文档定义了商业级 **AI 内容发布平台 (AI Publisher)** 的完整技术架构与系统设计，支撑多账号管理、自动发布、草稿管理、任务调度、AI 赋能及发布统计。

---

## 1. 总体架构图 (Overall Architecture)

本项目遵循 **Clean Architecture（清洁架构）** 与 **DDD（领域驱动设计）** 思想，将系统划分为以下四层：

```mermaid
graph TD
    subgraph UI ["表现层 / 接口层 (UI / IPC Layer)"]
        ElectronRenderer["Electron 渲染进程 (Vue/React UI)"]
        IPCBridge["IPC Bridge / IPC Handlers"]
    end

    subgraph App ["应用层 (Application Layer)"]
        Scheduler["任务调度器 (AppScheduler)"]
        Worker["发布工作协程 (PublishWorker)"]
        Pipeline["发布流水线 (PublishPipeline)"]
        LoginMgr["登录管理器 (AppLoginManager)"]
    end

    subgraph Domain ["领域层 (Domain Layer)"]
        Entities["核心实体 (Article, Account, PublishTask)"]
        Interfaces["业务契约 (PlatformAdapter, AIProvider, BrowserManager, ArticleRepository)"]
        EventBus["事件总线 (EventBus)"]
    end

    subgraph Infra ["基础设施层 (Infrastructure Layer)"]
        SQLite["SQLite 数据库 & Repositories"]
        PlaywrightPool["Playwright 浏览器与 Context 池"]
        AIProviders["AI Providers (DeepSeek, OpenAI, Claude, Gemini)"]
        Adapters["平台自动化适配器 (Juejin, Toutiao Adaptors)"]
        Security["加密与脱敏工具 (AES-256, Logger)"]
    end

    ElectronRenderer --> IPCBridge
    IPCBridge --> App
    App --> Domain
    Infra -.-> Domain
    App --> Infra
```

### 每一层职责说明
1. **表现层 (UI / IPC)**：运行在 Electron 渲染进程中，负责提供高品质的交互界面，通过 IPC (Inter-Process Communication) 通信与主进程业务逻辑交互。
2. **应用层 (Application)**：实现系统的核心用例。控制任务调度逻辑、管理发布流水线（Pipeline）步骤、管理浏览器生命周期，不涉及具体的 UI 呈现与底层协议。
3. **领域层 (Domain)**：系统的核心，包含核心实体模型、领域服务接口及领域事件定义。这一层纯净，不依赖任何第三方库（如 SQLite、Playwright ），仅定义接口协议。
4. **基础设施层 (Infrastructure)**：具体的技术实现，实现领域层定义的全部接口（如通过 Playwright 实现 BrowserManager，通过 sqlite3 实现数据库持久化，提供具体的 API/自动化适配器）。

---

## 2. 模块图 (Module Diagram)

系统各子模块划分及依赖关系如下：

```mermaid
graph TD
    subgraph Core ["核心域"]
        DomainInterfaces["src/core/interfaces"]
        EventBusModule["src/core/events"]
    end

    subgraph Modules ["业务域 (DDD Bounded Contexts)"]
        AccountMod["账号与登录模块 (Account/Login)"]
        BrowserMod["浏览器与池化管理 (Browser)"]
        SchedulerMod["调度器与任务队列 (Scheduler)"]
        PublishMod["流水线发布与状态机 (Publish)"]
        DatabaseMod["持久化层 (Database)"]
        AIMod["AI 润色与生成 (AI)"]
        ImageMod["图片压缩裁剪上传 (Image)"]
    end

    subgraph Adapters ["外围适配器"]
        PlatformAdapters["src/platforms (Juejin, Toutiao)"]
    end

    AccountMod --> BrowserMod
    PublishMod --> PlatformAdapters
    PublishMod --> AIMod
    PublishMod --> ImageMod
    SchedulerMod --> PublishMod
    DatabaseMod --> AccountMod
    DatabaseMod --> SchedulerMod
    DatabaseMod --> PublishMod
    
    AccountMod --> Core
    BrowserMod --> Core
    SchedulerMod --> Core
    PublishMod --> Core
    PlatformAdapters --> Core
```

---

## 3. 登录流程图 (Login Flowchart)

平台采用 **免密码、Profile 物理隔离** 策略。用户通过扫码登录，系统捕获并持久化完整的 Context 状态（Cookies、LocalStorage、Session 等）。

```mermaid
sequenceDiagram
    autonumber
    actor 用户
    participant App as 客户端 (AppLoginManager)
    participant Browser as 浏览器管理器 (BrowserManager)
    participant Page as Playwright (Page)
    participant Platform as 平台服务器 (e.g. 掘金)
    participant DB as 本地 SQLite 数据库

    用户->>App: 点击“扫码登录”今日头条/掘金
    App->>App: createProfile() 初始化隔离的 Profile 目录
    App->>Browser: getContext(accountId) 获取持久化 Context
    Browser->>Page: 启动 Headful (有头) 浏览器窗口
    Page->>Platform: 载入平台登录页面 (扫码/验证码)
    App->>Page: 轮询检测登录状态 checkLoginStateOnPage()
    用户->>Page: 手机扫码 / 手动输入验证码
    Page->>Platform: 授权校验
    Platform-->>Page: 写入 Session Cookies & LocalStorage
    Page->>App: 检测到登录成功 (特定 DOM/Cookie 生效)
    App->>Page: extractUserInfo() 提取昵称与头像
    App->>DB: 更新 Account 表 (isExpired = false, lastLoginAt)
    App->>Page: 关闭页面并释放内存
    App-->>用户: 界面提示：“登录成功”
```

---

## 4. 发布流程图 (Publishing Flowchart)

```mermaid
flowchart TD
    Start([开始发布任务]) --> CheckLogin{检测登录状态}
    CheckLogin -- 未登录/失效 --> TriggerRelogin[触发重登/报错]
    CheckLogin -- 有效 --> TransitionReview[状态转为 REVIEW]
    
    subgraph Pipeline ["发布流水线 (PublishPipeline)"]
        TransitionReview --> AIGenerate[1. AI 润色/生成]
        AIGenerate --> ManualReview[2. 格式与完整性审核]
        ManualReview --> SEOOpt[3. SEO 标题/关键词优化]
        SEOOpt --> SensitiveCheck[4. 敏感词违禁词检测]
        SensitiveCheck --> TransitionReady[状态转为 READY]
        
        TransitionReady --> GenCover[5. 封面图生成]
        GenCover --> ProcessImages[6. 图片处理: 压缩、裁剪]
        ProcessImages --> UploadImages[7. 上传图片到平台 CDN]
        UploadImages --> TransitionPublishing[状态转为 PUBLISHING]
        
        TransitionPublishing --> FillForm[8. 自动填写标题、正文、标签]
        FillForm --> PlatformPost[9. 提交发布]
    end

    PlatformPost -- 成功 --> TransitionSuccess[状态转为 PUBLISHED]
    PlatformPost -- 失败 --> TransitionFailed[状态转为 FAILED]
    
    TransitionSuccess --> SaveLog[保存发布日志 & 统计结果] --> End([完成])
    TransitionFailed --> RetryCheck{重试次数 < 最大限制?}
    RetryCheck -- 是 --> IncrementRetry[重试次数+1] --> DelayRetry[指数退避延时] --> TransitionReady
    RetryCheck -- 否 --> MarkPermanentFailed[标记为永久失败] --> End
```

---

## 5. 数据流图 (Data Flow Diagram)

描述用户输入、AI 生产、多平台分发过程中的数据流动路线：

```mermaid
graph LR
    User([自媒体运营人员]) -- 录入/编辑草稿 --> Drafts[(草稿与文章库 SQLite)]
    Drafts -- 读取文章内容 --> Publisher[发布核心调度器]
    AI[AI 接口服务] <-->|内容润色/SEO/翻译| Publisher
    LocalDisk[(本地磁盘目录)] <-->|读取/裁剪图片 & 读写 Profile| Publisher
    Publisher -->|读取会话凭证| BrowserContexts[(隔离的 Playwright Profiles)]
    BrowserContexts -.->|携带 Cookie 认证| TargetPlatforms[目标分发平台]
    Publisher -->|自动化操控表单| TargetPlatforms
    TargetPlatforms -- 返回文章链接与 ID --> Logs[(发布日志与统计 SQLite)]
    Logs --> UI[客户端报表展示]
```

---

## 6. 类图 (Class Diagram)

```mermaid
classDiagram
    class BrowserManager {
        <<interface>>
        +getBrowser() Promise~Browser~
        +getContext(accountId) Promise~BrowserContext~
        +closeContext(accountId) Promise~void~
        +recoverContext(accountId) Promise~BrowserContext~
        +releaseIdleResources() Promise~void~
        +shutdown() Promise~void~
    }

    class PlaywrightBrowserManager {
        -browser Browser
        -contexts Map~string, BrowserContext~
        -lastUsed Map~string, number~
        -profileBasePath string
    }

    class LoginManager {
        <<interface>>
        +createProfile(platformId, username) Promise~Account~
        +launchInteractiveLogin(platformId, accountId) Promise~Account~
        +detectLoginStatus(accountId) Promise~boolean~
        +relogin(accountId) Promise~boolean~
        +removeProfile(accountId) Promise~void~
    }

    class AppLoginManager {
        -browserManager BrowserManager
        -accountsRepo Map~string, Account~
        -platformAdapters Map~string, PlatformAdapter~
        +registerPlatformAdapter(platformId, adapter)
    }

    class PlatformAdapter {
        <<interface>>
        +platformId string
        +getMetadata() PlatformMetadata
        +publish(article, account, options) Promise~PublishResult~
    }

    class JuejinPlatformAdapter {
        -browserManager BrowserManager
    }

    class Scheduler {
        <<interface>>
        +schedule(articleId, accountId, options) Promise~PublishTask~
        +pauseTask(taskId) Promise~void~
        +resumeTask(taskId) Promise~void~
        +cancelTask(taskId) Promise~void~
        +pauseAll() Promise~void~
        +resumeAll() Promise~void~
    }

    class AppScheduler {
        -tasks Map~string, PublishTask~
        -worker TaskWorker
        -concurrencyLimit number
        -activeCount number
        -isPaused boolean
        -processQueue()
    }

    class TaskWorker {
        <<interface>>
        +run(task) Promise~void~
    }

    class PublishTaskWorker {
        -articleRepo ArticleRepository
        -loginManager LoginManager
        -platformAdapters Map~string, PlatformAdapter~
    }

    BrowserManager <|.. PlaywrightBrowserManager
    LoginManager <|.. AppLoginManager
    PlatformAdapter <|.. JuejinPlatformAdapter
    Scheduler <|.. AppScheduler
    TaskWorker <|.. PublishTaskWorker

    AppLoginManager --> BrowserManager
    AppScheduler --> TaskWorker
    PublishTaskWorker --> LoginManager
    PublishTaskWorker --> PlatformAdapter
    JuejinPlatformAdapter --> BrowserManager
```

---

## 7. 数据库 ER 图 (Database ER Diagram)

系统推荐使用 **SQLite** 数据库，表结构设计如下：

```mermaid
erDiagram
    ACCOUNT ||--o{ PUBLISH_TASK : "executes"
    ARTICLE ||--o{ PUBLISH_TASK : "published_via"
    ARTICLE ||--o{ TAG : "has"
    ARTICLE ||--o{ IMAGE : "contains"
    PUBLISH_TASK ||--o{ PUBLISH_LOG : "generates"
    ARTICLE ||--o{ DRAFT : "saves_as"
    ACCOUNT ||--o{ AI_HISTORY : "uses"

    ACCOUNT {
        string id PK "platform_username"
        string platformId "toutiao / zhihu / juejin"
        string username "登录用户名"
        string nickname "平台昵称"
        string avatarUrl "头像 URL"
        int isExpired "登录是否失效 (0/1)"
        string lastLoginAt "最后登录时间"
        string profilePath "Profile 物理路径"
        string createdAt
        string updatedAt
    }

    ARTICLE {
        string id PK
        string title "文章标题"
        string subtitle "副标题"
        text content "正文 HTML/富文本"
        text markdown "正文 Markdown 源码"
        text html "正文编译后的 HTML"
        string cover "封面图路径"
        int aiGenerated "是否为 AI 生成 (0/1)"
        string publishStatus "DRAFT / REVIEW / READY / PUBLISHED / FAILED"
        string createdAt
        string updatedAt
    }

    PUBLISH_TASK {
        string id PK
        string articleId FK
        string accountId FK
        string status "PENDING / RUNNING / SUCCESS / FAILED / PAUSED"
        int priority "优先级 (数值越大越优先)"
        string scheduledAt "计划执行时间"
        int retryCount "当前重试次数"
        int maxRetries "最大重试次数"
        string errorMessage "错误日志信息"
        string createdAt
        string updatedAt
    }

    PUBLISH_LOG {
        string id PK
        string taskId FK
        string status "SUCCESS / FAILED"
        string logContent "详细步骤日志"
        string responseUrl "平台返回的文章公开链接"
        string createdAt
    }

    IMAGE {
        string id PK
        string localPath "本地路径"
        string remoteUrl "平台 CDN URL"
        string platformId "平台 ID"
        int sizeBytes "文件大小"
        string createdAt
    }

    DRAFT {
        string id PK
        string articleId FK
        text draftContent "草稿版本内容"
        string createdAt
    }

    TAG {
        string id PK
        string articleId FK
        string name "标签名"
    }

    AI_HISTORY {
        string id PK
        string accountId FK
        string prompt "输入 prompt"
        text responseText "AI 输出结果"
        string modelName "使用的 AI 模型"
        string functionType "generate/rewrite/seo"
        string createdAt
    }
```

---

## 8. TypeScript Interface 设计

在工程骨架中，所有的核心组件都使用 TypeScript 进行契约化定义。核心接口如下：

### 1. [Platform.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/platform.interface.ts)
定义平台信息、平台适配器及其元数据：
```typescript
export interface Platform {
  id: string;          // e.g. 'juejin', 'toutiao'
  name: string;        // e.g. '掘金', '今日头条'
  iconUrl?: string;
  isEnabled: boolean;
}

export interface PlatformMetadata {
  supportMarkdown: boolean;
  supportHtml: boolean;
  maxTitleLength: number;
  maxContentLength: number;
  allowedTagsCount: number;
}

export interface PlatformAdapter {
  platformId: string;
  getMetadata(): PlatformMetadata;
  publish(article: any, account: any, options?: Record<string, any>): Promise<PublishResult>;
}

export interface PublishResult {
  success: boolean;
  publishUrl?: string;
  externalId?: string;
  errorMessage?: string;
  errorCode?: string;
  timestamp: Date;
}
```

### 2. [Account.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/account.interface.ts)
管理账号状态及扫码/免密登录：
```typescript
export interface Account {
  id: string;
  platformId: string;
  username: string;
  nickname: string;
  avatarUrl?: string;
  isExpired: boolean;
  lastLoginAt: Date;
  profilePath: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface LoginManager {
  createProfile(platformId: string, username: string): Promise<Account>;
  launchInteractiveLogin(platformId: string, accountId: string): Promise<Account>;
  detectLoginStatus(accountId: string): Promise<boolean>;
  relogin(accountId: string): Promise<boolean>;
  removeProfile(accountId: string): Promise<void>;
}
```

### 3. [Browser.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/browser.interface.ts)
利用 Playwright 提供浏览器进程池与 Context 池隔离：
```typescript
import { Browser, BrowserContext } from 'playwright';

export interface BrowserManager {
  getBrowser(): Promise<Browser>;
  getContext(accountId: string): Promise<BrowserContext>;
  closeContext(accountId: string): Promise<void>;
  recoverContext(accountId: string): Promise<BrowserContext>;
  releaseIdleResources(): Promise<void>;
  shutdown(): Promise<void>;
}
```

### 4. [Article.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/article.interface.ts)
定义文章实体与持久化层接口：
```typescript
export enum PublishStatus {
  DRAFT = 'DRAFT',
  REVIEW = 'REVIEW',
  READY = 'READY',
  PUBLISHING = 'PUBLISHING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
  RETRY = 'RETRY'
}

export interface Article {
  id: string;
  title: string;
  subtitle?: string;
  content: string;
  markdown?: string;
  html?: string;
  tags: string[];
  cover?: string;
  images: string[];
  aiGenerated: boolean;
  publishStatus: PublishStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ArticleRepository {
  findById(id: string): Promise<Article | null>;
  save(article: Article): Promise<Article>;
  delete(id: string): Promise<void>;
  list(filter?: { status?: PublishStatus; aiGenerated?: boolean }): Promise<Article[]>;
}
```

### 5. [AI.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/ai.interface.ts)
封装统一的 AI 模型能力：
```typescript
export interface AIOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  [key: string]: any;
}

export interface SEOOptimizationResult {
  title: string;
  content: string;
  keywords: string[];
  description: string;
}

export interface AIProvider {
  providerName: string;
  generate(prompt: string, options?: AIOptions): Promise<string>;
  rewrite(text: string, instructions?: string, options?: AIOptions): Promise<string>;
  translate(text: string, targetLanguage: string, options?: AIOptions): Promise<string>;
  summary(text: string, length?: number, options?: AIOptions): Promise<string>;
  seoOptimize(text: string, keywords: string[], options?: AIOptions): Promise<SEOOptimizationResult>;
  titleGenerate(content: string, count?: number, options?: AIOptions): Promise<string[]>;
}
```

### 6. [Image.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/image.interface.ts)
处理素材图片：
```typescript
export interface ImageCropOptions { x: number; y: number; width: number; height: number; }
export interface ImageResizeOptions { width?: number; height?: number; maxSizeBytes?: number; }

export interface ImageProcessor {
  compress(imagePath: string, options: ImageResizeOptions): Promise<string>;
  crop(imagePath: string, options: ImageCropOptions): Promise<string>;
  generateTextCover(title: string, subtitle?: string): Promise<string>;
}

export interface ImageUploader {
  upload(imagePath: string, accountId: string): Promise<string>;
}
```

### 7. [Scheduler.interface.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/core/interfaces/scheduler.interface.ts)
驱动并发、定时和队列重试的核心组件：
```typescript
export enum TaskStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  PAUSED = 'PAUSED',
  CANCELLED = 'CANCELLED'
}

export interface PublishTask {
  id: string;
  articleId: string;
  accountId: string;
  status: TaskStatus;
  priority: number;
  scheduledAt: Date;
  retryCount: number;
  maxRetries: number;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Scheduler {
  schedule(articleId: string, accountId: string, options?: { scheduledAt?: Date; priority?: number; maxRetries?: number }): Promise<PublishTask>;
  pauseTask(taskId: string): Promise<void>;
  resumeTask(taskId: string): Promise<void>;
  cancelTask(taskId: string): Promise<void>;
  pauseAll(): Promise<void>;
  resumeAll(): Promise<void>;
  setConcurrencyLimit(limit: number): void;
}
```

---

## 9. 目录结构 (Directory Structure)

项目采用清晰、可维护的模块化目录：

```
NovaFlow/
├── package.json               # 依赖配置文件
├── tsconfig.json              # TypeScript 编译配置
└── src/
    ├── main.ts                # 应用启动入口 (IPC 绑定与主上下文初始化)
    ├── core/                  # 领域契约层 (核心逻辑)
    │   ├── interfaces/        # 所有底层接口契约 (领域规范)
    │   ├── events/            # 领域事件总线 (EventBus)
    │   └── di/                # 依赖管理容器
    ├── modules/               # 核心业务模块
    │   ├── account/           # 账号登录领域 (AppLoginManager)
    │   ├── article/           # 文章与草稿管理
    │   ├── browser/           # Playwright 浏览器和 Context 池 (PlaywrightBrowserManager)
    │   ├── ai/                # AI 接入适配 (OpenAI, DeepSeek, Claude, Gemini)
    │   ├── image/             # 图片压缩与 CDN 上传
    │   ├── publish/           # 流水线发布驱动与状态机 (PublishPipeline)
    │   ├── scheduler/         # 任务队列、调度、Worker (AppScheduler, PublishWorker)
    │   └── database/          # 本地 SQLite 持久化层 (SqliteArticleRepository)
    ├── platforms/             # 平台具体分发逻辑 (适应多平台插件接入)
    │   ├── adapters/          # 掘金、头条具体爬虫/自动化操作类
    │   └── platform.registry.ts # 平台适配器注册与获取
    └── common/                # 系统共用基础设施
        ├── security.ts        # 加密模块 (AES-256-GCM、脱敏算法)
        ├── logger.ts          # 脱敏日志记录器
        └── uuid.ts            # 唯一标识符生成器
```

---

## 10. 状态机 (State Machine)

文章发布的核心业务状态机负责跟踪每篇稿件的生命周期状态：

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create Article
    DRAFT --> REVIEW : Submit / Trigger Publish
    
    state REVIEW {
        [*] --> AI_Polishing
        AI_Polishing --> Content_Check
        Content_Check --> SEO_Optimization
        SEO_Optimization --> Sensitive_Word_Filter
    }
    
    REVIEW --> READY : Checks Pass
    REVIEW --> FAILED : Content Blocked / Censor Failed
    
    READY --> PUBLISHING : Scheduler Triggers Job
    READY --> FAILED : Image Processing Failed
    
    PUBLISHING --> PUBLISHED : Platform Confirm Success
    PUBLISHING --> FAILED : Web Automation Timeout / Crash
    
    FAILED --> RETRY : Worker Exponential Backoff
    RETRY --> PUBLISHING : Try Again
    
    FAILED --> REVIEW : Manual Fix By User
    
    PUBLISHED --> [*]
```

### 状态转换说明
1. **DRAFT**（草稿）：初始状态，用户可编辑、保存、关联图片与标签。
2. **REVIEW**（审核中）：对文章内容进行前置校验。利用 AI 优化标题或对正文进行敏感词（如黄赌毒、广告法违禁词）扫描。若违规直接流转到 `FAILED`。
3. **READY**（准备就绪）：文章通过静态检测，完成本地封面生成与图片资源压缩，等待调度器执行。
4. **PUBLISHING**（发布中）：调度器将任务分发给 Worker，Worker 占用一个浏览器 Context，自动录入表单并提交。
5. **PUBLISHED**（发布成功）：外部平台成功分配文章链接。
6. **FAILED**（发布失败）：任何网络中断、浏览器崩溃、平台改版无法点击成功均进入此状态，支持流转到 `RETRY` 进行回退发布。

---

## 11. 核心代码示例 (Core Code Examples)

### 1. 隔离的浏览器 Context 池管理 ([browser.manager.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/browser/browser.manager.ts))
使用 Persistent Context 实现用户登录数据的独立保存，即使关闭浏览器重新运行也会自动免密登录。

```typescript
import { Browser, BrowserContext, chromium } from 'playwright';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import * as path from 'path';
import * as fs from 'fs';

export class PlaywrightBrowserManager implements BrowserManager {
  private browser: Browser | null = null;
  private contexts: Map<string, BrowserContext> = new Map();
  private lastUsed: Map<string, number> = new Map();
  private profileBasePath: string;

  constructor(profileBasePath?: string) {
    this.profileBasePath = profileBasePath || path.join(process.cwd(), 'profiles');
    if (!fs.existsSync(this.profileBasePath)) {
      fs.mkdirSync(this.profileBasePath, { recursive: true });
    }
  }

  async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: true,
        args: ['--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage']
      });
    }
    return this.browser;
  }

  async getContext(accountId: string): Promise<BrowserContext> {
    this.lastUsed.set(accountId, Date.now());
    if (this.contexts.has(accountId)) {
      return this.contexts.get(accountId)!;
    }

    const accountProfilePath = path.join(this.profileBasePath, accountId);
    const context = await chromium.launchPersistentContext(accountProfilePath, {
      headless: true,
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36...',
    });

    context.on('close', () => {
      this.contexts.delete(accountId);
      this.lastUsed.delete(accountId);
    });

    this.contexts.set(accountId, context);
    return context;
  }

  async closeContext(accountId: string): Promise<void> {
    const context = this.contexts.get(accountId);
    if (context) {
      await context.close();
      this.contexts.delete(accountId);
    }
  }

  async recoverContext(accountId: string): Promise<BrowserContext> {
    await this.closeContext(accountId);
    return this.getContext(accountId);
  }

  async releaseIdleResources(timeoutMs: number = 300000): Promise<void> {
    const now = Date.now();
    for (const [accountId, lastUsedTime] of this.lastUsed.entries()) {
      if (now - lastUsedTime > timeoutMs) {
        await this.closeContext(accountId);
      }
    }
  }

  async shutdown(): Promise<void> {
    for (const accountId of Array.from(this.contexts.keys())) {
      await this.closeContext(accountId);
    }
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
```

### 2. 多重发布流水线控制管道 ([publish.pipeline.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/publish/publish.pipeline.ts))
按步骤有序运行敏感词拦截、多媒体 CDN 上传、自动化填写：

```typescript
import { Article, PublishStatus } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { PlatformAdapter } from '../../core/interfaces/platform.interface';
import { AIProvider } from '../../core/interfaces/ai.interface';
import { ImageUploader, ImageProcessor } from '../../core/interfaces/image.interface';

export class PublishPipeline {
  private context: {
    article: Article;
    account: Account;
    adapter: PlatformAdapter;
    aiProvider?: AIProvider;
    imageUploader?: ImageUploader;
    imageProcessor?: ImageProcessor;
  };

  constructor(context: any) {
    this.context = context;
  }

  async execute(): Promise<void> {
    const { article, adapter, aiProvider, imageUploader, imageProcessor } = this.context;
    
    // Step 1: State DRAFT -> REVIEW
    article.publishStatus = PublishStatus.REVIEW;

    // AI optimization step
    if (article.aiGenerated && aiProvider) {
      article.content = await aiProvider.rewrite(article.content, '润色文笔');
    }

    // Sensitive check step
    const forbidden = ['广告法最字限制', '欺诈诱导'];
    for (const word of forbidden) {
      if (article.content.includes(word)) {
        article.publishStatus = PublishStatus.FAILED;
        throw new Error(`Content contains sensitive word: ${word}`);
      }
    }

    // Step 2: REVIEW -> READY
    article.publishStatus = PublishStatus.READY;

    // Image compression and Upload CDN step
    if (article.cover && imageProcessor && imageUploader) {
      const compressedCover = await imageProcessor.compress(article.cover, { maxSizeBytes: 2048576 });
      article.cover = await imageUploader.upload(compressedCover, this.context.account.id);
    }

    // Step 3: READY -> PUBLISHING
    article.publishStatus = PublishStatus.PUBLISHING;

    // Automation step
    const result = await adapter.publish(article, this.context.account);
    if (!result.success) {
      article.publishStatus = PublishStatus.FAILED;
      throw new Error(`Platform failed: ${result.errorMessage}`);
    }

    // Final Success State
    article.publishStatus = PublishStatus.PUBLISHED;
  }
}
```

### 3. 指数退避调度器 ([scheduler.ts](file:///mnt/d/AI_serach_image/NovaFlow/src/modules/scheduler/scheduler.ts))
提供带优先级队列的并发任务触发器：

```typescript
import { Scheduler, PublishTask, TaskStatus, TaskWorker } from '../../core/interfaces/scheduler.interface';

export class AppScheduler implements Scheduler {
  private tasks: Map<string, PublishTask> = new Map();
  private worker: TaskWorker;
  private concurrencyLimit = 2;
  private activeCount = 0;
  private isPaused = false;

  constructor(worker: TaskWorker) {
    this.worker = worker;
    // Periodically scan pending list
    setInterval(() => this.processQueue(), 5000);
  }

  async schedule(articleId: string, accountId: string, options?: any): Promise<PublishTask> {
    const task: PublishTask = {
      id: Math.random().toString(36).substring(7),
      articleId,
      accountId,
      status: TaskStatus.PENDING,
      priority: options?.priority ?? 0,
      scheduledAt: options?.scheduledAt ?? new Date(),
      retryCount: 0,
      maxRetries: options?.maxRetries ?? 3,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    this.tasks.set(task.id, task);
    this.processQueue();
    return task;
  }

  private async processQueue() {
    if (this.isPaused || this.activeCount >= this.concurrencyLimit) return;

    const now = Date.now();
    const readyTasks = Array.from(this.tasks.values())
      .filter(t => t.status === TaskStatus.PENDING && t.scheduledAt.getTime() <= now)
      .sort((a, b) => b.priority - a.priority || a.scheduledAt.getTime() - b.scheduledAt.getTime());

    for (const task of readyTasks) {
      if (this.activeCount >= this.concurrencyLimit) break;
      
      this.activeCount++;
      task.status = TaskStatus.RUNNING;
      task.updatedAt = new Date();

      this.execute(task);
    }
  }

  private async execute(task: PublishTask) {
    try {
      await this.worker.run(task);
      task.status = TaskStatus.SUCCESS;
    } catch (err: any) {
      task.errorMessage = err.message;
      if (task.retryCount < task.maxRetries) {
        task.retryCount++;
        task.status = TaskStatus.PENDING;
        // Exponential Backoff (10s, 40s, 90s, etc.)
        const backoffMs = Math.pow(task.retryCount, 2) * 10000;
        task.scheduledAt = new Date(Date.now() + backoffMs);
        console.log(`Task ${task.id} scheduled for retry in ${backoffMs / 1000}s`);
      } else {
        task.status = TaskStatus.FAILED;
      }
    } finally {
      task.updatedAt = new Date();
      this.activeCount--;
      this.processQueue();
    }
  }

  async pauseTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) task.status = TaskStatus.PAUSED;
  }

  async resumeTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task && task.status === TaskStatus.PAUSED) {
      task.status = TaskStatus.PENDING;
      this.processQueue();
    }
  }

  async cancelTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (task) task.status = TaskStatus.CANCELLED;
  }

  async pauseAll(): Promise<void> { this.isPaused = true; }
  async resumeAll(): Promise<void> { this.isPaused = false; this.processQueue(); }
  setConcurrencyLimit(limit: number): void { this.concurrencyLimit = limit; }
}
```

---

## 12. 可扩展性设计 (Extensibility Design)

### 1. 新增发布平台支持
为系统引入新发布平台极其简单。只需在 `platforms/adapters/` 目录添加一个实现 `PlatformAdapter` 契约的新类，如 `csdn.adapter.ts`，然后在主配置中将其注册至 `PlatformRegistry`：

```typescript
// src/platforms/adapters/csdn.adapter.ts
export class CsdnPlatformAdapter implements PlatformAdapter {
  platformId = 'csdn';
  // 实现自动化操作...
}
```
整个 Scheduler 引擎、持久化层、AI 加工链路等均不需作任何改动。

### 2. 插件式 AI Provider
AI 平台采用 **Factory Pattern（工厂模式）**。增加新 AI（例如自部署的本地大模型、新版 DeepSeek-V3）只需增加一个实现 `AIProvider` 接口的 Provider，并不影响上层的流水线逻辑。

---

## 13. 性能优化建议 (Performance Optimization)

1. **共享浏览器进程与独立 Context 池**：
   * **不要**为每个发布任务启动一个全新的 Chrome 进程。这会占用极其庞大的内存 (约 150-300MB/实例)。
   * **解决方案**：共用一个全局 Chromium 浏览器进程，为每个账号只建立一个独立的 `BrowserContext` 隔离上下文，内存占用减少 80%。
2. **空闲资源自动回收**：
   * 浏览器 Context 在空闲 5 分钟无任务排队时，自动触发 `closeContext(accountId)` 并释放对应内存。
3. **分片上传与断点续传**：
   * 针对富媒体文章包含多张 4K/超大图的场景，自动在本地通过 `sharp` 库将其按目标平台的最大阈值（如头条 2MB 限额）进行无损压缩，并采用异步流并行上传，减少阻塞时间。
4. **轻量级 K-V 与关系持久化混合**：
   * 页面 Cookies 与 Session 数据使用 SQLite 简单二进制字段或目录物理文件存储，减少高频大 IO 写入负担。

---

## 14. 风险分析与防范机制 (Risk Analysis)

| 风险类别 | 风险表现 | 防范与解决方案 |
| :--- | :--- | :--- |
| **反爬虫 & 验证码** | 自动化操作频繁导致平台抛出滑块或拼图验证码 | 1. 采用 `Playwright` 隐藏自动化特征（Stealth 插件防检测）。<br>2. 遇到无法绕过的图形验证码时，暂停流水线，通过 IPC 唤醒 headful 界面并弹窗提示用户手动拖动，成功后再继续流水线。 |
| **平台频繁改版** | 平台页面改版导致 DOM 选择器失效，发布挂起 | 1. 定期从服务器更新云端最新的 Selector 配置文件（云控制机制）。<br>2. 每次发布过程都有健全的 Selector 超时异常捕获（如 10s 找不到元素则抛异常），自动执行异常状态机回退，避免界面挂死。 |
| **Cookie 过期** | 后台发布任务运行时，账号授权凭证忽然过期 | 1. 每次流水线启动前，执行 `detectLoginStatus()` 检测步骤。<br>2. 若失效则直接发送系统推送，要求用户重新扫码，并将该账号下的排队任务挂起为 PENDING_RELOGIN 状态。 |
| **进程异常崩溃** | 运行中 Electron 闪退或系统意外断电 | 1. 任务队列状态在本地 SQLite 数据库中实时落地（PENDING -> RUNNING）。<br>2. 程序重启时，Scheduler 会自动加载状态为 RUNNING 或准备时间已过却未完成的任务，执行幂等性校验后恢复运行。 |

---

## 15. 后续迭代路线图 (Future Roadmap)

* **阶段 1 (核心骨架搭建)**：完成多账号浏览器 Context 隔离、扫码登录凭证留存及基本发布流水线核心实现（当前状态已完成）。
* **阶段 2 (云端 Selector 同步)**：为了解决平台改版选择器易失效问题，设计自研的云端 Element 选择器分发组件，适配器动态从后端接口拉取选择器，实现热更新。
* **阶段 3 (AI 内容深度集成)**：开发内置的高性能编辑器，原生集成 DeepSeek/OpenAI 流式对话与本地 RAG 知识库，支持基于历史爆款文章的 AI 二次创作与优化。
* **阶段 4 (多模态数据大盘)**：开发数据爬取器，定时静默登录各个平台爬取已发文章的点赞量、阅读量、评论量和收益明细，提供统一的多维度跨平台统计图表。
