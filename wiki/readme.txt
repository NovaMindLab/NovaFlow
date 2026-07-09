# Role

你是一名拥有 15 年经验的架构师，精通 Electron、Node.js、TypeScript、Playwright、Chrome DevTools Protocol、浏览器自动化、多账号管理、任务调度和桌面应用开发。

请帮我设计一个商业级的 **AI 内容发布平台（AI Publisher）**，要求能够支持多个内容平台的账号管理、自动发布、草稿管理、任务调度和发布统计。

---

# 项目背景

这是一个 Electron 桌面软件。

定位：

> AI 生成内容 + 多平台内容管理 + 一键发布 + 数据统计。

目标用户：

* 自媒体作者
* 企业运营
* SEO 团队
* 内容营销团队
* 独立开发者

要求能够长期维护，并且方便新增平台。

---

# 功能需求

## 一、平台管理

支持插件化接入平台，例如：

* 今日头条
* 百家号
* 微信公众号
* 知乎
* CSDN
* 掘金
* 简书
* 博客园
* 腾讯云开发者社区
* 阿里云开发者社区
* SegmentFault
* Medium
* WordPress
* Ghost

以后新增平台时，希望只增加一个 Platform Adapter 即可。

请设计：

* Platform Interface
* Adapter Pattern
* Plugin Architecture

---

## 二、账号管理

要求支持：

一个平台多个账号

例如：

今日头条

* 账号A
* 账号B
* 账号C

知乎

* 账号A
* 账号B

每个账号都需要：

* 登录状态
* 昵称
* Avatar
* 是否过期
* 最后登录时间
* Profile 路径

不要保存账号密码。

---

## 三、登录系统

希望使用浏览器 Profile 保存登录状态。

例如：

profiles/

```
toutiao/

    user1/

    user2/

zhihu/

    user1/
```

Electron 或 Playwright 都可以。

要求：

* 用户扫码登录
* 自动保存 Cookie
* LocalStorage
* IndexedDB
* Session
* Cache

以后启动能够自动恢复。

设计 LoginManager。

包括：

* createProfile()
* launchProfile()
* detectLogin()
* relogin()
* removeProfile()

说明如何检测登录状态。

说明 Cookie 失效怎么办。

---

## 四、浏览器管理

设计 BrowserManager。

要求：

* 每个平台一个 Browser Context
* 支持多个账号同时在线
* Browser Pool
* Context Pool
* 自动释放资源
* Crash Recovery

---

## 五、文章管理

Article Model

包括：

* title
* subtitle
* content
* markdown
* html
* tags
* cover
* images
* aiGenerated
* publishStatus

支持：

Markdown

HTML

富文本

---

## 六、AI

支持：

DeepSeek

OpenAI

Gemini

Claude

本地模型

统一：

AI Provider Interface

要求：

generate()

rewrite()

translate()

summary()

seoOptimize()

titleGenerate()

---

## 七、图片

支持：

AI 图片

本地图片

自动上传平台

自动压缩

自动裁剪

自动生成封面

---

## 八、发布流程

请设计：

Publish Pipeline

例如：

AI生成

↓

审核

↓

SEO优化

↓

敏感词检测

↓

生成封面

↓

上传图片

↓

填写标题

↓

填写正文

↓

填写标签

↓

发布

↓

保存日志

↓

统计结果

每一步可以失败重试。

---

## 九、任务系统

设计：

Scheduler

Queue

Worker

支持：

立即发布

定时发布

批量发布

失败重试

暂停

恢复

取消

优先级

并发控制

---

## 十、数据库

推荐 SQLite。

设计完整 ER 图。

包括：

Account

Article

Platform

PublishTask

PublishLog

Image

Draft

Tag

AIHistory

---

## 十一、架构

请设计：

Clean Architecture

DDD

Repository Pattern

Service Layer

EventBus

DI

Plugin

Adapter

Factory

Command

Strategy

State Machine

Observer

说明每一层职责。

---

## 十二、目录结构

请设计整个项目目录。

例如：

src/

core/

modules/

platforms/

browser/

database/

ai/

publish/

scheduler/

ui/

common/

要求适合长期维护。

---

## 十三、接口设计

请给出 TypeScript Interface：

Platform

Publisher

LoginManager

BrowserManager

Scheduler

ArticleRepository

AIProvider

ImageUploader

要求全部 Interface 都写出来。

---

## 十四、状态机

请设计：

文章发布状态机

例如：

Draft

↓

Review

↓

Ready

↓

Publishing

↓

Published

↓

Failed

↓

Retry

↓

Published

画状态图。

---

## 十五、异常恢复

设计：

浏览器崩溃

Cookie 失效

网络断开

平台改版

发布失败

图片上传失败

验证码出现

任务恢复

程序重启恢复

数据库恢复

---

## 十六、安全

要求：

不要保存密码。

Profile 隔离。

账号隔离。

日志脱敏。

本地数据库加密。

敏感信息加密。

---

## 十七、最终输出

请输出一份企业级系统设计文档，包括：

1. 总体架构图
2. 模块图
3. 登录流程图
4. 发布流程图
5. 数据流图
6. 类图
7. 数据库 ER 图
8. TypeScript Interface
9. 目录结构
10. 状态机
11. 核心代码示例
12. 可扩展性设计
13. 性能优化建议
14. 风险分析
15. 后续迭代路线图

要求输出质量达到高级架构设计文档的水平，代码示例使用 TypeScript，并充分考虑可维护性、可扩展性和长期演进。
