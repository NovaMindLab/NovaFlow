import { Article, PublishStatus } from '../../core/interfaces/article.interface';
import { Account } from '../../core/interfaces/account.interface';
import { PlatformAdapter } from '../../core/interfaces/platform.interface';
import { AIProvider } from '../../core/interfaces/ai.interface';
import { ImageUploader, ImageProcessor } from '../../core/interfaces/image.interface';
import { EventBus } from '../../core/interfaces/eventbus.interface';

export interface PipelineContext {
  article: Article;
  account: Account;
  adapter: PlatformAdapter;
  aiProvider?: AIProvider;
  imageUploader?: ImageUploader;
  imageProcessor?: ImageProcessor;
  eventBus?: EventBus;
  /** 跳过 AI 润色/SEO 优化步骤，直接发布库里已有的文章 */
  skipAI?: boolean;
}

export class PublishPipeline {
  private context: PipelineContext;

  constructor(context: PipelineContext) {
    this.context = context;
  }

  /**
   * Executes the full content publishing pipeline.
   */
  async execute(): Promise<void> {
    const { article, eventBus } = this.context;

    try {
      console.log(`Starting Publish Pipeline for Article: "${article.title}" [ID: ${article.id}]`);
      
      // State transition: DRAFT -> REVIEW
      this.transitionState(PublishStatus.REVIEW);

      // Step 1: AI Generation / Rewrite (if requested/aiGenerated is false but flagged)
      await this.runStep('AI Generation', () => this.stepAIGenerate());

      // Step 2: Content Review
      await this.runStep('Content Review', () => this.stepReview());

      // Step 3: SEO Optimization
      await this.runStep('SEO Optimization', () => this.stepSEOOptimize());

      // Step 4: Sensitive Words Check
      await this.runStep('Sensitive Words Check', () => this.stepSensitiveWordsCheck());

      // State transition: REVIEW -> READY
      this.transitionState(PublishStatus.READY);

      // Step 5: Cover Image Generation
      await this.runStep('Cover Image Generation', () => this.stepGenerateCover());

      // Step 6: Process & Upload Images
      await this.runStep('Process & Upload Images', () => this.stepUploadImages());

      // State transition: READY -> PUBLISHING
      this.transitionState(PublishStatus.PUBLISHING);

      // Step 7, 8: Fill Platform Form & Publish
      const result = await this.runStep('Platform Publish', () => this.stepPlatformPublish());

      // State transition: PUBLISHING -> PUBLISHED
      this.transitionState(PublishStatus.PUBLISHED);
      
      if (eventBus) {
        await eventBus.publish('article:published', { articleId: article.id, result });
      }

      console.log(`Publish Pipeline completed successfully for article ${article.id}`);
    } catch (error: any) {
      console.error(`Pipeline failed at step. Error: ${error.message}`);
      
      // State transition: -> FAILED
      this.transitionState(PublishStatus.FAILED);
      
      if (eventBus) {
        await eventBus.publish('article:failed', { articleId: article.id, error: error.message });
      }
      
      throw error; // Propagate to Scheduler worker to schedule retry
    }
  }

  private transitionState(newStatus: PublishStatus) {
    const oldStatus = this.context.article.publishStatus;
    
    // Validate state machine transitions
    let valid = false;
    switch (oldStatus) {
      case PublishStatus.DRAFT:
        valid = newStatus === PublishStatus.REVIEW;
        break;
      case PublishStatus.REVIEW:
        valid = newStatus === PublishStatus.READY || newStatus === PublishStatus.FAILED;
        break;
      case PublishStatus.READY:
        valid = newStatus === PublishStatus.PUBLISHING || newStatus === PublishStatus.FAILED;
        break;
      case PublishStatus.PUBLISHING:
        valid = newStatus === PublishStatus.PUBLISHED || newStatus === PublishStatus.FAILED;
        break;
      case PublishStatus.FAILED:
        valid = newStatus === PublishStatus.RETRY || newStatus === PublishStatus.REVIEW;
        break;
      case PublishStatus.RETRY:
        valid = newStatus === PublishStatus.PUBLISHING || newStatus === PublishStatus.FAILED;
        break;
      case PublishStatus.PUBLISHED:
        valid = false; // Terminal state
        break;
    }

    // Allow overriding or bypass for retry setup
    if (newStatus === PublishStatus.FAILED) {
      valid = true;
    }

    if (!valid && oldStatus !== newStatus) {
      console.warn(`Invalid state transition attempted: ${oldStatus} -> ${newStatus}`);
    }

    this.context.article.publishStatus = newStatus;
    this.context.article.updatedAt = new Date();
    console.log(`Article [${this.context.article.id}] state transitioned: ${oldStatus} -> ${newStatus}`);
  }

  private async runStep<T>(stepName: string, action: () => Promise<T>): Promise<T> {
    console.log(`Running pipeline step: [${stepName}]`);
    let retries = 0;
    const maxRetries = 2; // local retry per step before crashing the whole pipeline
    
    while (true) {
      try {
        return await action();
      } catch (err: any) {
        retries++;
        if (retries > maxRetries) {
          console.error(`Step [${stepName}] failed after ${retries} attempts.`);
          throw err;
        }
        console.warn(`Step [${stepName}] failed: ${err.message}. Retrying (${retries}/${maxRetries})...`);
        await new Promise((resolve) => setTimeout(resolve, 1000 * retries));
      }
    }
  }

  // --- Step Implementations ---

  private async stepAIGenerate(): Promise<void> {
    if (this.context.skipAI) {
      console.log('[Pipeline] skipAI=true: skipping AI rewrite step.');
      return;
    }
    if (this.context.article.aiGenerated && this.context.aiProvider) {
      console.log('Article already marked as AI generated, running rewrite/polish');
      const polished = await this.context.aiProvider.rewrite(this.context.article.content, '润色文章，使其更加通顺生动，符合中文自媒体风格。');
      this.context.article.content = polished;
    }
  }

  private async stepReview(): Promise<void> {
    // In automated pipeline, we perform programmatic checks
    // In interactive app, this would pause and wait for user toggle
    if (!this.context.article.title || this.context.article.title.length < 5) {
      throw new Error('Review failed: Title is missing or too short.');
    }
    if (!this.context.article.content || this.context.article.content.length < 50) {
      throw new Error('Review failed: Article content is too short.');
    }
  }

  private async stepSEOOptimize(): Promise<void> {
    if (this.context.skipAI) {
      console.log('[Pipeline] skipAI=true: skipping SEO optimization step.');
      return;
    }
    if (this.context.aiProvider) {
      console.log('Optimizing SEO elements with AI');
      const result = await this.context.aiProvider.seoOptimize(
        this.context.article.content,
        this.context.article.tags
      );
      this.context.article.title = result.title || this.context.article.title;
      this.context.article.content = result.content || this.context.article.content;
    }
  }

  private async stepSensitiveWordsCheck(): Promise<void> {
    const sensitiveWords = ['违禁词A', '虚假广告词B', '暴利诈骗'];
    const textToCheck = `${this.context.article.title} ${this.context.article.content}`;
    
    for (const word of sensitiveWords) {
      if (textToCheck.includes(word)) {
        throw new Error(`Sensitive word detected: "${word}". Publishing blocked.`);
      }
    }
  }

  private async stepGenerateCover(): Promise<void> {
    if (!this.context.article.cover && this.context.imageProcessor) {
      console.log('Generating auto cover image');
      const coverPath = await this.context.imageProcessor.generateTextCover(
        this.context.article.title,
        this.context.article.subtitle
      );
      this.context.article.cover = coverPath;
    }
  }

  private async stepUploadImages(): Promise<void> {
    const { imageUploader, imageProcessor, article, account } = this.context;
    if (!imageUploader) return;

    // Process cover if local
    if (article.cover && !article.cover.startsWith('http')) {
      let coverToUpload = article.cover;
      if (imageProcessor) {
        coverToUpload = await imageProcessor.compress(article.cover, { maxSizeBytes: 2 * 1024 * 1024 });
      }
      console.log(`Uploading cover image: ${coverToUpload}`);
      const remoteCoverUrl = await imageUploader.upload(coverToUpload, account.id);
      article.cover = remoteCoverUrl;
    }

    // Process article body images
    const uploadedImages: string[] = [];
    for (let i = 0; i < article.images.length; i++) {
      const imgPath = article.images[i];
      if (imgPath.startsWith('http')) {
        uploadedImages.push(imgPath);
        continue;
      }
      
      let processedPath = imgPath;
      if (imageProcessor) {
        processedPath = await imageProcessor.compress(imgPath, { maxSizeBytes: 2 * 1024 * 1024 });
      }
      
      console.log(`Uploading body image (${i + 1}/${article.images.length}): ${processedPath}`);
      const remoteUrl = await imageUploader.upload(processedPath, account.id);
      
      // Update image URL in body content (simple text replace)
      article.content = article.content.replace(imgPath, remoteUrl);
      uploadedImages.push(remoteUrl);
    }
    article.images = uploadedImages;
  }

  private async stepPlatformPublish(): Promise<any> {
    const { article, account, adapter } = this.context;
    
    // Invoke adapter to interact with the platform page and submit form
    const result = await adapter.publish(article, account);
    
    if (!result.success) {
      throw new Error(`Platform adapter returned failure: ${result.errorMessage || 'Unknown Error'}`);
    }
    
    return result;
  }
}
