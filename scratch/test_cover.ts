/**
 * Diagnostic script to find and click the "无封面" option on Toutiao.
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
  let cookies: any[] = [];
  if (row?.cookies) cookies = JSON.parse(new SecurityUtils().decrypt(row.cookies));

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 }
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

  // Find all elements containing "无封面"
  const elements = await page.evaluate(() => {
    const list = Array.from(document.querySelectorAll('*'));
    const matches: any[] = [];
    list.forEach((el: any) => {
      if (el.children.length === 0 && el.textContent?.includes('无封面')) {
        const rect = el.getBoundingClientRect();
        matches.push({
          tagName: el.tagName,
          className: el.className,
          text: el.textContent,
          rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
        });
      }
    });
    return matches;
  });

  console.log('Found elements containing "无封面":', elements);

  // Let's try to click each of them and check if the radio selection changes
  for (let i = 0; i < elements.length; i++) {
    const match = elements[i];
    console.log(`Clicking element ${i} at (${match.rect.x}, ${match.rect.y})`);
    // Use coordinates to click
    await page.mouse.click(match.rect.x + match.rect.w / 2, match.rect.y + match.rect.h / 2);
    await page.waitForTimeout(1000);
    // Take a screenshot to verify
    await page.screenshot({ path: `scratch/tt_cover_click_${i}.png`, fullPage: true });
    console.log(`Screenshot tt_cover_click_${i}.png saved.`);
  }

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
