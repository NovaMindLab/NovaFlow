import { PlatformAdapter, PublishResult, PlatformMetadata } from '../../core/interfaces/platform.interface';
import { Article } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';

export class ToutiaoPlatformAdapter implements PlatformAdapter {
  platformId = 'toutiao';
  private browserManager: BrowserManager;

  constructor(browserManager: BrowserManager) {
    this.browserManager = browserManager;
  }

  getMetadata(): PlatformMetadata {
    return {
      supportMarkdown: false,
      supportHtml: true,
      maxTitleLength: 30,
      maxContentLength: 10000,
      allowedTagsCount: 5
    };
  }

  async publish(article: Article, account: Account, options?: Record<string, any>): Promise<PublishResult> {
    console.log(`[ToutiaoAdapter] Launching publication for account ${account.username}...`);
    
    let context;
    let page;
    try {
      context = await this.browserManager.getContext(account.id);
      page = await context.newPage();

      // 1. Navigate to Toutiao Creator Center (mp.toutiao.com)
      await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', { waitUntil: 'networkidle' });

      // 2. Fill Title
      console.log('[ToutiaoAdapter] Filling title...');
      const titleInput = 'input[placeholder*="标题"]';
      await page.waitForSelector(titleInput, { timeout: 10000 });
      await page.fill(titleInput, article.title.substring(0, 30)); // Toutiao max title length is typically 30

      // 3. Fill Content (Toutiao uses a Rich Text Editor, e.g. ProseMirror/Draft.js)
      console.log('[ToutiaoAdapter] Filling rich-text body content...');
      const editorSelector = '.ProseMirror, [contenteditable="true"]';
      await page.focus(editorSelector);
      
      // Inject content directly to avoid character-by-character typing delay
      const htmlContent = article.html || `<p>${article.content.replace(/\n/g, '</p><p>')}</p>`;
      await page.evaluate(({ selector, html }) => {
        const editor = document.querySelector(selector);
        if (editor) {
          editor.innerHTML = html;
        }
      }, { selector: editorSelector, html: htmlContent });
      await page.waitForTimeout(1000);

      // 4. Handle Cover
      console.log('[ToutiaoAdapter] Setting cover settings...');
      // Click "Single Image Cover" or "Auto Cover"
      const autoCoverRadio = 'text="自动"';
      if (await page.$(autoCoverRadio)) {
        await page.click(autoCoverRadio);
      }

      // 5. Submit Publish Button
      console.log('[ToutiaoAdapter] Clicking publish button...');
      const publishBtn = 'button:has-text("发布"), .publish-btn';
      await page.click(publishBtn);

      // 6. Wait for redirect to content list indicating success
      console.log('[ToutiaoAdapter] Waiting for redirection to content list...');
      await page.waitForURL(/mp\.toutiao\.com\/profile_v4\/graphic\/articles/, { timeout: 15000 });
      
      const currentUrl = page.url();
      console.log(`[ToutiaoAdapter] Successfully published to Toutiao. Dashboard URL: ${currentUrl}`);

      return {
        success: true,
        publishUrl: currentUrl,
        timestamp: new Date()
      };

    } catch (error: any) {
      console.error('[ToutiaoAdapter] Automation failed:', error);
      return {
        success: false,
        errorMessage: error.message || 'Playwright automation crashed or timed out.',
        timestamp: new Date()
      };
    } finally {
      if (page) {
        await page.close().catch(() => {});
      }
    }
  }
}
