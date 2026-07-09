import { Browser, BrowserContext } from 'playwright';

export interface BrowserManager {
  /**
   * Gets or initializes the singleton browser instance.
   */
  getBrowser(): Promise<Browser>;

  /**
   * Gets or creates an isolated BrowserContext for a specific account.
   * Loads the profile directory mapped to this account.
   */
  getContext(accountId: string): Promise<BrowserContext>;

  /**
   * Closes the context for a specific account, releasing associated resources.
   */
  closeContext(accountId: string): Promise<void>;

  /**
   * Releases all idle contexts and browsers that haven't been used for a specific timeout.
   */
  releaseIdleResources(): Promise<void>;

  /**
   * Recovers from a browser crash or context termination.
   */
  recoverContext(accountId: string): Promise<BrowserContext>;

  /**
   * Closes all active browsers and contexts.
   */
  shutdown(): Promise<void>;
}
