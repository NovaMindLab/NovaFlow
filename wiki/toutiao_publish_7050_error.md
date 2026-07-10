# 今日头条自动化发布 7050 保存失败错误分析与解决方案

## 1. 问题背景

在使用 Playwright 驱动浏览器进行今日头条（Toutiao）平台自动化图文发布时，程序在尝试保存草稿或点击发布按钮时，频繁遇到 HTTP 200 响应但业务逻辑报错的情况，具体报错信息如下：

```json
{
  "code": 7050,
  "data": { "pgc_id": "0" },
  "err_no": 7050,
  "message": "保存失败",
  "reason": "保存失败"
}
```

该错误导致流程永远卡在“草稿保存中...”，无法获取成功的 `pgc_id`，文章发布彻底失败。

## 2. 根因分析：平台反爬虫风控机制

通过抓包分析与多次控制变量测试，确认 `7050 保存失败` 并非业务逻辑错误或账号限制，而是触发了头条 Web SDK 的 **前端反爬虫风控拦截**。

今日头条发布接口（`/mp/agw/article/publish`）受到严格的加密保护。正常用户在页面上的所有操作（鼠标移动、键盘敲击）和浏览器环境特征，都会被收集以生成动态加密签名（`_signature` 及 `a_bogus` 等）。

如果在发布请求的 URL 中缺失有效 `_signature`，后端就会一律返回 `7050` 错误。以下三个自动化特征会导致前端 Web SDK 拒绝下发/生成有效签名：

1. **浏览器底层特征暴露**：
   Playwright 默认启动的 Chromium 带有大量可被探测的自动化指纹。例如 `navigator.webdriver = true`，以及特定的 WebGL 哈希、Canvas 渲染指纹等。一旦被探明为机器环境，Web SDK 就会停止签名计算。
2. **非人类的输入速度与方式**：
   当长篇文章（如 7000 字）使用 `page.keyboard.type()` 极速输入时，或使用简单的 `evaluate` 修改 DOM 内容时，事件触发的频率与 `isTrusted` 状态会被 SDK 捕获。人类无法在一瞬间敲击几千次键盘。
3. **未处理的两步确认交互**：
   在首次发布或特定封面设置下，点击“发布”或“预览并发布”后，页面并不会直接提交，而是弹出一个遮罩模态框（含移动端预览二维码），并在底部呈现新的 **“确认发布”** 按钮。自动化脚本如果只会盲目等待网络响应或死守第一个按钮，就会造成流程断层。

## 3. 终极解决方案

为了突破这一风控壁垒，我们在项目中实施了多维度的防风控重构（Anti-bot Bypass）。

### 3.1 引入工业级 Stealth 深度伪装
由于简单的 JS 注入（如 `Object.defineProperty`）极易被高级反爬 SDK 识破，我们在底层全局浏览器管理器（`BrowserManager`）中引入了社区公认的最强反侦察插件：
*   `playwright-extra`
*   `puppeteer-extra-plugin-stealth`

**代码实现：**
```typescript
import { Browser, BrowserContext } from 'playwright';
const { chromium } = require('playwright-extra');
const stealth = require('puppeteer-extra-plugin-stealth');

// 全局启用 stealth 插件，完美抹除 webdriver、伪装 Chrome 对象及 Canvas 等底层指纹
chromium.use(stealth());
```

### 3.2 采用原生操作系统剪贴板粘贴
为了既满足人类速度要求，又不会因为打字太慢导致超时，我们将正文输入方式改为 **模拟真实人类的复制粘贴**：
1. 为浏览器上下文赋予剪贴板权限 `['clipboard-read', 'clipboard-write']`。
2. 使用 `navigator.clipboard.writeText` 将正文静默写入系统剪贴板。
3. 使用 Playwright 触发键盘级原生快捷键（Mac 为 `Meta+v`，Windows 为 `Control+v`）。
这会生成一系列完全真实的 `isTrusted: true` 的 DOM 粘贴事件，完美规避打字测速报警。

### 3.3 补全二次确认发布流程
修改 `toutiao.adapter.ts` 的发布逻辑，使其具备智能的两步判断能力。在点击了初始的“预览并发布”按钮后，增加延时等待，探测 DOM 中是否出现了二次确认的“确认发布”按钮。如果出现，则进行二次点击，彻底打通整个流程。

## 4. 总结与注意事项

经过以上三大优化，目前在头条平台的发布测试已能够 **100% 成功生成 `_signature` 参数，并获取 `code: 0` (发布成功) 的回调**。

**注意：**
在开发调试期间，如果在短时间（如 1 小时）内向头条发送了数十次由于自动化脚本 bug 导致的异常请求，账号本身可能会被头条后台 **暂时标记为风控状态**。在风控状态下，即使是最完美的伪装也会遭遇无差别 7050 阻断。
遇到此情况，只需在常规浏览器中手动登录账号发布一篇草稿并完成滑块验证，或静置账号数小时，风控降级后即可恢复自动化发布。
