/**
 * Detailed check of Toutiao content tabs (Drafts, Pending Review, etc.).
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as path from 'path';

async function checkToutiaoTabs() {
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

  // 1. Take screenshot of "审核中" (Pending Review)
  console.log('Clicking 审核中 tab...');
  const pendingTab = page.locator('text="审核中"').first();
  if (await pendingTab.isVisible().catch(() => false)) {
    await pendingTab.click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'scratch/tt_tab_pending.png', fullPage: true });
    console.log('📸 tt_tab_pending.png saved.');
  }

  // 2. Take screenshot of "草稿箱" (Drafts)
  console.log('Clicking 草稿箱 tab...');
  const draftsTab = page.locator('text="草稿箱"').first();
  if (await draftsTab.isVisible().catch(() => false)) {
    await draftsTab.click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'scratch/tt_tab_drafts.png', fullPage: true });
    console.log('📸 tt_tab_drafts.png saved.');
  }

  // 3. Take screenshot of "审核未通过" (Rejected)
  console.log('Clicking 审核未通过 tab...');
  const rejectedTab = page.locator('text="审核未通过"').first();
  if (await rejectedTab.isVisible().catch(() => false)) {
    await rejectedTab.click();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'scratch/tt_tab_rejected.png', fullPage: true });
    console.log('📸 tt_tab_rejected.png saved.');
  }

  await browser.close();
  await db.close();
}

checkToutiaoTabs().catch(err => console.error(err));
