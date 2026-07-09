/**
 * Test publishing the real article content with screenshots and details.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { chromium } from 'playwright';
import * as path from 'path';

async function testReal() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();

  const article = (await db.get('SELECT * FROM articles WHERE id = ?', ['art-1783581638436'])) as any;
  const account = (await db.get('SELECT * FROM accounts WHERE id = ?', ['toutiao_developer_one'])) as any;

  if (!article || !account) {
    console.error('Not found!');
    await db.close();
    return;
  }

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 }
  });
  let cookies = JSON.parse(new SecurityUtils().decrypt(account.cookies));
  await ctx.addCookies(cookies);
  const page = await ctx.newPage();

  page.on('console', msg => console.log(`[PAGE CONSOLE] ${msg.text()}`));
  page.on('response', async res => {
    if (res.url().includes('publish') || res.url().includes('agw')) {
      try {
        const text = await res.text();
        console.log(`[RESPONSE] ${res.url()} -> ${res.status()} -> ${text.substring(0, 300)}`);
      } catch {}
    }
  });

  console.log('Navigating to editor...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Hide AI drawer
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });

  // Title
  console.log('Filling title...');
  await page.fill('textarea[placeholder*="标题"]', article.title.substring(0, 30));

  // Content
  console.log('Filling body content...');
  const content = article.content || article.markdown || '';
  const contentText = content
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .substring(0, 9000);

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

  // Select "无封面"
  console.log('Selecting 无封面...');
  const coverSelected = await page.evaluate(() => {
    const radio = document.querySelector('input[type="radio"][value="1"]') as HTMLInputElement;
    if (radio) {
      radio.click();
      radio.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    return false;
  });
  console.log('Cover selected:', coverSelected);
  await page.waitForTimeout(3000); // wait for auto draft save to complete

  await page.screenshot({ path: 'scratch/tt_real_before.png', fullPage: true });

  // Click publish
  console.log('Clicking publish...');
  const publishBtn = page.locator('button.publish-btn-last, button.publish-btn, button:has-text("预览并发布")').last();
  await publishBtn.click({ force: true });

  console.log('Waiting 5 seconds...');
  await page.waitForTimeout(5000);

  await page.screenshot({ path: 'scratch/tt_real_after.png', fullPage: true });

  // Check visible elements
  const details = await page.evaluate(() => {
    const msg = document.querySelector('.byte-message, [class*="message"], [class*="error"]') as HTMLElement;
    return msg ? msg.innerText : 'No messages';
  });
  console.log('On page message:', details);

  await browser.close();
  await db.close();
}

testReal().catch(err => console.error(err));
