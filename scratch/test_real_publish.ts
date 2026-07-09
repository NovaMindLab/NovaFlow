/**
 * Test publishing the real article from DB using the updated Toutiao adapter.
 */
import { SqliteDatabase } from '../src/modules/database/sqlite.db';
import { SecurityUtils } from '../src/common/security';
import { loadEnv } from '../src/common/env';
import { ToutiaoPlatformAdapter } from '../src/platforms/adapters/toutiao.adapter';
import { chromium } from 'playwright';

// Mock BrowserManager as any
class MockBrowserManager {
  async getContext(accountId: string, options?: any) {
    const browser = await chromium.launch({ headless: false });
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    });
    if (options?.cookies) {
      await ctx.addCookies(options.cookies);
    }
    return ctx;
  }
}

async function testRealPublish() {
  loadEnv();
  const db = new SqliteDatabase();
  await db.connect();

  const article = (await db.get('SELECT * FROM articles WHERE id = ?', ['art-1783581638436'])) as any;
  const account = (await db.get('SELECT * FROM accounts WHERE id = ?', ['toutiao_developer_one'])) as any;

  if (!article || !account) {
    console.error('Article or Account not found!');
    await db.close();
    return;
  }

  console.log(`Running real publish for article: "${article.title}"`);
  const browserManager = new MockBrowserManager() as any;
  const adapter = new ToutiaoPlatformAdapter(browserManager);

  const result = await adapter.publish(article, account);
  console.log('Publish result:', JSON.stringify(result, null, 2));

  await db.close();
}

testRealPublish().catch(err => console.error(err));
