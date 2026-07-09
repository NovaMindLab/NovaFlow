import { Article, ArticleRepository, PublishStatus } from '../../core/interfaces/article.interface';
import { SqliteDatabase } from './sqlite.db';

interface ArticleDbRow {
  id: string;
  title: string;
  subtitle: string | null;
  content: string;
  markdown: string | null;
  html: string | null;
  tags: string; // JSON string
  cover: string | null;
  images: string; // JSON string
  aiGenerated: number; // 0 or 1
  publishStatus: string;
  createdAt: string;
  updatedAt: string;
}

export class SqliteArticleRepository implements ArticleRepository {
  private db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.db = db;
  }

  async findById(id: string): Promise<Article | null> {
    const row = await this.db.get<ArticleDbRow>('SELECT * FROM articles WHERE id = ?', [id]);
    if (!row) return null;
    return this.mapToDomain(row);
  }

  async save(article: Article): Promise<Article> {
    const existing = await this.findById(article.id);
    const params = [
      article.title,
      article.subtitle || null,
      article.content,
      article.markdown || null,
      article.html || null,
      JSON.stringify(article.tags),
      article.cover || null,
      JSON.stringify(article.images),
      article.aiGenerated ? 1 : 0,
      article.publishStatus,
      article.createdAt.toISOString(),
      article.updatedAt.toISOString(),
      article.id
    ];

    if (existing) {
      await this.db.run(
        `UPDATE articles SET 
          title = ?, subtitle = ?, content = ?, markdown = ?, html = ?, 
          tags = ?, cover = ?, images = ?, aiGenerated = ?, publishStatus = ?, 
          createdAt = ?, updatedAt = ? 
        WHERE id = ?`,
        params
      );
    } else {
      await this.db.run(
        `INSERT INTO articles (
          title, subtitle, content, markdown, html, 
          tags, cover, images, aiGenerated, publishStatus, 
          createdAt, updatedAt, id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        params
      );
    }
    return article;
  }

  async delete(id: string): Promise<void> {
    await this.db.run('DELETE FROM articles WHERE id = ?', [id]);
  }

  async list(filter?: { status?: PublishStatus; aiGenerated?: boolean }): Promise<Article[]> {
    let sql = 'SELECT * FROM articles WHERE 1=1';
    const params: any[] = [];

    if (filter?.status) {
      sql += ' AND publishStatus = ?';
      params.push(filter.status);
    }
    if (filter?.aiGenerated !== undefined) {
      sql += ' AND aiGenerated = ?';
      params.push(filter.aiGenerated ? 1 : 0);
    }

    const rows = await this.db.all<ArticleDbRow>(sql, params);
    return rows.map(this.mapToDomain);
  }

  private mapToDomain(row: ArticleDbRow): Article {
    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle || undefined,
      content: row.content,
      markdown: row.markdown || undefined,
      html: row.html || undefined,
      tags: JSON.parse(row.tags),
      cover: row.cover || undefined,
      images: JSON.parse(row.images),
      aiGenerated: row.aiGenerated === 1,
      publishStatus: row.publishStatus as PublishStatus,
      createdAt: new Date(row.createdAt),
      updatedAt: new Date(row.updatedAt)
    };
  }
}
