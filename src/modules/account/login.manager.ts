import { Account, LoginManager } from '../../core/interfaces/account.interface';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import { PlatformAdapter } from '../../core/interfaces/platform.interface';
import * as path from 'path';
import * as fs from 'fs';
import { uuid } from '../../common/uuid'; // Let's define a mock/simple uuid helper

export class AppLoginManager implements LoginManager {
  private browserManager: BrowserManager;
  private profileBasePath: string;
  // A simple in-memory repository for account storage for demonstration, which connects to the real DB
  private accountsRepo: Map<string, Account> = new Map();
  // Registry of platform adapters to delegate login detection
  private platformAdapters: Map<string, PlatformAdapter> = new Map();

  constructor(browserManager: BrowserManager, profileBasePath?: string) {
    this.browserManager = browserManager;
    this.profileBasePath = profileBasePath || path.join(process.cwd(), 'profiles');
  }

  registerPlatformAdapter(platformId: string, adapter: PlatformAdapter) {
    this.platformAdapters.set(platformId, adapter);
  }

  async createProfile(platformId: string, username: string): Promise<Account> {
    const accountId = `${platformId}_${username}`;
    const accountProfilePath = path.join(this.profileBasePath, platformId, username);

    const account: Account = {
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

    // Ensure directory is created
    if (!fs.existsSync(accountProfilePath)) {
      fs.mkdirSync(accountProfilePath, { recursive: true });
    }

    this.accountsRepo.set(accountId, account);
    return account;
  }

  async launchInteractiveLogin(platformId: string, accountId: string): Promise<Account> {
    const account = this.accountsRepo.get(accountId);
    if (!account) {
      throw new Error(`Account not found: ${accountId}`);
    }

    console.log(`Launching interactive login for: ${account.username} on ${platformId}`);
    
    // We launch a persistent context in interactive mode (headless = false)
    const context = await this.browserManager.getContext(accountId);
    const page = await context.newPage();

    // Navigate to login page
    // For general design, we can fetch login URL from the platform adapter
    let loginUrl = 'https://www.google.com'; // Default fallback
    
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
      // Update account status
      account.isExpired = false;
      account.lastLoginAt = new Date();
      // Try to extract user info (nickname, avatar)
      try {
        const userInfo = await this.extractUserInfo(platformId, page);
        account.nickname = userInfo.nickname || account.nickname;
        account.avatarUrl = userInfo.avatarUrl || account.avatarUrl;
      } catch (err) {
        console.warn(`Failed to extract user info:`, err);
      }
      account.updatedAt = new Date();
      this.accountsRepo.set(accountId, account);
    } else {
      console.warn(`Interactive login timed out or failed for ${accountId}`);
    }

    // Clean up current page after interactive login
    await page.close();
    return account;
  }

  async detectLoginStatus(accountId: string): Promise<boolean> {
    const account = this.accountsRepo.get(accountId);
    if (!account) return false;

    try {
      const context = await this.browserManager.getContext(accountId);
      const page = await context.newPage();
      
      const loggedIn = await this.checkLoginStateOnPage(account.platformId, page);
      
      account.isExpired = !loggedIn;
      account.lastLoginAt = new Date();
      account.updatedAt = new Date();
      this.accountsRepo.set(accountId, account);

      await page.close();
      return loggedIn;
    } catch (error) {
      console.error(`Error detecting login status for ${accountId}:`, error);
      account.isExpired = true;
      this.accountsRepo.set(accountId, account);
      return false;
    }
  }

  async relogin(accountId: string): Promise<boolean> {
    const account = this.accountsRepo.get(accountId);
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
    const account = this.accountsRepo.get(accountId);
    if (!account) return;

    // Close any active browser contexts first
    await this.browserManager.closeContext(accountId);

    // Delete the profile directory recursively
    if (fs.existsSync(account.profilePath)) {
      fs.rmSync(account.profilePath, { recursive: true, force: true });
    }

    this.accountsRepo.delete(accountId);
  }

  // Helpers

  private async checkLoginStateOnPage(platformId: string, page: any): Promise<boolean> {
    // In real implementation, check platform specific cookies, selectors or API response.
    // For this architecture demo, we check if page URL matches typical logged-in dash URL 
    // or if a common avatar/logout button exists.
    const url = page.url();
    
    // Stub check logic:
    if (platformId === 'juejin') {
      await page.goto('https://juejin.cn', { waitUntil: 'domcontentloaded' });
      // Check if user avatar element is visible on juejin
      try {
        const avatar = await page.$('.avatar');
        return avatar !== null;
      } catch {
        return false;
      }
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
    return { nickname: 'Mock User', avatarUrl: undefined };
  }

  // Exposed for DB operations
  getAccount(accountId: string): Account | undefined {
    return this.accountsRepo.get(accountId);
  }

  saveAccountDirectly(account: Account) {
    this.accountsRepo.set(account.id, account);
  }
}
