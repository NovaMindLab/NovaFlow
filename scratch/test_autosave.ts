/**
 * Verify if auto-save draft ever succeeds with different inputs.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';

async function diagnose() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', ['toutiao_developer_one'])) as any;
  if (!row) { console.error('Account not found!'); await db.close(); return; }
  let cookies = JSON.parse(new SecurityUtils().decrypt(row.cookies));

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  page.on('response', async res => {
    if (res.url().includes('/mp/agw/article/publish')) {
      try {
        const text = await res.text();
        console.log(`[AUTOSAVE RESPONSE] Status: ${res.status()}, Body: ${text}`);
      } catch {}
    }
  });

  console.log('Navigating to editor...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Hide AI drawer & mask
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });

  // Test 1: Just fill title (let's see if it auto-saves)
  console.log('Test 1: Filling title only...');
  await page.fill('textarea[placeholder*="标题"]', "测试自动保存标题仅此一个");
  await page.waitForTimeout(5000);

  // Test 2: Paste content
  console.log('Test 2: Pasting content...');
  await page.evaluate(() => {
    const bodyEl = document.querySelector('.ProseMirror[contenteditable="true"]') as HTMLElement;
    if (bodyEl) {
      bodyEl.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', "这是一些测试正文，看看能自动保存成功不。测试正文测试正文。");
      bodyEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
    }
  });
  await page.waitForTimeout(5000);

  // Test 3: Select cover
  console.log('Test 3: Selecting 无封面...');
  const noCoverSpan = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
  await noCoverSpan.click({ force: true });
  await page.waitForTimeout(8000);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
