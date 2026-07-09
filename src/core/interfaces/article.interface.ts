export enum PublishStatus {
  DRAFT = 'DRAFT',
  REVIEW = 'REVIEW',
  READY = 'READY',
  PUBLISHING = 'PUBLISHING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
  RETRY = 'RETRY'
}

export interface Article {
  id: string;
  title: string;
  subtitle?: string;
  content: string;        // Rich text content
  markdown?: string;      // Markdown source if applicable
  html?: string;          // Formatted HTML version
  tags: string[];
  cover?: string;         // URL or local path to cover image
  images: string[];       // List of associated image URLs/paths
  aiGenerated: boolean;
  publishStatus: PublishStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ArticleRepository {
  findById(id: string): Promise<Article | null>;
  save(article: Article): Promise<Article>;
  delete(id: string): Promise<void>;
  list(filter?: { status?: PublishStatus; aiGenerated?: boolean }): Promise<Article[]>;
}
