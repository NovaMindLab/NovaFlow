/**
 * Find the title editor element by searching for the title placeholder text or elements near the top.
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

  const elements = await page.evaluate(() => {
    // Find all divs or textareas or inputs
    const results: any[] = [];
    const all = Array.from(document.querySelectorAll('input, textarea, div[contenteditable], [class*="title"], [class*="Title"], [placeholder*="标题"]'));
    
    all.forEach((el: any, i) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      
      results.push({
        index: i,
        tagName: el.tagName,
        className: String(el.className),
        id: el.id,
        placeholder: el.getAttribute('placeholder'),
        textContent: el.textContent?.trim().substring(0, 100),
        rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
        outerHTML: el.outerHTML.substring(0, 200)
      });
    });
    return results;
  });

  console.log('Found matching elements:');
  console.log(JSON.stringify(elements, null, 2));

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error('Error:', err));
