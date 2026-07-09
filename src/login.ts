import { PlaywrightBrowserManager } from './modules/browser/browser.manager';
import { AppLoginManager } from './modules/account/login.manager';
import { PlatformRegistry } from './platforms/platform.registry';
import { SqliteDatabase } from './modules/database/sqlite.db';

async function runLogin() {
  const db = new SqliteDatabase();
  await db.connect();
  await db.initializeSchema();

  const browserManager = new PlaywrightBrowserManager();
  const loginManager = new AppLoginManager(browserManager, undefined, db);
  const platformRegistry = new PlatformRegistry(browserManager);
  
  for (const adapter of platformRegistry.getAllAdapters()) {
    loginManager.registerPlatformAdapter(adapter.platformId, adapter);
  }

  // Read arguments: npm run login [platformId] [username]
  const platformId = process.argv[2] || 'juejin';
  const username = process.argv[3] || 'developer_one';
  const accountId = `${platformId}_${username}`;

  console.log(`[LoginCLI] Initializing profile for ${username} on ${platformId}...`);
  const account = await loginManager.createProfile(platformId, username);
  
  // Try to see if already logged in
  console.log('[LoginCLI] Checking if account is already logged in...');
  const initiallyLoggedIn = await loginManager.detectLoginStatus(account.id);
  if (initiallyLoggedIn) {
    const updatedAccount = loginManager.getAccount(account.id);
    console.log(`[LoginCLI] Already logged in! Nickname: ${updatedAccount?.nickname || 'Unknown'}`);
    await browserManager.shutdown();
    await db.close();
    return;
  }

  // Launch interactive headful login
  console.log('[LoginCLI] Not logged in. Launching headful login browser...');
  await loginManager.launchInteractiveLogin(platformId, account.id);

  // Re-verify login status
  console.log('[LoginCLI] Verifying login status...');
  const loggedIn = await loginManager.detectLoginStatus(account.id);
  if (loggedIn) {
    const finalAccount = loginManager.getAccount(account.id);
    console.log('\n================================================================================');
    console.log('🎉 SUCCESS: Login detected and verified!');
    console.log(`Platform: ${platformId}`);
    console.log(`Nickname: ${finalAccount?.nickname || 'Unknown'}`);
    console.log(`Profile Path: ${finalAccount?.profilePath}`);
    console.log('================================================================================\n');
  } else {
    console.log('\n================================================================================');
    console.log('❌ FAILED: Login verification failed or timed out.');
    console.log('================================================================================\n');
  }

  // Gracefully close all browsers and database
  await browserManager.shutdown();
  await db.close();
}

runLogin().catch((err) => {
  console.error('[LoginCLI] Error running login CLI:', err);
  process.exit(1);
});
