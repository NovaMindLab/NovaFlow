import { PlatformAdapter, PublishResult, PlatformMetadata } from '../../core/interfaces/platform.interface';
import { Article } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';

export class JuejinPlatformAdapter implements PlatformAdapter {
  platformId = 'juejin';
  private browserManager: BrowserManager;

  constructor(browserManager: BrowserManager) {
    this.browserManager = browserManager;
  }

  getMetadata(): PlatformMetadata {
    return {
      supportMarkdown: true,
      supportHtml: false,
      maxTitleLength: 100,
      maxContentLength: 20000,
      allowedTagsCount: 3
    };
  }

  async publish(article: Article, account: Account, options?: Record<string, any>): Promise<PublishResult> {
    console.log(`[JuejinAdapter] Launching publication for account ${account.username}...`);
    
    let context;
    let page;
    try {
      context = await this.browserManager.getContext(account.id);
      page = await context.newPage();

      // 1. Navigate to Juejin Draft Editor
      await page.goto('https://juejin.cn/editor/drafts/new', { waitUntil: 'networkidle' });

      // 2. Fill Title
      console.log('[JuejinAdapter] Filling title...');
      await page.fill('.title-input', article.title);
      await page.waitForTimeout(500);

      // 3. Fill Content (Juejin uses a Markdown editor, we paste or type content)
      console.log('[JuejinAdapter] Filling content...');
      // Usually, we can focus the editor and paste the text to avoid slow type simulation
      const editorSelector = '.bytemd-editor textarea';
      await page.focus(editorSelector);
      await page.fill(editorSelector, article.markdown || article.content);
      await page.waitForTimeout(1000);

      // 4. Click the publish/submit panel button (usually opens a floating configuration modal)
      console.log('[JuejinAdapter] Opening publish settings panel...');
      await page.click('.publish-popup-btn');
      await page.waitForSelector('.publish-settings-panel', { state: 'visible', timeout: 5000 });

      // 5. Select Category (e.g. Frontend, Backend, etc. - we select the first one for demonstration)
      console.log('[JuejinAdapter] Configuring category...');
      await page.click('.category-list .item:first-child');

      // 6. Fill Tags
      console.log('[JuejinAdapter] Configuring tags...');
      if (article.tags && article.tags.length > 0) {
        // Juejin has a tag selector input
        const tagInputSelector = '.tag-input input';
        await page.focus(tagInputSelector);
        for (const tag of article.tags.slice(0, 3)) { // Max 3 tags
          await page.fill(tagInputSelector, tag);
          await page.keyboard.press('Enter');
          await page.waitForTimeout(500);
        }
      }

      // 7. Click confirm publish button in the modal panel
      console.log('[JuejinAdapter] Clicking final publish confirm button...');
      await page.click('.panel-btn-group .confirm-btn');

      // 8. Wait for successful publish navigation or modal confirmation
      console.log('[JuejinAdapter] Waiting for success redirection...');
      // Usually Juejin redirects to the article list or shows a success page / link
      await page.waitForURL(/juejin\.cn\/post\/\d+/, { timeout: 15000 });
      const publishUrl = page.url();
      const match = publishUrl.match(/post\/(\d+)/);
      const externalId = match ? match[1] : undefined;

      console.log(`[JuejinAdapter] Article successfully published to Juejin. URL: ${publishUrl}`);

      return {
        success: true,
        publishUrl,
        externalId,
        timestamp: new Date()
      };

    } catch (error: any) {
      console.error('[JuejinAdapter] Automation failed:', error);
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
