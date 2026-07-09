import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { PlaywrightBrowserManager } from '../src/modules/browser/browser.manager';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

async function diagnose() {
  loadEnv();
  console.log('Starting Toutiao automation diagnostic tool...');
  
  const db = new SqliteDatabase();
  await db.connect();
  
  const accountId = 'toutiao_developer_one';
  const row = (await db.get('SELECT * FROM accounts WHERE id = ?', [accountId])) as any;
  if (!row) {
    console.error('Account toutiao_developer_one not found in DB!');
    await db.close();
    return;
  }
  
  console.log('Account found. Nickname:', row.nickname, 'isExpired:', row.isExpired);
  
  let cookies: any[] = [];
  if (row.cookies) {
    try {
      const securityUtils = new SecurityUtils();
      const decrypted = securityUtils.decrypt(row.cookies);
      cookies = JSON.parse(decrypted);
      console.log(`Decrypted ${cookies.length} cookies successfully.`);
    } catch (err: any) {
      console.error('Failed to decrypt cookies:', err.message);
    }
  } else {
    console.warn('No cookies found in SQLite for Toutiao.');
  }

  console.log('Launching Chromium...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  if (cookies.length > 0) {
    await context.addCookies(cookies);
  }
  
  const page = await context.newPage();
  console.log('Navigating to Toutiao Graphic Publish page...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(err => {
    console.error('Navigation error:', err.message);
  });
  
  // Wait for 5 seconds to let page render
  await page.waitForTimeout(5000);
  
  const currentUrl = page.url();
  console.log('Current Page URL:', currentUrl);
  
  // Take screenshot
  const screenshotPath = path.resolve(process.cwd(), 'scratch/toutiao_diagnose.png');
  fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
  await page.screenshot({ path: screenshotPath });
  console.log('Screenshot saved to:', screenshotPath);
  
  // Dump textareas and inputs
  console.log('\n--- DUMPING INPUTS & TEXTAREAS ---');
  const elements = await page.evaluate(() => {
    const list: any[] = [];
    document.querySelectorAll('input, textarea, div[contenteditable="true"]').forEach((el: any) => {
      list.push({
        tagName: el.tagName,
        type: el.type,
        placeholder: el.placeholder || el.getAttribute('placeholder'),
        className: el.className,
        id: el.id,
        contentEditable: el.getAttribute('contenteditable'),
        textContent: el.textContent ? el.textContent.substring(0, 50) : ''
      });
    });
    return list;
  });
  console.log(JSON.stringify(elements, null, 2));
  
  await browser.close();
  await db.close();
  console.log('Diagnostic finished.');
}

diagnose().catch(err => {
  console.error('Diagnostic error:', err);
});
