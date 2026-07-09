/**
 * Inspect the HTML structure of the cover radio group to find the correct click target.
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

  // Print HTML of the elements around "展示封面"
  const htmlResult = await page.evaluate(() => {
    // Find the element containing "展示封面"
    const els = Array.from(document.querySelectorAll('*'));
    const coverLabelEl = els.find((el: any) => el.children.length === 0 && el.textContent?.trim() === '展示封面');
    if (!coverLabelEl) return 'Cover label not found';

    // Get the parent container
    let container: Element | null = coverLabelEl.parentElement;
    while (container && !container.className?.includes('cover') && !container.innerHTML.includes('无封面')) {
      container = container.parentElement;
    }
    
    if (container) {
      // Return outerHTML and details of inputs
      const radios = Array.from(container.querySelectorAll('label, input, span, div')).map((el: any) => ({
        tagName: el.tagName,
        className: el.className,
        text: el.textContent?.trim(),
        html: el.outerHTML.substring(0, 150)
      }));
      return {
        containerHtml: container.outerHTML.substring(0, 1000),
        elements: radios
      };
    }
    return 'Container not found';
  });

  console.log('Cover Radios structure:');
  console.log(JSON.stringify(htmlResult, null, 2));

  await browser.close();
  await db.close();
}

diagnose().catch(err => console.error(err));
