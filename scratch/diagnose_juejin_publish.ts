/**
 * Diagnostics script for Juejin publishing.
 * Verifies why clicking "确定并发布" saves as draft instead of publishing.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function diagnose() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['juejin_developer_one'])) as any;
  if (!row) { console.error('Account not found!'); await db.close(); return; }
  let cookies = JSON.parse(new SecurityUtils().decrypt(row.cookies));

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  const ss = async (page: any, name: string) => {
    await page.screenshot({ path: path.join(dir, `jj_pub_${name}.png`), fullPage: true });
    console.log(`📸 Screenshot: jj_pub_${name}.png`);
  };

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  console.log('Navigating to Juejin editor...');
  await page.goto('https://juejin.cn/editor/drafts/new', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForSelector('.CodeMirror', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);

  // Fill title
  const title = "测试发布文章 " + Date.now();
  await page.fill('input.title-input', title);
  await page.waitForTimeout(400);

  // Fill content via CodeMirror API
  await page.evaluate(() => {
    const cm = (document.querySelector('.CodeMirror') as any)?.CodeMirror;
    if (cm) cm.setValue('# Juejin Publishing Test\n\nThis is a test article content for validating the Juejin publisher adapter click response.');
  });
  await page.waitForTimeout(600);

  // Click "发布" toolbar button
  console.log('Clicking "发布" button...');
  const publishBtn = page.locator('button.xitu-btn:not(.btn-drafts)').first();
  await publishBtn.click();

  // Wait for the popup modal to become active
  await page.waitForSelector('.publish-popup.active', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);

  // Click Category: 前端
  console.log('Selecting category...');
  const catEl = page.locator('.publish-popup.active .item:has-text("前端")').first();
  await catEl.scrollIntoViewIfNeeded();
  await catEl.click();
  await page.waitForTimeout(500);

  // Configure Tag
  console.log('Configuring tags...');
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

    for (let i = 0; i < inputBoxes.length && !tagAdded; i++) {
      const box = inputBoxes[i];
      await page.mouse.click(box.x, box.y);
      await page.waitForTimeout(500);

      const dropdownDisplay = await page.evaluate(() => {
        const el = document.querySelector('.byte-select-dropdown.tag-select-add-margin');
        if (!el) return 'NOT_FOUND';
        return window.getComputedStyle(el).display;
      });

      if (dropdownDisplay !== 'none' && dropdownDisplay !== 'NOT_FOUND') {
        const firstOpt = page.locator('.byte-select-dropdown.tag-select-add-margin .byte-option, .byte-select-dropdown.tag-select-add-margin li').first();
        if (await firstOpt.isVisible().catch(() => false)) {
          await firstOpt.click();
          await page.waitForTimeout(400);
          tagAdded = true;
          console.log('Tag selected successfully.');
        }
      } else {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }
  } catch (err: any) {
    console.warn('Tag failed:', err.message);
  }

  await page.waitForTimeout(1000);
  await ss(page, 'before_confirm');

  // Click "确定并发布"
  console.log('Clicking "确定并发布"...');
  const confirmBtn = page.locator('.publish-popup.active button.ui-btn.btn.primary.medium.default:not(.add-btn)').first();
  await confirmBtn.scrollIntoViewIfNeeded();
  await confirmBtn.click();

  console.log('Waiting 5s to see where it goes...');
  await page.waitForTimeout(5000);
  await ss(page, 'after_confirm');

  // Look for any visible error message on the page
  const pageErrors = await page.evaluate(() => {
    const selectors = ['.alert.error', '.byte-message--error', '[class*="alert"][class*="error"]', '[class*="error"]', '.byte-message'];
    return Array.from(document.querySelectorAll(selectors.join(',')))
      .map((el: any) => ({
        cls: el.className,
        text: el.textContent?.trim(),
        visible: el.offsetWidth > 0 && el.offsetHeight > 0
      }))
      .filter(x => x.visible && x.text);
  });
  console.log('Visible errors/messages:', pageErrors);
  console.log('Final URL:', page.url());

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
