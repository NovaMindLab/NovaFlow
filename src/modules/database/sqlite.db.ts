import * as sqlite3 from 'sqlite3';
import * as path from 'path';
import * as fs from 'fs';

export class SqliteDatabase {
  private db: sqlite3.Database | null = null;
  private dbPath: string;

  constructor(dbPath?: string) {
    this.dbPath = dbPath || path.join(process.cwd(), 'database.sqlite');
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(this.dbPath, (err) => {
        if (err) {
          console.error('Failed to connect to SQLite:', err);
          reject(err);
        } else {
          console.log('Connected to SQLite database at:', this.dbPath);
          resolve();
        }
      });
    });
  }

  async run(sql: string, params: any[] = []): Promise<{ id?: number; changes: number }> {
    this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.db!.run(sql, params, function (err) {
        if (err) {
          reject(err);
        } else {
          resolve({ id: this.lastID, changes: this.changes });
        }
      });
    });
  }

  async get<T>(sql: string, params: any[] = []): Promise<T | null> {
    this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.db!.get(sql, params, (err, row) => {
        if (err) {
          reject(err);
        } else {
          resolve((row as T) || null);
        }
      });
    });
  }

  async all<T>(sql: string, params: any[] = []): Promise<T[]> {
    this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.db!.all(sql, params, (err, rows) => {
        if (err) {
          reject(err);
        } else {
          resolve((rows as T[]) || []);
        }
      });
    });
  }

  async close(): Promise<void> {
    if (this.db) {
      return new Promise((resolve, reject) => {
        this.db!.close((err) => {
          if (err) reject(err);
          else {
            this.db = null;
            resolve();
          }
        });
      });
    }
  }

  private ensureConnected() {
    if (!this.db) {
      throw new Error('Database not connected. Call connect() first.');
    }
  }

  async initializeSchema(): Promise<void> {
    // Create necessary tables
    await this.run(`
      CREATE TABLE IF NOT EXISTS articles (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        subtitle TEXT,
        content TEXT NOT NULL,
        markdown TEXT,
        html TEXT,
        tags TEXT NOT NULL, -- JSON array
        cover TEXT,
        images TEXT NOT NULL, -- JSON array
        aiGenerated INTEGER NOT NULL,
        publishStatus TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      )
    `);

    await this.run(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        platformId TEXT NOT NULL,
        username TEXT NOT NULL,
        nickname TEXT NOT NULL,
        avatarUrl TEXT,
        isExpired INTEGER NOT NULL,
        lastLoginAt TEXT NOT NULL,
        profilePath TEXT NOT NULL,
        cookies TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      )
    `);

    try {
      await this.run('ALTER TABLE accounts ADD COLUMN cookies TEXT');
    } catch (err) {
      // Column may already exist, ignore error safely
    }

    await this.run(`
      CREATE TABLE IF NOT EXISTS publish_tasks (
        id TEXT PRIMARY KEY,
        articleId TEXT NOT NULL,
        accountId TEXT NOT NULL,
        status TEXT NOT NULL,
        priority INTEGER NOT NULL,
        scheduledAt TEXT NOT NULL,
        retryCount INTEGER NOT NULL,
        maxRetries INTEGER NOT NULL,
        errorMessage TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      )
    `);

    await this.run(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);
  }
}
