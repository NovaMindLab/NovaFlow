/**
 * Check where the published articles went on Juejin and Toutiao by taking screenshots of the content lists.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function checkPublished() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();

  const dir = path.resolve(process.cwd(), 'scratch');
  fs.mkdirSync(dir, { recursive: true });

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });

  // 1. Check Toutiao
  console.log('=== Checking Toutiao Content list ===');
  const ttRow = (await db.get('SELECT * FROM accounts WHERE id = ?', ['toutiao_developer_one'])) as any;
  if (ttRow) {
    let cookies = JSON.parse(new SecurityUtils().decrypt(ttRow.cookies));
    const page = await ctx.newPage();
    await ctx.addCookies(cookies);
    // Go to Content Manage page
    await page.goto('https://mp.toutiao.com/profile_v4/graphic/articles', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(4000);
    await page.screenshot({ path: path.join(dir, 'tt_content_list.png'), fullPage: true });
    console.log('📸 tt_content_list.png saved.');
    await page.close();
  }

  // 2. Check Juejin
  console.log('=== Checking Juejin Content list ===');
  const jjRow = (await db.get('SELECT * FROM accounts WHERE id = ?', ['juejin_developer_one'])) as any;
  if (jjRow) {
    let cookies = JSON.parse(new SecurityUtils().decrypt(jjRow.cookies));
    const page = await ctx.newPage();
    await ctx.addCookies(cookies);
    // Go to Creator center posts management
    await page.goto('https://juejin.cn/creator/content/article/essential', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(4000);
    await page.screenshot({ path: path.join(dir, 'jj_content_list.png'), fullPage: true });
    console.log('📸 jj_content_list.png saved.');
    
    // Also try drafts list
    await page.goto('https://juejin.cn/creator/content/article/drafts', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(4000);
    await page.screenshot({ path: path.join(dir, 'jj_drafts_list.png'), fullPage: true });
    console.log('📸 jj_drafts_list.png saved.');
    await page.close();
  }

  await browser.close();
  await db.close();
  console.log('=== Checks completed ===');
}

checkPublished().catch(err => console.error(err));
