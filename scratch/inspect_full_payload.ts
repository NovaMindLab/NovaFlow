/**
 * Test publish payload with content longer than 400 characters (e.g. 1000+ chars).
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

  page.on('request', req => {
    if (req.url().includes('/mp/agw/article/publish') && req.method() === 'POST') {
      const postData = req.postData() || '';
      console.log('=== PUBLISH REQUEST PAYLOAD ===');
      const params = new URLSearchParams(postData);
      console.log(`- draft_form_data: ${params.get('draft_form_data')}`);
      console.log(`- content length: ${params.get('content')?.length}`);
    }
  });

  page.on('response', async res => {
    if (res.url().includes('/mp/agw/article/publish')) {
      try {
        const text = await res.text();
        console.log(`Response Status: ${res.status()}, Body: ${text}`);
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

  // Fill title (at least 5 characters)
  const titleText = "自动化发布大文本测试标题 " + Date.now();
  await page.fill('textarea[placeholder*="标题"]', titleText);
  console.log('Title filled');

  // Fill content (over 1000 characters)
  const contentText = "这是一篇用于测试自动化发布的长文章。内容必须足够长，以符合头条平台的要求。我们现在输入很多很多的文字来测试它是否能保存成功。".repeat(15);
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

  // Select "无封面" using Playwright locator.click on visible span
  console.log('Scrolling and clicking 无封面 span...');
  await page.evaluate(() => window.scrollTo(0, 800));
  await page.waitForTimeout(300);

  const noCoverSpan = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
  await noCoverSpan.click({ force: true });
  console.log('Cover span clicked');

  console.log('Waiting 4s for auto-save...');
  await page.waitForTimeout(4000);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
