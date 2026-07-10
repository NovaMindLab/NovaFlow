import { PlatformAdapter, PublishResult, PlatformMetadata } from '../../core/interfaces/platform.interface';
import { Article } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import { SecurityUtils } from '../../common/security';

/**
 * Human-like random delay between min and max milliseconds.
 * Simulates natural pauses in human interaction to avoid bot detection.
 */
async function humanDelay(page: any, min: number, max: number): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  await page.waitForTimeout(ms);
}

/**
 * Type text character by character with randomized delays to simulate human typing.
 * This is CRITICAL for Toutiao - paste injection triggers their bot detection (code 7050).
 * Only keyboard.type() passes their anti-bot checks.
 */
async function humanType(page: any, text: string, chunkSize = 1): Promise<void> {
  // For very long texts, type in chunks to avoid timeout but still trigger key events
  for (let i = 0; i < text.length; i += chunkSize) {
    const chunk = text.substring(i, i + chunkSize);
    await page.keyboard.type(chunk, { delay: Math.floor(Math.random() * 60) + 20 });
    // Occasional longer pauses simulating thinking
    if (Math.random() < 0.05) {
      await humanDelay(page, 200, 600);
    }
  }
}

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
      
      // Grant clipboard permissions for native pasting
      if (context.grantPermissions) {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      }

      page = await context.newPage();

      // ─── Step 1: Navigate ────────────────────────────────────────────────
      console.log('[ToutiaoAdapter] Navigating to publish page...');
      await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
        waitUntil: 'domcontentloaded',
        timeout: 30000
      }).catch(() => {});

      // Wait for ProseMirror editor to render
      console.log('[ToutiaoAdapter] Waiting for editor to load...');
      await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
      await humanDelay(page, 1500, 2500); // Human pause after page load

      // ─── CRITICAL: Dismiss AI drawer ──────────────────────────────────────
      // The AI assistant panel covers part of the editor. Close it via button or JS.
      console.log('[ToutiaoAdapter] Dismissing AI assistant drawer...');
      try {
        // Try clicking the close (X) button first
        const closeBtn = page.locator('.ai-assistant-drawer .byte-icon-close, .ai-assistant-drawer [class*="close"]').first();
        if (await closeBtn.isVisible({ timeout: 2000 })) {
          await closeBtn.click();
          console.log('[ToutiaoAdapter] AI drawer closed via button.');
        } else {
          throw new Error('no close button');
        }
      } catch {
        // Fallback: hide via JS
        await page.evaluate(() => {
          const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
          const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
          if (mask) mask.style.display = 'none';
          if (drawer) drawer.style.display = 'none';
        });
        console.log('[ToutiaoAdapter] AI drawer hidden via JS.');
      }
      await humanDelay(page, 500, 1000);

      // ─── Step 2: Fill Title ──────────────────────────────────────────────
      // Title is a <textarea>. Use click + keyboard type to simulate human input.
      // NOTE: Direct value assignment triggers bot detection. Must use keyboard events.
      console.log('[ToutiaoAdapter] Filling title...');
      const titleText = article.title.substring(0, 30);
      const titleTextarea = page.locator('textarea[placeholder*="标题"]').first();
      await titleTextarea.waitFor({ state: 'visible', timeout: 5000 });
      await titleTextarea.click();
      await humanDelay(page, 300, 700); // Pause before typing
      // Clear existing content
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      await humanDelay(page, 200, 400);
      // Type title character by character
      await humanType(page, titleText);
      console.log(`[ToutiaoAdapter] Title typed: "${titleText}"`);
      await humanDelay(page, 800, 1500); // Pause after typing title

      // ─── Step 3: Fill Content ────────────────────────────────────────────
      // CRITICAL: We use native OS clipboard pasting (Meta+V / Control+V).
      // Fast keyboard.type() gets flagged by Toutiao's anti-bot speed checks (returns 7050).
      // Synthetic JS ClipboardEvent gets flagged because isTrusted = false.
      // Native paste generates a trusted event and bypasses speed detection.
      console.log('[ToutiaoAdapter] Filling content via native clipboard paste...');
      const content = article.content || article.markdown || '';
      const contentText = content
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/!\[.*?\]\(.*?\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .substring(0, 9000);

      const bodyEditor = page.locator('.ProseMirror[contenteditable="true"]').first();
      await bodyEditor.waitFor({ state: 'visible', timeout: 5000 });
      await bodyEditor.click();
      await humanDelay(page, 400, 800);
      // Clear existing content
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Delete');
      await humanDelay(page, 200, 400);

      // Write text to clipboard via page context
      await page.evaluate((text: string) => navigator.clipboard.writeText(text), contentText);
      await humanDelay(page, 200, 500);
      
      // Trigger native paste
      const isMac = process.platform === 'darwin';
      if (isMac) {
        await page.keyboard.press('Meta+v');
      } else {
        await page.keyboard.press('Control+v');
      }
      console.log(`[ToutiaoAdapter] Content pasted: ${contentText.length} chars`);
      await humanDelay(page, 2500, 3500); // Wait for the editor to render the paste and JS to catch up

      // ─── Step 4: Cover ───────────────────────────────────────────────────
      // Select "无封面" to avoid needing to upload an image.
      // Scroll down so the radio options become visible, then click the span text.
      console.log('[ToutiaoAdapter] Setting cover to 无封面...');
      try {
        await page.evaluate(() => window.scrollTo(0, 600));
        await humanDelay(page, 500, 1000);

        const noCoverSpan = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
        await noCoverSpan.waitFor({ state: 'visible', timeout: 5000 });
        await noCoverSpan.click({ force: true });
        console.log('[ToutiaoAdapter] Selected 无封面 successfully.');
      } catch (err: any) {
        console.warn('[ToutiaoAdapter] Cover selection failed, skipping:', err.message);
      }
      await humanDelay(page, 800, 1500);

      // ─── Step 5: Wait for auto-save to succeed ───────────────────────────
      // After typing, Toutiao auto-saves the draft. We MUST wait for it to
      // succeed before clicking publish. The footer shows "草稿保存中..." then
      // "草稿已保存" or similar when done.
      console.log('[ToutiaoAdapter] Waiting for auto-save to complete...');
      let autoSaveOk = false;
      for (let attempt = 0; attempt < 15; attempt++) {
        const saveText: string = await page.evaluate(() => {
          const span = document.querySelector('.footer-tip-save') as HTMLElement;
          return span ? span.innerText || span.textContent || '' : '';
        });
        if (saveText.includes('已保存') || saveText.includes('已自动保存') || saveText === '') {
          console.log(`[ToutiaoAdapter] Auto-save status OK: "${saveText}"`);
          autoSaveOk = true;
          break;
        }
        console.log(`[ToutiaoAdapter] Auto-save pending (attempt ${attempt + 1}): "${saveText}"`);
        await humanDelay(page, 2000, 3000);
      }
      if (!autoSaveOk) {
        console.warn('[ToutiaoAdapter] Auto-save did not confirm success, proceeding anyway...');
      }
      await humanDelay(page, 1000, 2000); // Extra pause before clicking publish

      // ─── Step 6: Listen for network publish response ─────────────────────
      // Set up response interceptor BEFORE clicking publish
      let publishResponseOk = false;
      let publishErrorMsg = '';
      page.on('response', async (res: any) => {
        if (res.url().includes('/mp/agw/article/publish') && res.request().method() === 'POST') {
          try {
            const text = await res.text();
            console.log(`[ToutiaoAdapter] Network publish response: ${res.status()}, Body: ${text.substring(0, 300)}`);
            const body = JSON.parse(text);
            // code=0 or err_no=0 means success
            if (body.code === 0 || body.err_no === 0) {
              publishResponseOk = true;
              console.log('[ToutiaoAdapter] Publish API returned SUCCESS (code=0).');
            } else {
              publishErrorMsg = body.message || body.reason || 'backend validation failed';
              console.warn(`[ToutiaoAdapter] Publish API returned error: ${publishErrorMsg}`);
            }
          } catch (err: any) {
            console.warn('[ToutiaoAdapter] Failed to parse publish response:', err.message);
          }
        }
      });

      // ─── Step 7: Click Publish button ────────────────────────────────────
      // Confirmed buttons from flow analysis:
      //   "确认发布" → .publish-btn-last (primary button)
      //   "预览"     → .publish-btn (secondary button)
      // Note: sometimes it says "预览并发布", which opens a preview modal, and we MUST click "确认发布" afterwards!
      console.log('[ToutiaoAdapter] Clicking publish button...');

      // Human-like: move mouse over the button area before clicking
      await humanDelay(page, 500, 1200);

      let publishClicked = false;
      try {
        // Target "确认发布" or "预览并发布" or any primary publish button
        const publishBtn = page.locator('button.publish-btn-last').first();
        await publishBtn.waitFor({ state: 'visible', timeout: 5000 });
        await publishBtn.hover(); // Move mouse over button first (human-like)
        await humanDelay(page, 200, 500);
        await publishBtn.click({ force: true });
        publishClicked = true;
        console.log('[ToutiaoAdapter] Primary Publish button clicked.');

        // Wait to see if a second "确认发布" button appears (e.g. at the bottom of the screen after preview mode)
        await humanDelay(page, 1500, 2500);
        try {
          const confirmBtn = page.locator('button', { hasText: '确认发布' }).last();
          await confirmBtn.waitFor({ state: 'visible', timeout: 5000 });
          console.log('[ToutiaoAdapter] Second "确认发布" button detected! Clicking it...');
          await confirmBtn.hover();
          await humanDelay(page, 200, 500);
          await confirmBtn.click({ force: true });
          console.log('[ToutiaoAdapter] Second "确认发布" button clicked.');
        } catch {
          console.log('[ToutiaoAdapter] No second "确认发布" button appeared.');
        }
      } catch (clickErr: any) {
        console.warn('[ToutiaoAdapter] Primary button click failed, trying fallbacks:', clickErr.message);
        // Fallback: try other selectors
        const selectors = ['button:has-text("确认发布")', 'button:has-text("发布")', '.publish-btn-last'];
        for (const sel of selectors) {
          try {
            const btn = page.locator(sel).last();
            if (await btn.isVisible({ timeout: 2000 })) {
              await btn.hover();
              await humanDelay(page, 200, 400);
              await btn.click({ force: true });
              publishClicked = true;
              console.log(`[ToutiaoAdapter] Publish button clicked via: ${sel}`);
              break;
            }
          } catch { /* try next */ }
        }
        // Last resort: JS click
        if (!publishClicked) {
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
      }

      if (!publishClicked) {
        throw new Error('Could not find or click publish button.');
      }

      // Wait for the publish response and any page transitions
      await humanDelay(page, 4000, 6000);

      // ─── Step 8: Detect result ────────────────────────────────────────────
      console.log('[ToutiaoAdapter] Detecting publish result...');

      // Primary check: network response code
      if (publishResponseOk) {
        console.log('[ToutiaoAdapter] Publish confirmed successful via network response!');
        return { success: true, publishUrl: page.url(), timestamp: new Date() };
      }

      if (publishErrorMsg) {
        throw new Error(`Toutiao validation failed: ${publishErrorMsg}`);
      }

      // Secondary check: toast message
      const toastText: string = await page.evaluate(() => {
        const selectors = [
          '.byte-message-success',
          '.byte-message-error',
          '[class*="message-success"]',
          '[class*="toast"]'
        ];
        for (const sel of selectors) {
          const el = document.querySelector(sel) as HTMLElement;
          if (el && el.textContent?.trim()) return el.textContent.trim().substring(0, 100);
        }
        return '';
      });

      if (toastText.includes('成功') || toastText.includes('提交')) {
        console.log(`[ToutiaoAdapter] Publish confirmed via toast: "${toastText}"`);
        return { success: true, publishUrl: page.url(), timestamp: new Date() };
      }

      if (toastText.includes('失败') || toastText.includes('错误')) {
        throw new Error(`Toutiao toast error: ${toastText}`);
      }

      // Tertiary: URL change check
      const currentUrl = page.url();
      if (!currentUrl.includes('/graphic/publish')) {
        console.log(`[ToutiaoAdapter] Page navigated to: ${currentUrl}`);
        return { success: true, publishUrl: currentUrl, timestamp: new Date() };
      }

      // If we get here, we are unsure of the result
      throw new Error('Publish result uncertain. Page still on publish URL. Manual verification required.');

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
