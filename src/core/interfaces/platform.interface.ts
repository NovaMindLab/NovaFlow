export interface Platform {
  id: string;          // e.g., 'toutiao', 'zhihu'
  name: string;        // e.g., '今日头条', '知乎'
  iconUrl?: string;
  isEnabled: boolean;
}

export interface PlatformMetadata {
  supportMarkdown: boolean;
  supportHtml: boolean;
  maxTitleLength: number;
  maxContentLength: number;
  allowedTagsCount: number;
}

export interface PlatformAdapter {
  platformId: string;
  getMetadata(): PlatformMetadata;
  
  // Publish operations
  publish(article: any, account: any, options?: Record<string, any>): Promise<PublishResult>;
  
  // Custom platform configurations or actions
  validateConfig?(config: Record<string, any>): boolean;
}

export interface PublishResult {
  success: boolean;
  publishUrl?: string;
  externalId?: string; // ID returned by the platform
  errorMessage?: string;
  errorCode?: string;
  timestamp: Date;
}
