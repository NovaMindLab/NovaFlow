/**
 * Toutiao publish page deep diagnostic with screenshots and DOM dump.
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
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['toutiao_developer_one'])) as any;
  if (!row) { console.error('Account not found!'); await db.close(); return; }
  let cookies: any[] = [];
  if (row?.cookies) cookies = JSON.parse(new SecurityUtils().decrypt(row.cookies));
  console.log(`Loaded ${cookies.length} cookies for toutiao_developer_one`);

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  const ss = async (page: any, name: string) => {
    await page.screenshot({ path: path.join(dir, `tt_${name}.png`), fullPage: true });
    console.log(`📸 ${name}`);
  };

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  console.log('\nNavigating to Toutiao publish page...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
    waitUntil: 'domcontentloaded',
    timeout: 25000
  }).catch(() => {});

  console.log('Waiting 5s for JS to render...');
  await page.waitForTimeout(5000);
  const url1 = page.url();
  console.log('URL after load:', url1);
  await ss(page, '1_loaded');

  // ── Full DOM dump ────────────────────────────────────────────────────────────
  const domDump = await page.evaluate(() => {
    const results: Record<string, any> = {};

    // All inputs
    const inputs = Array.from(document.querySelectorAll('input, textarea')).map((el: any) => ({
      tag: el.tagName,
      type: el.type,
      placeholder: el.placeholder,
      className: el.className?.substring(0, 60),
      id: el.id,
      display: window.getComputedStyle(el).display,
      visible: window.getComputedStyle(el).display !== 'none' && window.getComputedStyle(el).visibility !== 'hidden',
      value: el.value?.substring(0, 20),
    }));
    results.inputs = inputs;

    // Contenteditable elements
    const editables = Array.from(document.querySelectorAll('[contenteditable]')).map((el: any) => ({
      tag: el.tagName,
      cls: el.className?.substring(0, 80),
      contentEditable: el.contentEditable,
      display: window.getComputedStyle(el).display,
      textLen: el.textContent?.length ?? 0,
    }));
    results.editables = editables;

    // Buttons
    const buttons = Array.from(document.querySelectorAll('button, [class*="btn"]')).slice(0, 30).map((el: any) => ({
      tag: el.tagName,
      cls: el.className?.substring(0, 60),
      text: el.textContent?.trim().substring(0, 30),
      display: window.getComputedStyle(el).display,
    })).filter((b: any) => b.text);
    results.buttons = buttons;

    // Editor-like containers
    const editorClasses = ['.ProseMirror', '[contenteditable="true"]', '.ql-editor', '.DraftEditor-content', '[class*="editor"]', '[class*="Editor"]'];
    const editors: any = {};
    editorClasses.forEach(sel => {
      const els = document.querySelectorAll(sel);
      editors[sel] = Array.from(els).map((el: any) => ({
        cls: el.className?.substring(0, 80),
        display: window.getComputedStyle(el).display,
        textLen: el.textContent?.length ?? 0,
      }));
    });
    results.editors = editors;

    // Title-related inputs
    const titleInputs = Array.from(document.querySelectorAll('input')).filter((el: any) =>
      el.placeholder?.includes('标题') || el.className?.includes('title') || el.id?.includes('title')
    ).map((el: any) => ({
      placeholder: el.placeholder,
      cls: el.className?.substring(0, 60),
      id: el.id,
      display: window.getComputedStyle(el).display,
    }));
    results.titleInputs = titleInputs;

    return results;
  });

  console.log('\n=== INPUTS ===');
  domDump.inputs.forEach((el: any, i: number) => console.log(`  [${i}]`, JSON.stringify(el)));

  console.log('\n=== TITLE INPUTS ===');
  if (domDump.titleInputs.length === 0) console.log('  ⚠️  NO TITLE INPUTS FOUND!');
  domDump.titleInputs.forEach((el: any) => console.log(' ', JSON.stringify(el)));

  console.log('\n=== CONTENTEDITABLE ELEMENTS ===');
  domDump.editables.forEach((el: any, i: number) => console.log(`  [${i}]`, JSON.stringify(el)));

  console.log('\n=== EDITOR CONTAINERS ===');
  Object.entries(domDump.editors).forEach(([sel, els]: any) => {
    if ((els as any[]).length > 0) console.log(`  ${sel}:`, JSON.stringify(els));
  });

  console.log('\n=== BUTTONS ===');
  domDump.buttons.forEach((b: any, i: number) => console.log(`  [${i}]`, JSON.stringify(b)));

  await page.waitForTimeout(3000);
  await ss(page, '2_final');
  await browser.close();
  await db.close();
  console.log('\n=== Done ===');
}

diagnose().catch(err => console.error('Error:', err));
