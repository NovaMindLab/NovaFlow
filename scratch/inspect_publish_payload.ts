/**
 * Intercept and print the POST request payload of /mp/agw/article/publish to diagnose missing fields.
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
    viewport: { width: 1280, height: 900 }
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  page.on('request', req => {
    if (req.url().includes('/mp/agw/article/publish') && req.method() === 'POST') {
      console.log(`\n=== PUBLISH REQUEST DETECTED ===`);
      console.log(`URL: ${req.url()}`);
      console.log(`Headers:`, JSON.stringify(req.headers(), null, 2));
      const postData = req.postData();
      console.log(`Payload Type: ${typeof postData}`);
      if (postData) {
        try {
          // Try parsing as JSON first
          const parsed = JSON.parse(postData);
          console.log(`Payload (JSON):`, JSON.stringify(parsed, null, 2));
        } catch {
          // Fallback to text or form data
          console.log(`Payload (Text):`, postData.substring(0, 2000));
        }
      }
    }
  });

  page.on('response', async res => {
    if (res.url().includes('/mp/agw/article/publish')) {
      try {
        const text = await res.text();
        console.log(`=== PUBLISH RESPONSE DETECTED ===`);
        console.log(`Status: ${res.status()}`);
        console.log(`Body:`, text);
      } catch {}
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
  const titleText = "测试发布文章标题 " + Date.now();
  await page.fill('textarea[placeholder*="标题"]', titleText);
  console.log('Title filled');

  // Fill body content
  const contentText = "这是一篇用于测试自动化发布的长文章。内容必须足够长，以符合头条平台的要求。".repeat(10);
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

  // Select "无封面"
  const coverSelected = await page.evaluate(() => {
    const radio = document.querySelector('input[type="radio"][value="1"]') as HTMLInputElement;
    if (radio) {
      radio.click();
      radio.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  });
  console.log('Cover selected:', coverSelected);

  console.log('Waiting 3s for auto-save draft request...');
  await page.waitForTimeout(3000);

  console.log('Clicking publish...');
  const publishBtn = page.locator('button.publish-btn-last, button.publish-btn, button:has-text("预览并发布")').last();
  await publishBtn.click({ force: true });

  console.log('Waiting 4s...');
  await page.waitForTimeout(4000);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
