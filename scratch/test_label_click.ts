/**
 * Test clicking the visible span element using Playwright click.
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

  // Hide AI drawer & mask
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });
  await page.waitForTimeout(500);

  // Scroll down so the radio is visible
  await page.evaluate(() => window.scrollTo(0, 800));
  await page.waitForTimeout(300);

  // Use Playwright locator.click on the visible text span
  console.log('Clicking visible span...');
  const noCoverSpan = page.locator('.byte-radio-inner-text', { hasText: '无封面' }).first();
  await noCoverSpan.click({ force: true });

  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'scratch/tt_label_clicked_result.png', fullPage: true });
  console.log('Screenshot saved.');

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
