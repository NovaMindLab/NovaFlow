import { PlatformAdapter, PublishResult, PlatformMetadata } from '../../core/interfaces/platform.interface';
import { Article } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import { SecurityUtils } from '../../common/security';

async function humanDelay(page: any, min: number, max: number): Promise<void> {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  await page.waitForTimeout(delay);
}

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
    let page: any;
    try {
      let cookies: any[] = [];
      if (account.cookies) {
        try {
          const securityUtils = new SecurityUtils();
          const decrypted = securityUtils.decrypt(account.cookies);
          cookies = JSON.parse(decrypted);
        } catch (err) {
          console.error('[JuejinAdapter] Error decrypting cookies:', err);
        }
      }

      context = await this.browserManager.getContext(account.id, { cookies });
      
      // Grant clipboard permissions for native pasting
      if (context.grantPermissions) {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
      }
      
      page = await context.newPage();

      // ─── Step 1: Navigate ────────────────────────────────────────────────
      console.log('[JuejinAdapter] Navigating to editor...');
      await page.goto('https://juejin.cn/editor/drafts/new', {
        waitUntil: 'domcontentloaded',
        timeout: 25000
      }).catch(() => {});

      // Wait for CodeMirror 5 editor to be ready
      await page.waitForSelector('.CodeMirror', { state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1000);

      const isMac = process.platform === 'darwin';
      const modifier = isMac ? 'Meta' : 'Control';

      // ─── Step 2: Fill Title via Clipboard ────────────────────────────────
      console.log('[JuejinAdapter] Filling title via native paste...');
      await page.click('input.title-input');
      await page.waitForTimeout(300);
      
      // Select all and clear
      await page.keyboard.press(`${modifier}+a`);
      await page.keyboard.press('Backspace');
      
      await page.evaluate((txt: string) => navigator.clipboard.writeText(txt), article.title);
      await page.keyboard.press(`${modifier}+v`);
      await page.waitForTimeout(600);

      // ─── Step 3: Fill Content via Clipboard ──────────────────────────────
      console.log('[JuejinAdapter] Filling content into CodeMirror 5 editor via native paste...');
      const content = article.markdown || article.content || '';
      
      await page.click('.CodeMirror');
      await page.waitForTimeout(300);
      
      await page.evaluate((txt: string) => navigator.clipboard.writeText(txt), content);
      await page.keyboard.press(`${modifier}+v`);
      
      await page.waitForTimeout(1200);

      // ─── Step 4: Open publish panel ──────────────────────────────────────
      console.log('[JuejinAdapter] Opening publish settings panel...');
      const publishBtn = page.locator('button.xitu-btn:not(.btn-drafts)').first();
      await publishBtn.waitFor({ state: 'visible', timeout: 8000 });
      await publishBtn.click();

      // Wait for the panel to become active
      await page.waitForSelector('.publish-popup.active', { state: 'visible', timeout: 8000 });
      await page.waitForTimeout(600);

      // ─── Step 5: Wait for confirm button ────────────────────────────────
      console.log('[JuejinAdapter] Waiting for publish modal...');
      const confirmBtn = page.locator('.publish-popup.active button.ui-btn.btn.primary.medium.default:not(.add-btn)').first();
      await confirmBtn.waitFor({ state: 'visible', timeout: 8000 });

      // ─── Step 6: Select Category ─────────────────────────────────────────
      // Must use Playwright .click() (not JS element.click()) to trigger Vue reactivity.
      console.log('[JuejinAdapter] Configuring category...');
      try {
        const catSelectors = [
          '.publish-popup.active .item:has-text("前端")',
          '.publish-popup.active .item:has-text("人工智能")',
          '.publish-popup.active .item:has-text("后端")',
          '.publish-popup.active .item'
        ];
        let catClicked = false;
        for (const sel of catSelectors) {
          const catEl = page.locator(sel).first();
          if (await catEl.isVisible().catch(() => false)) {
            await catEl.scrollIntoViewIfNeeded();
            await catEl.hover();
            await humanDelay(page, 200, 500);
            await catEl.click({ force: true });
            catClicked = true;
            console.log(`[JuejinAdapter] Category clicked: ${sel}`);
            break;
          }
        }
        if (!catClicked) console.warn('[JuejinAdapter] No category item found!');
      } catch (catErr: any) {
        console.warn('[JuejinAdapter] Category click failed:', catErr.message);
      }
      await page.waitForTimeout(600);

      // ─── Step 7: Select Tag ──────────────────────────────────────────────
      // Byte Design dropdowns are portal-mounted to document.body, so we CANNOT
      // walk up from the dropdown element to find its input.
      // Strategy: get bounding boxes of all inputs in the publish panel,
      // click each with real mouse coords, check if tag dropdown (tag-select-add-margin)
      // becomes visible, then click the first option.
      console.log('[JuejinAdapter] Configuring tags...');
      let tagAdded = false;
      try {
        const inputBoxes: Array<{x: number, y: number, w: number, h: number}> = await page.evaluate(() => {
          const panel = document.querySelector('.publish-popup.active');
          if (!panel) return [];
          const inputs = Array.from(panel.querySelectorAll('.byte-select__input, input[type="text"]'));
          return inputs.map((inp: any) => {
            const r = inp.getBoundingClientRect();
            return {
              x: Math.round(r.left + r.width / 2),
              y: Math.round(r.top + r.height / 2),
              w: Math.round(r.width),
              h: Math.round(r.height)
            };
          }).filter((b: any) => b.w > 0 && b.h > 0);
        });

        console.log(`[JuejinAdapter] Found ${inputBoxes.length} inputs in publish panel.`);

        for (let i = 0; i < inputBoxes.length && !tagAdded; i++) {
          const box = inputBoxes[i];
          await page.mouse.move(box.x, box.y, { steps: 5 });
          await humanDelay(page, 100, 300);
          await page.mouse.click(box.x, box.y);
          await page.waitForTimeout(800);

          const dropdownDisplay: string = await page.evaluate(() => {
            const el = document.querySelector('.byte-select-dropdown.tag-select-add-margin');
            if (!el) return 'NOT_FOUND';
            return window.getComputedStyle(el).display;
          });

          if (dropdownDisplay !== 'none' && dropdownDisplay !== 'NOT_FOUND') {
            console.log(`[JuejinAdapter] Tag dropdown opened by input[${i}]`);
            const firstOpt = page.locator(
              '.byte-select-dropdown.tag-select-add-margin .byte-option, .byte-select-dropdown.tag-select-add-margin li'
            ).first();
            if (await firstOpt.isVisible().catch(() => false)) {
              await firstOpt.click();
              await page.waitForTimeout(400);
              console.log('[JuejinAdapter] Tag selected successfully.');
              tagAdded = true;
            }
          } else {
            await page.keyboard.press('Escape');
            await page.waitForTimeout(200);
          }
        }

        if (!tagAdded) {
          console.warn('[JuejinAdapter] Tag not added — no input triggered tag dropdown.');
        }
      } catch (tagErr: any) {
        console.warn('[JuejinAdapter] Tags error:', tagErr.message);
      }

      // ─── Step 8: Click confirm publish ──────────────────────────────────
      console.log('[JuejinAdapter] Clicking confirm publish...');
      await confirmBtn.scrollIntoViewIfNeeded();
      await confirmBtn.hover();
      await humanDelay(page, 800, 2000); // Wait like a human before submission
      await confirmBtn.click({ force: true });
      await page.waitForTimeout(3000);

      // Detect validation errors immediately
      const errorToast: string = await page.evaluate(() => {
        const el = document.querySelector('.alert.error, .byte-message--error, [class*="alert"][class*="error"]');
        return el ? (el as HTMLElement).textContent?.trim() ?? '' : '';
      });
      if (errorToast) {
        console.error(`[JuejinAdapter] Validation error: ${errorToast}`);
        throw new Error(`Juejin validation failed: ${errorToast}`);
      }

      // ─── Step 9: Detect success ──────────────────────────────────────────
      console.log('[JuejinAdapter] Waiting for publish success...');
      let publishUrl = '';
      try {
        await page.waitForURL(/juejin\.cn\/(post|p)\/\d+/, { timeout: 18000 });
        publishUrl = page.url();
      } catch {
        const currentUrl = page.url();
        const isDraft = /\/editor\/drafts/.test(currentUrl);
        if (!isDraft) {
          console.log(`[JuejinAdapter] URL left editor: ${currentUrl} — success.`);
          publishUrl = currentUrl;
        } else {
          const successLink: string = await page.evaluate(() => {
            const a = document.querySelector('a[href*="/post/"], a[href*="/p/"]');
            return a ? (a as HTMLAnchorElement).href : '';
          });
          if (successLink) {
            publishUrl = successLink;
          } else {
            throw new Error(`Still on draft editor (${currentUrl}) — publish did not complete.`);
          }
        }
      }

      const match = publishUrl.match(/(post|p)\/(\d+)/);
      const externalId = match ? match[2] : undefined;
      console.log(`[JuejinAdapter] Published successfully! URL: ${publishUrl}`);

      return { success: true, publishUrl, externalId, timestamp: new Date() };

    } catch (error: any) {
      console.error('[JuejinAdapter] Automation failed:', error.message);
      return {
        success: false,
        errorMessage: error.message || 'Playwright automation crashed or timed out.',
        timestamp: new Date()
      };
    } finally {
      if (page) await page.close().catch(() => {});
    }
  }
}
