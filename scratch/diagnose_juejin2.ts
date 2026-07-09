/**
 * Deep diagnostic: navigate to Juejin editor, wait for full load,
 * dump all relevant DOM selectors and save screenshot.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function diagnose() {
  loadEnv();
  console.log('=== Juejin Editor Deep Diagnostic ===');

  const db = new SqliteDatabase();
  await db.connect();

  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['juejin_developer_one'])) as any;
  if (!row) { console.error('Account not found!'); await db.close(); return; }

  let cookies: any[] = [];
  if (row.cookies) {
    const sec = new SecurityUtils();
    cookies = JSON.parse(sec.decrypt(row.cookies));
    console.log(`Loaded ${cookies.length} cookies.`);
  }

  // Launch HEADFUL so we can visually verify
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await context.addCookies(cookies);
  const page = await context.newPage();

  console.log('Navigating to editor...');
  await page.goto('https://juejin.cn/editor/drafts/new', { waitUntil: 'domcontentloaded', timeout: 25000 });
  console.log('Page loaded. Waiting 5s for JS to initialize...');
  await page.waitForTimeout(5000);

  // Screenshot 1: right after load
  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, 'juejin_1_loaded.png'), fullPage: true });
  console.log('Screenshot 1 saved: juejin_1_loaded.png');

  // Fill title to simulate real flow
  const titleExists = await page.$('input.title-input');
  if (titleExists) {
    await page.fill('input.title-input', 'Diagnostic Test Title');
    await page.waitForTimeout(500);
    console.log('Title filled.');
  } else {
    console.warn('Title input NOT FOUND!');
  }

  // Screenshot 2: after title fill
  await page.screenshot({ path: path.join(dir, 'juejin_2_after_title.png'), fullPage: true });
  console.log('Screenshot 2 saved: juejin_2_after_title.png');

  // Dump full DOM info about the editor area
  console.log('\n=== DOM SELECTORS DUMP ===');
  const dump = await page.evaluate(() => {
    const results: Record<string, any> = {};
    const selectors = [
      '.bytemd',
      '.bytemd-editor',
      '.bytemd-editor .cm-editor',
      '.bytemd-editor .cm-content',
      '.cm-editor',
      '.cm-content',
      '[contenteditable="true"]',
      '.CodeMirror',
      '.CodeMirror-code',
      'textarea',
    ];

    for (const sel of selectors) {
      const els = document.querySelectorAll(sel);
      results[sel] = {
        count: els.length,
        items: Array.from(els).map((el: any) => ({
          tagName: el.tagName,
          className: el.className.substring(0, 80),
          contentEditable: el.contentEditable,
          hidden: el.hidden,
          style_display: el.style?.display,
          computed_display: window.getComputedStyle(el).display,
          computed_visibility: window.getComputedStyle(el).visibility,
          textLength: el.textContent?.length ?? 0,
        }))
      };
    }

    // Also find all divs with contenteditable
    const editables = document.querySelectorAll('[contenteditable]');
    results['_all_contenteditable'] = Array.from(editables).map((el: any) => ({
      tagName: el.tagName,
      className: el.className?.substring(0, 80),
      contentEditable: el.contentEditable,
      computed_display: window.getComputedStyle(el).display,
    }));

    return results;
  });

  for (const [sel, info] of Object.entries(dump)) {
    console.log(`\n[${sel}] count=${(info as any).count ?? (info as any[]).length}`);
    if (Array.isArray(info)) {
      info.forEach((el: any, i: number) => console.log(`  [${i}]`, JSON.stringify(el)));
    } else {
      (info as any).items?.forEach((el: any, i: number) => console.log(`  [${i}]`, JSON.stringify(el)));
    }
  }

  // Check buttons
  console.log('\n=== BUTTONS ===');
  const buttons = await page.evaluate(() =>
    Array.from(document.querySelectorAll('button')).map((b: any) => ({
      className: b.className,
      text: b.textContent?.trim().substring(0, 30),
      hidden: b.hidden,
      display: window.getComputedStyle(b).display,
      visibility: window.getComputedStyle(b).visibility,
    }))
  );
  buttons.forEach((b, i) => console.log(`  [${i}]`, JSON.stringify(b)));

  await page.waitForTimeout(2000);
  await browser.close();
  await db.close();
  console.log('\n=== Diagnostic Done ===');
}

diagnose().catch(err => console.error('Diagnostic error:', err));
