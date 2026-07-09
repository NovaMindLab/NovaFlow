/**
 * Inspect the draft saving status element and check how to wait for it.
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

  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Print all elements containing "草稿" or "保存" at the bottom of the editor
  const elements = await page.evaluate(() => {
    const list = Array.from(document.querySelectorAll('*'));
    return list.map((el: any) => {
      const text = el.textContent?.trim();
      if ((text?.includes('草稿') || text?.includes('保存')) && text.length < 50) {
        const rect = el.getBoundingClientRect();
        return {
          tagName: el.tagName,
          className: el.className,
          text: text,
          rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
        };
      }
      return null;
    }).filter(Boolean);
  });

  console.log('Draft elements:', elements);

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
