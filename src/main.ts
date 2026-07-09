import { SqliteDatabase } from './modules/database/sqlite.db';
import { SqliteArticleRepository } from './modules/database/article.repository';
import { PlaywrightBrowserManager } from './modules/browser/browser.manager';
import { AppLoginManager } from './modules/account/login.manager';
import { PlatformRegistry } from './platforms/platform.registry';
import { PublishTaskWorker } from './modules/scheduler/publish.worker';
import { AppScheduler } from './modules/scheduler/scheduler';
import { AIFactory } from './modules/ai/ai.provider';
import { AppImageProcessor, PlatformImageUploader } from './modules/image/image.manager';
import { PublishStatus, Article } from './core/interfaces/article.interface';
import { Logger } from './common/logger';

const logger = new Logger('MainBootstrap');

async function bootstrap() {
  logger.log('Bootstrapping AI Publisher Application Core...');

  try {
    // 1. Initialize SQLite Database
    const db = new SqliteDatabase();
    await db.connect();
    await db.initializeSchema();
    logger.log('Database initialized successfully.');

    // 2. Initialize Repositories
    const articleRepo = new SqliteArticleRepository(db);

    // 3. Initialize Browser Manager (Playwright Pool)
    const browserManager = new PlaywrightBrowserManager();
    logger.log('Browser Pool initialized.');

    // 4. Initialize Platform Registry
    const platformRegistry = new PlatformRegistry(browserManager);

    // 5. Initialize Login Manager & Register Adapters
    const loginManager = new AppLoginManager(browserManager);
    for (const adapter of platformRegistry.getAllAdapters()) {
      loginManager.registerPlatformAdapter(adapter.platformId, adapter);
    }
    logger.log('Login Manager configured with Platform adapters.');

    // 6. Initialize AI and Image Utilities
    const aiProvider = AIFactory.createProvider('deepseek');
    const imageProcessor = new AppImageProcessor();
    const imageUploader = new PlatformImageUploader();

    // Map platforms to pass to worker
    const platformAdaptersMap = new Map();
    for (const adapter of platformRegistry.getAllAdapters()) {
      platformAdaptersMap.set(adapter.platformId, adapter);
    }

    // 7. Initialize Worker & Scheduler
    const publishWorker = new PublishTaskWorker({
      articleRepo,
      loginManager,
      platformAdapters: platformAdaptersMap,
      aiProvider,
      imageProcessor,
      imageUploader
    });

    const scheduler = new AppScheduler(publishWorker);
    logger.log('Scheduler and workers started.');

    // 8. Create a test Account & Article to verify system wiring
    // Let's mock profile creation for Juejin
    const mockAccount = await loginManager.createProfile('juejin', 'developer_one');
    // Pre-populate account details to mock success login
    mockAccount.isExpired = false;
    mockAccount.nickname = 'Juejin Coder';
    mockAccount.lastLoginAt = new Date();
    loginManager.saveAccountDirectly(mockAccount);
    logger.log(`Mock Account prepared: ${mockAccount.id}`);

    // Create a new Article
    const testArticle: Article = {
      id: 'test-art-101',
      title: 'How Clean Architecture Enhances Electron App Scale',
      subtitle: 'Designing resilient platforms with DDD and TypeScript',
      content: 'This is the rich content representing our system documentation...',
      markdown: '# How Clean Architecture Enhances Electron App Scale\n\nThis is markdown text.',
      tags: ['TypeScript', 'Architecture', 'Electron'],
      images: [],
      aiGenerated: true,
      publishStatus: PublishStatus.DRAFT,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    await articleRepo.save(testArticle);
    logger.log(`Draft Article saved: ${testArticle.id}`);

    // 9. Schedule Article for publishing
    logger.log('Scheduling article for publication...');
    const task = await scheduler.schedule(testArticle.id, mockAccount.id, {
      priority: 10,
      maxRetries: 3
    });
    
    logger.log(`Publication task queued: ID=${task.id}, Status=${task.status}`);

    // Allow scheduler to run briefly before closing (in a real Electron app, this runs continuously)
    await new Promise((resolve) => setTimeout(resolve, 3000));
    
    // Shutting down resources gracefully
    logger.log('Gracefully shutting down services...');
    scheduler.shutdown();
    await browserManager.shutdown();
    await db.close();
    logger.log('Bootstrap workflow completed.');

  } catch (error: any) {
    logger.error('Bootstrapping failed:', error.message);
  }
}

// Execute bootstrap
if (require.main === module) {
  bootstrap();
}
