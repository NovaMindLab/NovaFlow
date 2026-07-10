# ⚡ NovaFlow AI Publisher

[![GitHub license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/NovaMindLab/NovaFlow/pulls)
[![Node version](https://img.shields.io/badge/node-%3E%3D20.0.0-accent.svg)](https://nodejs.org)

**NovaFlow AI Publisher** 是一款专为创作者打造的**企业级多平台 AI 文章创作与自动分发控制台**。它集成了本地智能编辑器、AI 文章结构生成、自动化多平台排版与安全分发管道。支持一键将文章同步至**掘金**、**今日头条**等主流创作者社区与自媒体平台。

---

## ✨ 核心亮点

### 🖥️ 1. Standalone App Mode 独立客户端体验
* 摆脱传统网页多开的繁琐，NovaFlow 运行于 Chromium 的**独立应用模式 (App Mode)** 下，无浏览器地址栏、无标签页及插件栏，呈现原生级桌面软件的高雅界面。
* 具有**响应式全屏自适应**和多功能控制台（写文章/预览、账号状态管理、守护进程实时日志）。

### 👤 2. 安全的多账号 Cookie 会话管理
* 采用本地安全机制，登录凭证与会话 Cookies 均通过 **AES-256 算法进行本地加密**，妥善存储于本地 SQLite 数据库中。
* 敏感配置文件（`.env`）及本地数据库已设置 Git 级自动过滤，保障您的账号绝对安全。

### 🛡️ 3. 卓越的“反爬虫风控”绕过与隐蔽伪装
* **指纹掩盖**：基于 `playwright-extra` 与 `puppeteer-extra-plugin-stealth` 混淆底层浏览器指纹，绕过平台对 `navigator.webdriver` 的检测。
* **原生剪贴板粘贴（Clipboard Paste）**：放弃直接修改 DOM 值的传统做法，模拟人类复制系统剪贴板并向富文本编辑器（CodeMirror/头条编辑器）发送 `Ctrl+V` 或 `Cmd+V` 物理粘贴指令，完美规避平台对瞬间文字输入的速度监控。
* **物理轨迹模拟**：在触发分类选择、标签筛选和最终提交按钮前，模拟鼠标的物理滑动悬停（`hover()`）以及 800ms ~ 2000ms 的随机“人类决策迟疑延迟”，让发布轨迹完全符合真实创作者行为。

### 🎨 4. 智能封面生成与优化
* 内置基于模板的自动化封面卡片生成器，支持大模型自动匹配文章标题。
* 智能图片压缩管道，发布前自动压缩至平台规定大小（2MB以内），极速上传。

---

## 🛠️ 支持平台

| 平台 | 自动化覆盖度 | 伪装与安全防护等级 | 关键技术亮点 |
| :--- | :---: | :---: | :--- |
| **今日头条 (Toutiao)** | 100% | 🟢 高安全度 | 手机预览抓取、二次确认自动触发、敏感词自动过滤、多封面选择 |
| **掘金 (Juejin)** | 100% | 🟢 高安全度 | CodeMirror 5 编辑器对接、自适应分类映射、智能标签自动匹配 |

---

## 🚀 快速开始

### 📋 1. 环境准备
确保您的电脑上已安装 [Node.js](https://nodejs.org/) (推荐 v20.x 或更高版本)。

```bash
# 克隆仓库
git clone git@github.com:NovaMindLab/NovaFlow.git
cd NovaFlow

# 安装依赖
npm install
```

### 🔑 2. 配置环境变量
在项目根目录创建 `.env` 文件（或修改本地 `.env`），填入您的 Gemini 大模型 API Key：

```ini
# Gemini API Configuration
GEMINI_API_KEY=您的Gemini_API_密钥

# 运行模式配置
HEADLESS=true
```

### 📦 3. 编译项目
```bash
npm run build
```

### 👤 4. 绑定分发账号
在控制台发布文章前，需要先登录并绑定平台账号以同步会话 Cookie：

```bash
npm run login
```
*根据命令行提示选择平台（如今日头条、掘金），将弹出一个实时的 headful 浏览器窗口，登录完成后，系统会自动拦截、加密并保存您的会话凭证，随后自动关闭窗口。*

### ⚡ 5. 启动控制台
```bash
npm run start
```
启动后，系统将拉起一个高颜值的桌面独立应用控制台：
1. **📝 创作与发布**：左侧浏览历史文章库、右侧实时编辑与一键分发。
2. **👤 账号管理**：查看绑定账号的会话存活状态。
3. **💻 运行日志**：实时监控底层分发机器人的动作与详细日志。

---

## 🤝 姐妹项目推荐

如果您对本地边缘侧 AI 或者是多模态轻量化图像检索感兴趣，推荐关注我们的开源姐妹项目：
* 👉 **[AIShare-Grabber](https://github.com/NovaMindLab/AIShare-Grabber)**：基于 WebRTC + BLE + MobileCLIP 的本地 AI 多模态搜索与抓取工具，快去给它点个 Star 吧！

---

## 📄 开源许可证

本项目基于 [MIT License](LICENSE) 开源。仅供学习与创作者效率提升使用，请合理合规使用，避免发布违规内容。
