/**
 * Test real click on "预览并发布" and diagnose what modal or redirect happens next.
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

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });
  const ss = async (page: any, name: string) => {
    await page.screenshot({ path: path.join(dir, `tt_click_${name}.png`), fullPage: true });
    console.log(`📸 Screenshot: tt_click_${name}.png`);
  };

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  console.log('Navigating...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
    waitUntil: 'domcontentloaded',
    timeout: 25000
  }).catch(() => {});

  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Hide AI assistant drawer & mask to ensure clean pointer target
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });

  // Fill title
  const titleText = "Test Title " + Date.now();
  await page.fill('textarea[placeholder*="标题"]', titleText);
  console.log('Title filled');

  // Fill content via paste
  const contentText = "这是一篇用于测试自动化发布的长文章。内容必须足够长，以符合头条平台的要求。\n\n" + "测试内容。".repeat(20);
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

  // Wait for "草稿保存中" to settle
  console.log('Waiting 3s for page to settle and save draft...');
  await page.waitForTimeout(3000);

  // Take screenshot before click
  await ss(page, 'before_click');

  // Click the red "预览并发布" button
  console.log('Locating publish buttons...');
  const buttonsInfo = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('button')).map((b: any) => ({
      text: b.textContent?.trim(),
      className: b.className,
      disabled: b.disabled,
      rect: b.getBoundingClientRect()
    }));
  });
  console.log('All buttons on page:', buttonsInfo);

  // We want to click the one containing "发布" or "预览并发布"
  const publishBtn = page.locator('button:has-text("发布"), button:has-text("预览并发布")').last();
  console.log('Clicking button using Playwright locator.click({ force: true })...');
  await publishBtn.click({ force: true });

  console.log('Waiting 4s for reaction...');
  await page.waitForTimeout(4000);
  await ss(page, 'after_click');

  // Print DOM changes (like if a modal is visible)
  const modals = await page.evaluate(() => {
    const list = Array.from(document.querySelectorAll('.byte-modal, [class*="modal"], [class*="dialog"], [class*="popover"]'));
    return list.map((m: any) => ({
      tagName: m.tagName,
      className: m.className,
      text: m.textContent?.trim().substring(0, 100),
      visible: m.offsetWidth > 0 && m.offsetHeight > 0
    })).filter(x => x.visible);
  });
  console.log('Visible modals/popups:', modals);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
