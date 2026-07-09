import { PlatformAdapter, PublishResult, PlatformMetadata } from '../../core/interfaces/platform.interface';
import { Article } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import { SecurityUtils } from '../../common/security';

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
    let page: any;
    try {
      let cookies: any[] = [];
      if (account.cookies) {
        try {
          const securityUtils = new SecurityUtils();
          const decrypted = securityUtils.decrypt(account.cookies);
          cookies = JSON.parse(decrypted);
        } catch (err) {
          console.error('[ToutiaoAdapter] Error decrypting cookies:', err);
        }
      }

      context = await this.browserManager.getContext(account.id, { cookies });
      page = await context.newPage();

      // ─── Step 1: Navigate ────────────────────────────────────────────────
      console.log('[ToutiaoAdapter] Navigating to publish page...');
      await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
        waitUntil: 'domcontentloaded',
        timeout: 25000
      }).catch(() => {});

      // Wait for ProseMirror editor to render
      console.log('[ToutiaoAdapter] Waiting for editor to load...');
      await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
      await page.waitForTimeout(800);

      // ─── CRITICAL: Dismiss AI drawer BEFORE any fill operations ──────────
      // The .byte-drawer-mask overlay covers the entire editor and intercepts
      // ALL pointer events. Must hide it via JS before we can interact with editors.
      console.log('[ToutiaoAdapter] Dismissing AI assistant drawer...');
      const drawerHidden = await page.evaluate(() => {
        const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
        const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
        if (mask) mask.style.display = 'none';
        if (drawer) drawer.style.display = 'none';
        return !!(mask || drawer);
      });
      console.log(`[ToutiaoAdapter] AI drawer hidden: ${drawerHidden}`);
      await page.waitForTimeout(200);

      // ─── Step 2: Fill Title ──────────────────────────────────────────────
      // Title is a standard <textarea> element with placeholder containing "标题".
      console.log('[ToutiaoAdapter] Filling title...');
      const titleText = article.title.substring(0, 30);
      try {
        const titleTextarea = page.locator('textarea[placeholder*="标题"]').first();
        await titleTextarea.waitFor({ state: 'visible', timeout: 5000 });
        await titleTextarea.click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Delete');
        await page.keyboard.type(titleText);
        console.log(`[ToutiaoAdapter] Title typed: "${titleText}"`);
      } catch (err: any) {
        console.warn('[ToutiaoAdapter] Title fill error, trying JS fallback:', err.message);
        await page.evaluate((text: string) => {
          const textarea = document.querySelector('textarea[placeholder*="标题"]') as HTMLTextAreaElement;
          if (textarea) {
            textarea.value = text;
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
            textarea.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }, titleText);
      }
      await page.waitForTimeout(400);

      // ─── Step 3: Fill Content ────────────────────────────────────────────
      // Body editor is the single .ProseMirror element on the page.
      // Use ClipboardEvent + DataTransfer paste to update ProseMirror's document model.
      console.log('[ToutiaoAdapter] Filling content via paste event...');
      const content = article.content || article.markdown || '';
      const contentText = content
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/!\[.*?\]\(.*?\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .substring(0, 9000);

      try {
        const bodyEditor = page.locator('.ProseMirror[contenteditable="true"]').first();
        await bodyEditor.waitFor({ state: 'visible', timeout: 5000 });
        await bodyEditor.click();
        await page.keyboard.press('Control+a');
        await page.keyboard.press('Delete');
        await page.waitForTimeout(150);

        // Dispatch ClipboardEvent — ProseMirror listens to 'paste' and parses the DataTransfer
        const pasteDone = await page.evaluate((text: string) => {
          const bodyEl = document.querySelector('.ProseMirror[contenteditable="true"]') as HTMLElement;
          if (!bodyEl) return false;
          bodyEl.focus();
          const dt = new DataTransfer();
          dt.setData('text/plain', text);
          dt.setData('text/html', `<p>${text.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br/>')}</p>`);
          bodyEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          return true;
        }, contentText);

        console.log(`[ToutiaoAdapter] Content paste dispatched: ${pasteDone}, chars: ${contentText.length}`);
      } catch (err: any) {
        console.warn('[ToutiaoAdapter] Content paste failed:', err.message);
      }
      await page.waitForTimeout(800);

      // ─── Step 4: Cover ───────────────────────────────────────────────────
      // Select "无封面" to avoid needing to upload an image.
      // Scroll down first so the radio options are visible, then click the visible span.
      console.log('[ToutiaoAdapter] Setting cover to 无封面...');
      try {
        await page.evaluate(() => window.scrollTo(0, 800));
        await page.waitForTimeout(300);

        const noCoverSpan = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
        await noCoverSpan.click({ force: true });
        console.log('[ToutiaoAdapter] Selected 无封面 successfully.');
      } catch (err: any) {
        console.warn('[ToutiaoAdapter] Cover selection failed, skipping:', err.message);
      }
      await page.waitForTimeout(300);

      // Listen for network publish response as the ultimate success detection
      let publishResponseOk = false;
      let publishErrorMsg = '';
      page.on('response', async (res: any) => {
        if (res.url().includes('/mp/agw/article/publish') && res.request().method() === 'POST') {
          try {
            const text = await res.text();
            console.log(`[ToutiaoAdapter] Network publish response: ${res.status()}, Body: ${text}`);
            const body = JSON.parse(text);
            if (body.code === 0 || body.err_no === 0 || body.message === 'success') {
              publishResponseOk = true;
            } else {
              publishErrorMsg = body.message || body.reason || 'backend validation failed';
            }
          } catch (err: any) {
            console.warn('[ToutiaoAdapter] Failed to parse publish response body:', err.message);
          }
        }
      });

      // ─── Step 5: Click Publish button ────────────────────────────────────
      // Button class confirmed from error log: "publish-btn publish-btn-last"
      // Use JS .click() to bypass any remaining overlay interception
      console.log('[ToutiaoAdapter] Clicking publish button...');
      let publishClicked = false;
      try {
        const publishBtn = page.locator('button.publish-btn-last, button.publish-btn, button:has-text("预览并发布"), button:has-text("发布")').last();
        await publishBtn.waitFor({ state: 'visible', timeout: 5000 });
        await publishBtn.click({ force: true });
        publishClicked = true;
        console.log('[ToutiaoAdapter] Publish button clicked via Playwright locator (trusted event).');
      } catch (clickErr: any) {
        console.warn('[ToutiaoAdapter] Playwright click failed, trying JS fallback:', clickErr.message);
        const sel = await page.evaluate(() => {
          const selectors = ['.publish-btn-last', '.publish-btn', 'button.byte-btn-primary'];
          for (const s of selectors) {
            const btn = document.querySelector(s) as HTMLElement;
            if (btn) { btn.click(); return s; }
          }
          return null;
        });
        if (sel) {
          publishClicked = true;
          console.log(`[ToutiaoAdapter] Publish button JS-clicked: ${sel}`);
        }
      }

      if (!publishClicked) {
        throw new Error('Could not find publish button.');
      }

      await page.waitForTimeout(4000);

      // ─── Step 6: Detect result ────────────────────────────────────────────
      console.log('[ToutiaoAdapter] Detecting publish result...');

      // If the network response was OK, it's a success
      if (publishResponseOk) {
        console.log('[ToutiaoAdapter] Publish confirmed successful via network response!');
        return { success: true, publishUrl: page.url(), timestamp: new Date() };
      }

      if (publishErrorMsg) {
        console.error(`[ToutiaoAdapter] Publish failed with backend error: ${publishErrorMsg}`);
        throw new Error(`Toutiao validation failed: ${publishErrorMsg}`);
      }

      // Check for validation errors
      const errorMsg: string = await page.evaluate(() => {
        const selectors = ['.publish-error', '.tips-error', '[class*="error-msg"]', '.byte-message-error'];
        for (const sel of selectors) {
          const el = document.querySelector(sel) as HTMLElement;
          if (el && window.getComputedStyle(el).display !== 'none' && el.textContent?.trim()) {
            return el.textContent.trim().substring(0, 100);
          }
        }
        return '';
      });
      if (errorMsg) {
        console.error(`[ToutiaoAdapter] Publish error: ${errorMsg}`);
        throw new Error(`Toutiao validation failed: ${errorMsg}`);
      }

      // Wait for redirect to articles list or success page
      let publishUrl = '';
      try {
        await page.waitForURL(
          /mp\.toutiao\.com\/profile_v4\/(graphic\/articles|content\/manage|graphic\/published)/,
          { timeout: 10000 }
        );
        publishUrl = page.url();
      } catch {
        const currentUrl = page.url();
        // Check if URL has changed from the publish page
        if (!currentUrl.includes('/graphic/publish')) {
          publishUrl = currentUrl;
          console.log(`[ToutiaoAdapter] URL left publish page: ${currentUrl}`);
        } else {
          // Check for success dialog
          const successText: string = await page.evaluate(() => {
            const el = document.querySelector('[class*="success"], .byte-modal, [class*="dialog"]') as HTMLElement;
            return el ? el.textContent?.trim().substring(0, 80) ?? '' : '';
          });
          if (successText.includes('成功') || successText.includes('发布') || publishResponseOk) {
            publishUrl = currentUrl;
          } else {
            throw new Error(`Still on publish page after click. May have failed.`);
          }
        }
      }

      console.log(`[ToutiaoAdapter] Published! URL: ${publishUrl}`);
      return { success: true, publishUrl, timestamp: new Date() };

    } catch (error: any) {
      console.error('[ToutiaoAdapter] Automation failed:', error.message);
      return {
        success: false,
        errorMessage: error.message || 'Playwright automation crashed.',
        timestamp: new Date()
      };
    } finally {
      if (page) await page.close().catch(() => {});
    }
  }
}
