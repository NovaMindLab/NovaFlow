import { Browser, BrowserContext, chromium } from 'playwright';
import { BrowserManager } from '../../core/interfaces/browser.interface';
import * as path from 'path';
import * as fs from 'fs';

export class PlaywrightBrowserManager implements BrowserManager {
  private browser: Browser | null = null;
  private contexts: Map<string, BrowserContext> = new Map();
  private lastUsed: Map<string, number> = new Map(); // For idle resource release
  private profileBasePath: string;

  constructor(profileBasePath?: string) {
    this.profileBasePath = profileBasePath || path.join(process.cwd(), 'profiles');
    if (!fs.existsSync(this.profileBasePath)) {
      fs.mkdirSync(this.profileBasePath, { recursive: true });
    }
  }

  async getBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: true, // Core automations run in headless mode
        args: [
          '--disable-gpu',
          '--disable-dev-shm-usage',
          '--no-sandbox',
          '--disable-setuid-sandbox'
        ]
      });
      
      this.browser.on('disconnected', () => {
        console.warn('Browser disconnected. Clearing active references.');
        this.browser = null;
        this.contexts.clear();
      });
    }
    return this.browser;
  }

  async getContext(accountId: string): Promise<BrowserContext> {
    this.lastUsed.set(accountId, Date.now());

    if (this.contexts.has(accountId)) {
      const ctx = this.contexts.get(accountId)!;
      return ctx;
    }

    // Launch a new BrowserContext using persistent context
    // This allows automatique saving of cookies, localStorage, session, cache, etc.
    const accountProfilePath = path.join(this.profileBasePath, accountId);
    
    // We use launchPersistentContext instead of browser.newContext if we want separate profiles 
    // that auto-persist state to the disk, which is exactly what "profiles/" requires.
    const context = await chromium.launchPersistentContext(accountProfilePath, {
      headless: true,
      viewport: { width: 1280, height: 800 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    });

    // Listen to close/crash events
    context.on('close', () => {
      console.log(`Context closed for account ${accountId}`);
      this.contexts.delete(accountId);
      this.lastUsed.delete(accountId);
    });

    this.contexts.set(accountId, context);
    return context;
  }

  async closeContext(accountId: string): Promise<void> {
    const context = this.contexts.get(accountId);
    if (context) {
      await context.close();
      this.contexts.delete(accountId);
      this.lastUsed.delete(accountId);
    }
  }

  async recoverContext(accountId: string): Promise<BrowserContext> {
    console.log(`Attempting crash recovery for account: ${accountId}`);
    await this.closeContext(accountId);
    return this.getContext(accountId);
  }

  async releaseIdleResources(timeoutMs: number = 5 * 60 * 1000): Promise<void> {
    const now = Date.now();
    for (const [accountId, lastUsedTime] of this.lastUsed.entries()) {
      if (now - lastUsedTime > timeoutMs) {
        console.log(`Releasing idle context for account: ${accountId}`);
        await this.closeContext(accountId);
      }
    }
    
    // If no context remains, we can close the main browser to save memory
    if (this.contexts.size === 0 && this.browser) {
      console.log('No active contexts. Closing main browser to free memory.');
      await this.browser.close();
      this.browser = null;
    }
  }

  async shutdown(): Promise<void> {
    for (const accountId of Array.from(this.contexts.keys())) {
      await this.closeContext(accountId);
    }
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }
}
