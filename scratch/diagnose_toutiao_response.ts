/**
 * Diagnose the exact response body of the /mp/agw/article/publish API request.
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
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  // Listen to response body
  page.on('response', async res => {
    if (res.url().includes('/mp/agw/article/publish')) {
      console.log(`[PUBLISH RESPONSE] URL: ${res.url()}`);
      console.log(`[PUBLISH RESPONSE] Status: ${res.status()}`);
      try {
        const text = await res.text();
        console.log(`[PUBLISH RESPONSE] Body: ${text}`);
      } catch (err: any) {
        console.error('Could not read response body:', err.message);
      }
    }
  });

  console.log('Navigating...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
    waitUntil: 'domcontentloaded',
    timeout: 25000
  }).catch(() => {});

  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Hide AI drawer
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });

  // Fill title
  const titleText = "测试自动化发布文章 " + Date.now();
  await page.fill('textarea[placeholder*="标题"]', titleText);
  console.log('Title filled');

  // Fill body
  const contentText = "这是一篇用于测试自动化发布的长文章。内容必须足够长，以符合头条平台的要求。\n\n" + "测试段落内容。".repeat(30);
  await page.evaluate((text: string) => {
    const bodyEl = document.querySelector('.ProseMirror[contenteditable="true"]') as HTMLElement;
    if (bodyEl) {
      bodyEl.focus();
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      dt.setData('text/html', `<p>${text}</p>`);
      bodyEl.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }
  }, contentText);
  console.log('Content pasted');

  // Cover selection
  try {
    await page.evaluate(() => window.scrollTo(0, 800));
    await page.waitForTimeout(300);
    const noCover = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
    await noCover.scrollIntoViewIfNeeded();
    await noCover.click({ force: true });
    console.log('Selected 无封面');
  } catch {}

  console.log('Waiting 3s for draft save to complete...');
  await page.waitForTimeout(3000);

  console.log('Clicking publish button...');
  await page.evaluate(() => {
    const btn = document.querySelector('.publish-btn-last') as HTMLElement;
    if (btn) btn.click();
  });

  console.log('Waiting 6s to monitor responses...');
  await page.waitForTimeout(6000);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
