/**
 * Print details of all contenteditable elements on Toutiao publish page.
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

  console.log('Navigating to Toutiao publish page...');
  await page.goto('https://mp.toutiao.com/profile_v4/graphic/publish', {
    waitUntil: 'domcontentloaded',
    timeout: 25000
  }).catch(() => {});

  console.log('Waiting for editors...');
  await page.waitForSelector('.ProseMirror[contenteditable="true"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(2000);

  // Hide AI drawer to get clean rectangles
  await page.evaluate(() => {
    const mask = document.querySelector('.byte-drawer-mask') as HTMLElement;
    const drawer = document.querySelector('.ai-assistant-drawer') as HTMLElement;
    if (mask) mask.style.display = 'none';
    if (drawer) drawer.style.display = 'none';
  });

  const details = await page.evaluate(() => {
    const editors = Array.from(document.querySelectorAll('.ProseMirror[contenteditable="true"]'));
    return editors.map((el: any, i) => {
      const rect = el.getBoundingClientRect();
      // Check parent elements up to 4 levels
      const parentClasses: string[] = [];
      let p = el.parentElement;
      for (let j = 0; j < 4 && p; j++) {
        parentClasses.push(`${p.tagName}.${p.className.split(' ').join('.')}`);
        p = p.parentElement;
      }
      return {
        index: i,
        tagName: el.tagName,
        className: el.className,
        placeholder: el.getAttribute('placeholder'),
        textContent: el.textContent,
        html: el.innerHTML.substring(0, 100),
        rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
        parents: parentClasses
      };
    });
  });

  console.log('Contenteditable details:');
  console.log(JSON.stringify(details, null, 2));

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error('Error:', err));
