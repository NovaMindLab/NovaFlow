/**
 * Log all network POST requests and their responses on Toutiao publish page.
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
    if (res.request().method() === 'POST' && res.url().includes('toutiao')) {
      try {
        const text = await res.text();
        console.log(`[POST RESPONSE] URL: ${res.url()} -> Status: ${res.status()}`);
        console.log(`Body: ${text.substring(0, 500)}`);
      } catch (err: any) {
        console.log(`[POST RESPONSE] URL: ${res.url()} -> Status: ${res.status()} (Body read error: ${err.message})`);
      }
    }
  });

  console.log('Navigating...');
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

  // Fill title
  const titleText = "自动化发文测试 " + Date.now();
  await page.fill('textarea[placeholder*="标题"]', titleText);

  // Fill content
  const contentText = "这是一篇用于测试自动化发布的长文章。内容必须足够长，以符合头条平台的要求。我们现在输入很多很多的文字来测试它是否能保存成功。".repeat(20);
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

  // Select "无封面"
  await page.evaluate(() => {
    const radio = document.querySelector('input[type="radio"][value="1"]') as HTMLInputElement;
    if (radio) {
      radio.click();
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  console.log('Waiting 5s to monitor all POST requests...');
  await page.waitForTimeout(5000);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
