import { TaskWorker, PublishTask } from '../../core/interfaces/scheduler.interface';
import { ArticleRepository } from '../../core/interfaces/article.interface';
import { LoginManager } from '../../core/interfaces/account.interface';
import { PlatformAdapter } from '../../core/interfaces/platform.interface';
import { PublishPipeline } from '../publish/publish.pipeline';
import { AIProvider } from '../../core/interfaces/ai.interface';
import { ImageUploader, ImageProcessor } from '../../core/interfaces/image.interface';
import { EventBus } from '../../core/interfaces/eventbus.interface';

export class PublishTaskWorker implements TaskWorker {
  private articleRepo: ArticleRepository;
  private loginManager: LoginManager;
  private platformAdapters: Map<string, PlatformAdapter>;
  private aiProvider?: AIProvider;
  private imageUploader?: ImageUploader;
  private imageProcessor?: ImageProcessor;
  private eventBus?: EventBus;

  constructor(options: {
    articleRepo: ArticleRepository;
    loginManager: LoginManager;
    platformAdapters: Map<string, PlatformAdapter>;
    aiProvider?: AIProvider;
    imageUploader?: ImageUploader;
    imageProcessor?: ImageProcessor;
    eventBus?: EventBus;
  }) {
    this.articleRepo = options.articleRepo;
    this.loginManager = options.loginManager;
    this.platformAdapters = options.platformAdapters;
    this.aiProvider = options.aiProvider;
    this.imageUploader = options.imageUploader;
    this.imageProcessor = options.imageProcessor;
    this.eventBus = options.eventBus;
  }

  async run(task: PublishTask): Promise<void> {
    console.log(`[Worker] Fetching resources for task: ${task.id}`);
    
    // 1. Fetch Article
    const article = await this.articleRepo.findById(task.articleId);
    if (!article) {
      throw new Error(`Article not found: ${task.articleId}`);
    }

    // 2. Fetch Account
    // We cast LoginManager to AppLoginManager to fetch details or retrieve from DB
    const accountManager = this.loginManager as any;
    let account = accountManager.getAccount ? accountManager.getAccount(task.accountId) : null;
    if (!account && accountManager.getAccountFromDb) {
      account = await accountManager.getAccountFromDb(task.accountId);
    }
    if (!account) {
      throw new Error(`Account not found: ${task.accountId}`);
    }

    // Check login expiration
    const isLoginValid = await this.loginManager.detectLoginStatus(task.accountId);
    if (!isLoginValid) {
      throw new Error(`Login state expired for account ${account.username}. Please re-authenticate.`);
    }

    // 3. Fetch Platform Adapter
    const adapter = this.platformAdapters.get(account.platformId);
    if (!adapter) {
      throw new Error(`Platform adapter not found for platform: ${account.platformId}`);
    }

    // 4. Instantiate Pipeline & Run
    const pipeline = new PublishPipeline({
      article,
      account,
      adapter,
      aiProvider: this.aiProvider,
      imageUploader: this.imageUploader,
      imageProcessor: this.imageProcessor,
      eventBus: this.eventBus,
      skipAI: task.skipAI ?? false
    });

    try {
      await pipeline.execute();
      
      // Save changes back to repository (like uploaded image URLs, final status, etc.)
      await this.articleRepo.save(article);
    } catch (error) {
      // Save updated failure status
      await this.articleRepo.save(article);
      throw error; // Rethrow to Scheduler to update task status
    }
  }
}
