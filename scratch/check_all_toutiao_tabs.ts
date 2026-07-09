/**
 * Check all Toutiao tabs including 微头条, 视频, etc., to find where the article went.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as path from 'path';

async function checkAllToutiaoTabs() {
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

  console.log('Navigating to Toutiao graphic articles...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/articles', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(3000);

  const tabs = ['全部', '文章', '视频', '微头条', '小视频', '音频', '合集', '草稿箱'];
  
  for (const tab of tabs) {
    console.log(`Checking tab: ${tab}...`);
    const tabEl = page.locator(`.byte-tabs-header-title:has-text("${tab}"), text="${tab}"`).first();
    if (await tabEl.isVisible().catch(() => false)) {
      await tabEl.click();
      await page.waitForTimeout(2000);
      
      // Get titles on the page
      const titles = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('.article-title, [class*="title"], [class*="name"]'));
        return els.map((el: any) => el.textContent?.trim()).filter(Boolean).slice(0, 10);
      });
      console.log(`Titles in tab "${tab}":`, titles);
      await page.screenshot({ path: `scratch/tt_tab_check_${tab}.png`, fullPage: true });
    }
  }

  await browser.close();
  await db.close();
}

checkAllToutiaoTabs().catch(err => console.error(err));
