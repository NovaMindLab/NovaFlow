export interface Account {
  id: string;            // unique identifier (e.g., UUID or platform_username)
  platformId: string;    // toutiao, zhihu, etc.
  username: string;      // login display name
  nickname: string;      // user nickname fetched from platform
  avatarUrl?: string;    // profile photo url
  isExpired: boolean;    // whether login cookies have expired
  lastLoginAt: Date;     // last login check timestamp
  profilePath: string;   // path to the browser context profile (e.g. 'profiles/toutiao/user1')
  cookies?: string;      // encrypted JSON string representing user's session cookies
  createdAt: Date;
  updatedAt: Date;
}

export interface LoginManager {
  /**
   * Creates a new profile directory and context settings for the account
   */
  createProfile(platformId: string, username: string): Promise<Account>;

  /**
   * Launches a visible browser instance loaded with the profile to let the user log in (e.g. Scan QR Code)
   */
  launchInteractiveLogin(platformId: string, accountId: string): Promise<Account>;

  /**
   * Detects the login status of a specific account by launching its profile in headless mode
   * and navigating to the platform's home or dashboard page.
   */
  detectLoginStatus(accountId: string): Promise<boolean>;

  /**
   * Refreshes the login status. If expired, triggers interactive login.
   */
  relogin(accountId: string): Promise<boolean>;

  /**
   * Removes the profile directory and deletes the account from the database
   */
  removeProfile(accountId: string): Promise<void>;
}
