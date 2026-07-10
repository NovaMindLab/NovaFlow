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
import { loadEnv } from './common/env';
import { chromium, Page } from 'playwright';
import * as path from 'path';

const logger = new Logger('MainBootstrap');

async function bootstrap() {
  loadEnv();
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
    const loginManager = new AppLoginManager(browserManager, undefined, db);
    for (const adapter of platformRegistry.getAllAdapters()) {
      loginManager.registerPlatformAdapter(adapter.platformId, adapter);
    }
    logger.log('Login Manager configured with Platform adapters.');

    // 6. Initialize AI and Image Utilities
    const aiProvider = AIFactory.createProvider('gemini'); // Default to Gemini
    
    // Load saved Gemini Key if any
    try {
      const savedKeySetting = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['gemini_api_key']);
      if (savedKeySetting && savedKeySetting.value) {
        (aiProvider as any).setApiKey(savedKeySetting.value);
        logger.log('Loaded saved Gemini API Key from database.');
      }
    } catch (dbErr: any) {
      console.warn('[System] Failed to load settings from DB:', dbErr.message);
    }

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

    // 8. Launch Local Web UI Console Dashboard via Playwright (headful in App Mode)
    console.log('[System] Launching visual console browser window...');
    const appProfilePath = path.resolve(process.cwd(), 'profiles/gui_profile');
    const context = await chromium.launchPersistentContext(appProfilePath, {
      headless: false, // Must be false to show the dashboard page
      viewport: null, // Setting viewport to null enables responsive resizing with window size
      args: [
        `--app=file://${path.resolve(process.cwd(), 'src/common/dashboard.html')}`,
        '--window-size=1200,800'
      ] // Launch in standalone app mode (no address bar or tabs)
    });

    // Reuse the standalone page automatically created by the --app launch argument
    let page = context.pages()[0];
    if (!page) {
      page = await context.newPage();
      await page.goto('file://' + path.resolve(process.cwd(), 'src/common/dashboard.html'));
    }

    // Handle clean process termination when dashboard window is closed
    page.on('close', async () => {
      console.log('[System] Dashboard window closed. Shutting down daemon...');
      scheduler.shutdown();
      await browserManager.shutdown();
      await db.close();
      await context.close();
      process.exit(0);
    });

    // Helper to log to dashboard console UI
    const logToDashboard = async (msg: string, type: 'system' | 'success' | 'warning' | 'error' = 'system') => {
      try {
        if (!page.isClosed()) {
          await page.evaluate(({ message, type }) => {
            if ((window as any).appendLog) {
              (window as any).appendLog(message, type);
            }
          }, { message: msg, type });
        }
      } catch (err) {
        // Safe check if page closed
      }
    };

    // Override console output to direct logs to GUI terminal in real-time
    const originalConsoleLog = console.log;
    const originalConsoleWarn = console.warn;
    const originalConsoleError = console.error;

    console.log = (...args: any[]) => {
      originalConsoleLog(...args);
      const msg = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : arg).join(' ');
      logToDashboard(msg, 'system');
    };

    console.warn = (...args: any[]) => {
      originalConsoleWarn(...args);
      const msg = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : arg).join(' ');
      logToDashboard(msg, 'warning');
    };

    console.error = (...args: any[]) => {
      originalConsoleError(...args);
      const msg = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : arg).join(' ');
      logToDashboard(msg, 'error');
    };

    // Expose RPC Node function APIs to the browser window context
    await page.exposeFunction('getAccountsState', async () => {
      const toutiao = await loginManager.getAccountFromDb('toutiao_developer_one');
      const juejin = await loginManager.getAccountFromDb('juejin_developer_one');
      return { toutiao, juejin };
    });

    await page.exposeFunction('handleGetArticles', async () => {
      try {
        const articles = await articleRepo.list();
        const enrichedArticles = [];
        for (const art of articles) {
          const tasks = await db.all('SELECT accountId, status FROM publish_tasks WHERE articleId = ?', [art.id]) as any[];
          const publishedPlatforms = tasks
            .filter(t => t.status === 'SUCCESS')
            .map(t => t.accountId.split('_')[0]); // e.g. 'toutiao', 'juejin'
          enrichedArticles.push({
            ...art,
            publishedPlatforms
          });
        }
        return enrichedArticles;
      } catch (err: any) {
        console.error(`[Database] Failed to list articles: ${err.message}`);
        return [];
      }
    });

    await page.exposeFunction('handleLogin', async (platformId: string) => {
      const username = 'developer_one';
      const accountId = `${platformId}_${username}`;
      
      console.log(`[Login] Launching manual QR scan browser login for platform: ${platformId}...`);
      
      try {
        const account = await loginManager.createProfile(platformId, username);
        await loginManager.launchInteractiveLogin(platformId, account.id);
        
        const loggedIn = await loginManager.detectLoginStatus(account.id);
        if (loggedIn) {
          const finalAccount = await loginManager.getAccountFromDb(account.id);
          console.log(`[Login] Success! Logged in as: ${finalAccount?.nickname || 'Unknown'}`);
          // Send update event to the GUI
          await page.evaluate(({ platformId, state }) => {
            (window as any).updatePlatformCard(platformId, state);
          }, { platformId, state: finalAccount });
        } else {
          console.error(`[Login] Failed to verify login for platform ${platformId}.`);
        }
      } catch (err: any) {
        console.error(`[Login] Interactive login crashed: ${err.message}`);
      }
    });

    await page.exposeFunction('handleGenerate', async (prompt: string) => {
      console.log(`[AI] Generating article structure for prompt: "${prompt}"...`);
      
      const systemPrompt = `你是一个资深的科技/自媒体文章写作专家。请根据用户的创作提示词，生成一篇高质量的文章。\n` +
        `用户提示词：${prompt}\n\n` +
        `请返回一个 JSON 对象，必须包含以下字段：\n` +
        `- title: 吸引人的文章标题（30字以内）\n` +
        `- content: 文章的完整 Markdown 格式正文（800字以上，结构清晰，包含小标题，段落分明）\n` +
        `- tags: 3个相关的标签（字符串数组）\n\n` +
        `请确保只返回满足上述格式的纯 JSON 数据，不能有 markdown codeblock 包裹。`;
        
      try {
        const responseText = await aiProvider.generate(systemPrompt, {
          responseMimeType: 'application/json'
        });
        
        console.log('[AI] Successfully received JSON response from Gemini API.');
        
        // Strip markdown backticks if any
        let cleanJson = responseText.trim();
        if (cleanJson.startsWith('```json')) {
          cleanJson = cleanJson.substring(7);
        }
        if (cleanJson.startsWith('```')) {
          cleanJson = cleanJson.substring(3);
        }
        if (cleanJson.endsWith('```')) {
          cleanJson = cleanJson.substring(0, cleanJson.length - 3);
        }
        cleanJson = cleanJson.trim();

        const parsed = JSON.parse(cleanJson);
        const testArticle: Article = {
          id: `art-${Date.now()}`,
          title: parsed.title || 'AI Generated Title',
          subtitle: parsed.title || 'AI Generated Subtitle',
          content: parsed.content || 'AI Generated Content...',
          markdown: parsed.content || 'AI Generated Content...',
          tags: parsed.tags || ['AI', 'Tech'],
          images: [],
          aiGenerated: true,
          publishStatus: PublishStatus.DRAFT,
          createdAt: new Date(),
          updatedAt: new Date()
        };
        await articleRepo.save(testArticle);
        console.log(`[AI] Successfully persisted generated article to database draft repository: ${testArticle.id}`);
        return testArticle;

      } catch (err: any) {
        console.error(`[AI] Error during generation: ${err.message}`);
        // Fallback article if Gemini call fails (e.g. no network or invalid key during development)
        const fallbackArticle: Article = {
          id: `art-${Date.now()}`,
          title: `How to Optimize Electron Apps (Generated for: ${prompt})`,
          content: `This is a fallback generated article.\n\n## Section 1\nClean architecture avoids folder locks. Here is some content about the prompt "${prompt}".\n\n## Section 2\nAlways separate your UI rendering from your node process logic using solid RPC patterns.`,
          tags: ['Electron', 'Clean Architecture', 'Fallback'],
          images: [],
          aiGenerated: true,
          publishStatus: PublishStatus.DRAFT,
          createdAt: new Date(),
          updatedAt: new Date()
        };
        await articleRepo.save(fallbackArticle);
        console.log(`[AI] Saved fallback generated article to database draft repository: ${fallbackArticle.id}`);
        return fallbackArticle;
      }
    });

    await page.exposeFunction('handlePublish', async (platformId: string, articleId: string) => {
      const username = 'developer_one';
      const accountId = `${platformId}_${username}`;
      
      console.log(`[Publish] Preparing distribution pipeline on platform: ${platformId} for article ID: ${articleId}...`);
      
      const account = await loginManager.getAccountFromDb(accountId);
      if (!account || account.isExpired) {
        console.error(`[Publish] Error: Account ${accountId} is not logged in or session has expired.`);
        return;
      }

      const testArticle = await articleRepo.findById(articleId);
      if (!testArticle) {
        console.error(`[Publish] Error: Article with ID ${articleId} not found in DB.`);
        return;
      }

      // Schedule Task
      console.log('[Scheduler] Scheduling task in background queue...');
      const task = await scheduler.schedule(testArticle.id, account.id, {
        priority: 10,
        maxRetries: 1,
        skipAI: true  // 直接发布库里的文章，跳过 AI 润色/SEO，节省配额
      });
      
      console.log(`[Scheduler] Task scheduled. ID: ${task.id}, Status: ${task.status}`);

      // Wait for task completion
      let waitElapsed = 0;
      const maxTaskWait = 90000; // 90 seconds
      while (task.status === 'PENDING' || task.status === 'RUNNING') {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        waitElapsed += 1000;
        
        const refreshedTask = (scheduler as any).getTask(task.id);
        if (refreshedTask) {
          task.status = refreshedTask.status;
          if (refreshedTask.errorMessage) {
            task.errorMessage = refreshedTask.errorMessage;
          }
        }
        
        if (waitElapsed >= maxTaskWait) {
          console.warn('[Scheduler] Distribution task timed out.');
          break;
        }
      }
      
      if (task.status === 'SUCCESS') {
        console.log(`[Publish] SUCCESS: Article distributed successfully to ${platformId}!`);
      } else {
        console.error(`[Publish] FAILED: Publication failed: ${task.errorMessage || 'Unknown Error'}`);
      }
    });

    await page.exposeFunction('getGeminiKey', async () => {
      try {
        const setting = await db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', ['gemini_api_key']);
        return setting?.value || '';
      } catch (err: any) {
        console.error(`[Database] Failed to get Gemini API key: ${err.message}`);
        return '';
      }
    });

    await page.exposeFunction('saveGeminiKey', async (key: string) => {
      try {
        await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['gemini_api_key', key.trim()]);
        (aiProvider as any).setApiKey(key.trim());
        console.log('[System] Gemini API Key successfully saved and updated in-memory!');
        return { success: true };
      } catch (err: any) {
        console.error(`[Database] Failed to save Gemini API key: ${err.message}`);
        return { success: false, error: err.message };
      }
    });

    console.log('[System] Console dashboard ready.');
    // Keep node loop open
    await new Promise(() => {});

  } catch (error: any) {
    logger.error('Bootstrapping failed:', error.message);
  }
}

// Execute bootstrap
if (require.main === module) {
  bootstrap();
}
