/**
 * Deep diagnostic to check what happens when "预览并发布" is clicked.
 * Listens to console, dialogs, page errors, and network responses.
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

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  });
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  // Listeners
  page.on('console', msg => console.log(`[PAGE CONSOLE] ${msg.type()}: ${msg.text()}`));
  page.on('pageerror', err => console.error('[PAGE ERROR]', err.message));
  page.on('dialog', async dialog => {
    console.log(`[PAGE DIALOG] type=${dialog.type()} message="${dialog.message()}"`);
    await dialog.accept().catch(() => {});
  });
  page.on('request', req => {
    if (req.url().includes('toutiao') && req.method() === 'POST') {
      console.log(`[REQUEST] POST ${req.url()}`);
    }
  });
  page.on('response', res => {
    if (res.url().includes('toutiao') && res.request().method() === 'POST') {
      console.log(`[RESPONSE] ${res.status()} ${res.url()}`);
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
  console.log('Title filled:', titleText);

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
    const noCover = page.locator('text="无封面", label:has-text("无封面")').first();
    if (await noCover.isVisible().catch(() => false)) {
      await noCover.click({ force: true });
      console.log('Selected 无封面');
    }
  } catch {}

  console.log('Waiting 3s for draft save to complete...');
  await page.waitForTimeout(3000);

  // Get exact coordinates of the button
  const rect = await page.evaluate(() => {
    const btn = document.querySelector('.publish-btn-last') as HTMLElement;
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

  if (rect) {
    console.log(`Clicking at exact coordinates: (${rect.x}, ${rect.y})`);
    await page.mouse.click(rect.x, rect.y);
  } else {
    console.log('Button .publish-btn-last not found');
  }

  console.log('Waiting 6s to capture any reactions...');
  await page.waitForTimeout(6000);

  await page.screenshot({ path: path.join(dir, 'tt_publish_result.png'), fullPage: true });
  console.log('📸 tt_publish_result.png saved.');

  // Dump any new visible elements
  const overlayText = await page.evaluate(() => {
    // Check for popup dialogs
    const dialog = document.querySelector('.byte-modal, [class*="dialog"], [class*="modal"]') as HTMLElement;
    return dialog ? dialog.innerText : 'None';
  });
  console.log('Overlay/Dialog InnerText:', overlayText);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
