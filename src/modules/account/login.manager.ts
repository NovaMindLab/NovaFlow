import { Account, LoginManager } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import { PlatformAdapter } from '../../core/interfaces/platform.interface';
import { SqliteDatabase } from '../database/sqlite.db';
import { SecurityUtils } from '../../common/security';
import * as path from 'path';
import * as fs from 'fs';

export class AppLoginManager implements LoginManager {
  private browserManager: BrowserManager;
  private profileBasePath: string;
  private db?: SqliteDatabase;
  private securityUtils: SecurityUtils;
  // A simple in-memory repository for account storage for demonstration, which connects to the real DB
  private accountsRepo: Map<string, Account> = new Map();
  // Registry of platform adapters to delegate login detection
  private platformAdapters: Map<string, PlatformAdapter> = new Map();

  constructor(browserManager: BrowserManager, profileBasePath?: string, db?: SqliteDatabase) {
    this.browserManager = browserManager;
    this.profileBasePath = profileBasePath || path.join(process.cwd(), 'profiles');
    this.db = db;
    this.securityUtils = new SecurityUtils();
  }

  registerPlatformAdapter(platformId: string, adapter: PlatformAdapter) {
    this.platformAdapters.set(platformId, adapter);
  }

  private mapRowToAccount(row: any): Account {
    return {
      id: row.id,
      platformId: row.platformId,
      username: row.username,
      nickname: row.nickname,
      avatarUrl: row.avatarUrl || undefined,
      isExpired: row.isExpired === 1,
      lastLoginAt: new Date(row.lastLoginAt),
      profilePath: row.profilePath,
      cookies: row.cookies || undefined,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt)
    };
  }

  async getAccountFromDb(accountId: string): Promise<Account | null> {
    if (this.accountsRepo.has(accountId)) {
      return this.accountsRepo.get(accountId)!;
    }
    if (this.db) {
      try {
        const row = await this.db.get('SELECT * FROM accounts WHERE id = ?', [accountId]);
        if (row) {
          const account = this.mapRowToAccount(row);
          this.accountsRepo.set(accountId, account);
          return account;
        }
      } catch (error) {
        console.error(`[LoginManager] Error loading account ${accountId} from DB:`, error);
      }
    }
    return null;
  }

  async createProfile(platformId: string, username: string): Promise<Account> {
    const accountId = `${platformId}_${username}`;
    const accountProfilePath = path.join(this.profileBasePath, platformId, username);

    let account = await this.getAccountFromDb(accountId);
    if (!account) {
      account = {
        id: accountId,
        platformId,
        username,
        nickname: username, // Initially same, will update on login success
        isExpired: true,
        lastLoginAt: new Date(0),
        profilePath: accountProfilePath,
        createdAt: new Date(),
        updatedAt: new Date()
      };
    }

    // Ensure directory is created
    if (!fs.existsSync(accountProfilePath)) {
      fs.mkdirSync(accountProfilePath, { recursive: true });
    }

    this.saveAccountDirectly(account);
    return account;
  }

  async launchInteractiveLogin(platformId: string, accountId: string): Promise<Account> {
    const account = await this.getAccountFromDb(accountId);
    if (!account) {
      throw new Error(`Account not found: ${accountId}`);
    }

    console.log(`Launching interactive login for: ${account.username} on ${platformId}`);
    
    // We launch a persistent context in interactive mode (headless = false)
    const context = await this.browserManager.getContext(accountId, { headless: false });
    const page = await context.newPage();

    // Navigate to login page
    let loginUrl = 'https://juejin.cn';
    if (platformId === 'juejin') {
      loginUrl = 'https://juejin.cn/login';
    } else if (platformId === 'toutiao') {
      loginUrl = 'https://mp.toutiao.com/';
    }
    
    console.log(`\n================================================================================`);
    console.log(`[LoginManager] >>> ACTION REQUIRED <<<`);
    console.log(`Please log in manually (e.g., Scan QR Code) in the open browser window.`);
    console.log(`We will automatically detect success and save your session.`);
    console.log(`================================================================================\n`);

    // Perform navigation and wait for user scan QR code / log in
    await page.goto(loginUrl);

    // Keep page open for user interaction. In a real Electron app, 
    // we would show a BrowserWindow or let user interact with Playwright headful.
    // For this engine core, we poll detectLoginStatus until it returns true or timeout (e.g. 5 minutes)
    const maxWaitTime = 5 * 60 * 1000;
    const interval = 2000;
    let elapsed = 0;
    let loggedIn = false;

    while (elapsed < maxWaitTime) {
      await page.waitForTimeout(interval);
      elapsed += interval;

      loggedIn = await this.checkLoginStateOnPage(platformId, page);
      if (loggedIn) {
        console.log(`Login detected successfully for ${accountId}`);
        break;
      }
    }

    if (loggedIn) {
      // Wait a moment for page redirection to complete and user info to mount
      await page.waitForTimeout(3000).catch(() => {});
      
      const currentUrl = page.url();
      if (platformId === 'juejin' && currentUrl.includes('/login')) {
        await page.goto('https://juejin.cn/', { waitUntil: 'domcontentloaded' }).catch(() => {});
      }

      // Update account status
      account.isExpired = false;
      account.lastLoginAt = new Date();

      // Extract, encrypt and save cookies
      try {
        const cookies = await context.cookies();
        account.cookies = this.securityUtils.encrypt(JSON.stringify(cookies));
        console.log(`[LoginManager] Successfully extracted and encrypted ${cookies.length} cookies.`);
      } catch (err) {
        console.error('[LoginManager] Failed to extract/encrypt session cookies:', err);
      }

      // Try to extract user info (nickname, avatar)
      try {
        const userInfo = await this.extractUserInfo(platformId, page);
        account.nickname = userInfo.nickname || account.nickname;
        account.avatarUrl = userInfo.avatarUrl || account.avatarUrl;
      } catch (err) {
        console.warn(`Failed to extract user info:`, err);
      }
      account.updatedAt = new Date();
      this.saveAccountDirectly(account);
    } else {
      console.warn(`Interactive login timed out or failed for ${accountId}`);
    }

    // Clean up current page after interactive login
    await page.close();
    return account;
  }

  async detectLoginStatus(accountId: string): Promise<boolean> {
    const account = await this.getAccountFromDb(accountId);
    if (!account) return false;

    try {
      let cookies: any[] = [];
      if (account.cookies) {
        try {
          const decrypted = this.securityUtils.decrypt(account.cookies);
          cookies = JSON.parse(decrypted);
        } catch (e) {
          console.error('[LoginManager] Error decrypting cookies for status check:', e);
        }
      }

      const context = await this.browserManager.getContext(accountId, { cookies });
      const page = await context.newPage();
      
      const loggedIn = await this.checkLoginStateOnPage(account.platformId, page);
      
      account.isExpired = !loggedIn;
      account.lastLoginAt = new Date();
      account.updatedAt = new Date();
      this.saveAccountDirectly(account);

      await page.close();
      return loggedIn;
    } catch (error) {
      console.error(`Error detecting login status for ${accountId}:`, error);
      account.isExpired = true;
      this.saveAccountDirectly(account);
      return false;
    }
  }

  async relogin(accountId: string): Promise<boolean> {
    const account = await this.getAccountFromDb(accountId);
    if (!account) return false;

    const isCurrentlyLoggedIn = await this.detectLoginStatus(accountId);
    if (isCurrentlyLoggedIn) {
      return true;
    }

    // Trigger interactive login
    await this.launchInteractiveLogin(account.platformId, accountId);
    return this.detectLoginStatus(accountId);
  }

  async removeProfile(accountId: string): Promise<void> {
    const account = await this.getAccountFromDb(accountId);
    if (!account) return;

    // Close any active browser contexts first
    await this.browserManager.closeContext(accountId);

    // Delete the profile directory recursively
    if (fs.existsSync(account.profilePath)) {
      fs.rmSync(account.profilePath, { recursive: true, force: true });
    }

    this.accountsRepo.delete(accountId);
    if (this.db) {
      await this.db.run('DELETE FROM accounts WHERE id = ?', [accountId]).catch(() => {});
    }
  }

  // Helpers

  private async checkLoginStateOnPage(platformId: string, page: any): Promise<boolean> {
    // Check if user is logged in by inspecting page cookies (very reliable) and selectors.
    const url = page.url();
    
    try {
      const cookies = await page.context().cookies();
      
      if (platformId === 'juejin') {
        const hasSession = cookies.some((c: any) => 
          c.name.toLowerCase() === 'sessionid' || 
          c.name.toLowerCase() === 'sessionid_ss' ||
          c.name.toLowerCase() === 'uid'
        );
        const avatar = await page.$('.avatar, .user-avatar, .nav-item .avatar img, img[class*="avatar"]');
        return hasSession || avatar !== null;
      }

      if (platformId === 'toutiao') {
        const hasSession = cookies.some((c: any) => 
          c.name.toLowerCase() === 'sessionid' || 
          c.name.toLowerCase() === 'sid_guard' ||
          c.name.toLowerCase() === 'sid_tt'
        );
        return hasSession || url.includes('profile_v4') || url.includes('graphic') || url.includes('index');
      }
    } catch (err) {
      console.error('[checkLoginStateOnPage] Error checking cookies:', err);
    }
    
    // General stub
    return url.includes('dashboard') || url.includes('creator') || url.includes('index');
  }

  private async extractUserInfo(platformId: string, page: any): Promise<{ nickname?: string; avatarUrl?: string }> {
    // Platform-specific selectors
    if (platformId === 'juejin') {
      const avatarUrl = await page.$eval('.avatar img', (img: any) => img.src).catch(() => undefined);
      const nickname = await page.$eval('.user-name', (el: any) => el.textContent?.trim()).catch(() => undefined);
      return { nickname, avatarUrl };
    }
    
    if (platformId === 'toutiao') {
      const nickname = await page.$eval('.user-name, .name, .profile-name', (el: any) => el.textContent?.trim()).catch(() => undefined);
      const avatarUrl = await page.$eval('.avatar img, .user-avatar img, img[class*="avatar"]', (img: any) => img.src).catch(() => undefined);
      return { nickname: nickname || 'Toutiao User', avatarUrl };
    }
    
    return { nickname: 'Mock User', avatarUrl: undefined };
  }

  // Exposed for DB operations
  getAccount(accountId: string): Account | undefined {
    return this.accountsRepo.get(accountId);
  }

  saveAccountDirectly(account: Account) {
    this.accountsRepo.set(account.id, account);
    if (this.db) {
      const params = [
        account.id,
        account.platformId,
        account.username,
        account.nickname,
        account.avatarUrl || null,
        account.isExpired ? 1 : 0,
        account.lastLoginAt.toISOString(),
        account.profilePath,
        account.cookies || null,
        account.createdAt.toISOString(),
        account.updatedAt.toISOString()
      ];
      this.db.run(
        `INSERT OR REPLACE INTO accounts (
          id, platformId, username, nickname, avatarUrl, isExpired, lastLoginAt, profilePath, cookies, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params
      ).catch((err) => {
        console.error(`[LoginManager] Error saving account to SQLite:`, err);
      });
    }
  }
}
