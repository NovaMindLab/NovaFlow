/**
 * Step-by-step publish flow diagnostic with screenshots at each step.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function diagnose() {
  loadEnv();
  console.log('=== Juejin Publish Flow Diagnostic ===');

  const db = new SqliteDatabase();
  await db.connect();
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['juejin_developer_one'])) as any;
  if (!row) { console.error('Account not found!'); await db.close(); return; }

  let cookies: any[] = [];
  if (row.cookies) {
    const sec = new SecurityUtils();
    cookies = JSON.parse(sec.decrypt(row.cookies));
  }

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  const ss = async (page: any, name: string) => {
    const p = path.join(dir, `jj_${name}.png`);
    await page.screenshot({ path: p, fullPage: true });
    console.log(`📸 Screenshot: ${name}.png`);
  };

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await context.addCookies(cookies);
  const page = await context.newPage();

  // ── Navigate ──
  await page.goto('https://juejin.cn/editor/drafts/new', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForSelector('.CodeMirror', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);
  await ss(page, '1_loaded');

  // ── Fill title ──
  await page.click('input.title-input');
  await page.fill('input.title-input', 'Diagnostic Article: AI Tools 2024');
  await page.waitForTimeout(400);

  // ── Fill content via CM5 API ──
  const filled = await page.evaluate((text: string) => {
    const cm = (document.querySelector('.CodeMirror') as any)?.CodeMirror;
    if (!cm) return false;
    cm.setValue(text);
    return true;
  }, '# Test Content\n\nThis is a **diagnostic** test article.\n\n## Section 1\nHello world content for Juejin automation test.');
  console.log('Content filled via CM5 API:', filled);
  await page.waitForTimeout(600);
  await ss(page, '2_content_filled');

  // ── Click 发布 button ──
  console.log('\nClicking 发布 button...');
  const publishBtn = page.locator('button.xitu-btn:not(.btn-drafts)').first();
  await publishBtn.waitFor({ state: 'visible', timeout: 5000 });
  await publishBtn.click();
  await page.waitForTimeout(1500);
  await ss(page, '3_after_publish_click');

  // ── Dump modal contents ──
  console.log('\n=== MODAL DOM AFTER 发布 CLICK ===');
  const modalDump = await page.evaluate(() => {
    const results: any = {};

    // All visible elements in the publish settings area
    const allButtons = Array.from(document.querySelectorAll('button')).map((b: any) => ({
      cls: b.className,
      text: b.textContent?.trim().substring(0, 40),
      display: window.getComputedStyle(b).display,
      visibility: window.getComputedStyle(b).visibility,
    }));
    results.buttons = allButtons;

    // Check for category list
    const catItems = Array.from(document.querySelectorAll('.category-list .item, .category-item, [class*="category"] .item')).map((el: any) => ({
      cls: el.className,
      text: el.textContent?.trim().substring(0, 20),
      display: window.getComputedStyle(el).display,
    }));
    results.categoryItems = catItems;

    // Check for any error/toast messages
    const toasts = Array.from(document.querySelectorAll('[class*="toast"], [class*="message"], [class*="error"], [class*="tip"]')).map((el: any) => ({
      cls: el.className,
      text: el.textContent?.trim().substring(0, 60),
      display: window.getComputedStyle(el).display,
    }));
    results.toasts = toasts;

    // Check all parent containers of "确定并发布"
    const confirmBtn = document.querySelector('button.ui-btn.btn.primary.medium.default:not(.add-btn)') as any;
    if (confirmBtn) {
      let parent = confirmBtn.parentElement;
      const parents: any[] = [];
      for (let i = 0; i < 5 && parent; i++) {
        parents.push({
          tag: parent.tagName,
          cls: parent.className?.substring(0, 80),
          display: window.getComputedStyle(parent).display,
        });
        parent = parent.parentElement;
      }
      results.confirmBtnParents = parents;
    }

    // Check for publish settings panel
    const panels = Array.from(document.querySelectorAll('[class*="publish"], [class*="setting"], [class*="panel"]')).map((el: any) => ({
      cls: el.className?.substring(0, 80),
      display: window.getComputedStyle(el).display,
      visibility: window.getComputedStyle(el).visibility,
      childCount: el.children.length,
    }));
    results.panels = panels;

    return results;
  });

  console.log('\n-- Buttons --');
  modalDump.buttons.forEach((b: any, i: number) => console.log(`  [${i}]`, JSON.stringify(b)));
  console.log('\n-- Category Items --');
  if (modalDump.categoryItems.length === 0) {
    console.log('  ⚠️  NO CATEGORY ITEMS FOUND!');
  } else {
    modalDump.categoryItems.forEach((c: any, i: number) => console.log(`  [${i}]`, JSON.stringify(c)));
  }
  console.log('\n-- Toasts/Errors --');
  modalDump.toasts.forEach((t: any, i: number) => console.log(`  [${i}]`, JSON.stringify(t)));
  console.log('\n-- Publish Panels --');
  modalDump.panels.forEach((p: any, i: number) => console.log(`  [${i}]`, JSON.stringify(p)));

  // ── Try to click 确定并发布 and screenshot result ──
  console.log('\nClicking 确定并发布...');
  try {
    const confirmBtn = page.locator('button.ui-btn.btn.primary.medium.default:not(.add-btn)').first();
    await confirmBtn.waitFor({ state: 'visible', timeout: 5000 });
    await confirmBtn.click();
    await page.waitForTimeout(2000);
    await ss(page, '4_after_confirm_click');
    console.log('Current URL after click:', page.url());

    // Check for validation errors
    const errors = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('[class*="error"], [class*="warn"], [class*="toast"], .byte-message'));
      return els.map((el: any) => ({
        cls: el.className?.substring(0, 60),
        text: el.textContent?.trim().substring(0, 80),
        visible: window.getComputedStyle(el).display !== 'none',
      })).filter((e: any) => e.visible && e.text);
    });
    console.log('\n-- Error/Toast after confirm click --');
    if (errors.length === 0) console.log('  No visible errors found.');
    errors.forEach((e: any) => console.log(' ', JSON.stringify(e)));

  } catch (err: any) {
    console.error('Could not click confirm:', err.message);
  }

  await page.waitForTimeout(3000);
  await ss(page, '5_final');
  console.log('Final URL:', page.url());

  await browser.close();
  await db.close();
  console.log('\n=== Diagnostic Done ===');
}

diagnose().catch(err => console.error('Diagnostic error:', err));
