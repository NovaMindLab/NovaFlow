import { AIProvider, AIOptions, SEOOptimizationResult } from '../../core/interfaces/ai.interface';

export class BaseAIProvider implements AIProvider {
  providerName: string;

  constructor(providerName: string) {
    this.providerName = providerName;
  }

  async generate(prompt: string, options?: AIOptions): Promise<string> {
    console.log(`[AI: ${this.providerName}] Generating content with prompt length: ${prompt.length}`);
    // Mock generation for compilation / architecture demonstration
    return `[Generated Content from ${this.providerName}] Content for prompt: "${prompt}". Generated at ${new Date().toISOString()}`;
  }

  async rewrite(text: string, instructions?: string, options?: AIOptions): Promise<string> {
    console.log(`[AI: ${this.providerName}] Rewriting content`);
    return `[Polished Content] ${text}\n\n(Polished based on instruction: "${instructions ?? 'None'}")`;
  }

  async translate(text: string, targetLanguage: string, options?: AIOptions): Promise<string> {
    console.log(`[AI: ${this.providerName}] Translating content to ${targetLanguage}`);
    return `[Translated to ${targetLanguage}] ${text}`;
  }

  async summary(text: string, length?: number, options?: AIOptions): Promise<string> {
    console.log(`[AI: ${this.providerName}] Summarizing content`);
    return text.substring(0, length || 100) + '...';
  }

  async seoOptimize(text: string, keywords: string[], options?: AIOptions): Promise<SEOOptimizationResult> {
    console.log(`[AI: ${this.providerName}] Optimizing SEO elements`);
    return {
      title: `【SEO Optimized】Awesome Guide with ${keywords.join(', ')}`,
      content: `${text}\n\n<!-- SEO keywords: ${keywords.join(', ')} -->`,
      keywords: [...keywords, 'AI Publisher', 'NovaFlow'],
      description: `Automatically optimized content summary mentioning ${keywords.join(', ')}.`
    };
  }

  async titleGenerate(content: string, count: number = 3, options?: AIOptions): Promise<string[]> {
    console.log(`[AI: ${this.providerName}] Generating titles`);
    return Array.from({ length: count }, (_, i) => `Option ${i + 1}: How to Master AI Publishing easily`);
  }
}

export class OpenAIProvider extends BaseAIProvider {
  constructor() {
    super('openai');
  }
}

export class DeepSeekProvider extends BaseAIProvider {
  constructor() {
    super('deepseek');
  }
}

export class GeminiProvider extends BaseAIProvider {
  constructor() {
    super('gemini');
  }
}

export class ClaudeProvider extends BaseAIProvider {
  constructor() {
    super('claude');
  }
}

export class LocalAIProvider extends BaseAIProvider {
  constructor() {
    super('local');
  }
}

export class AIFactory {
  static createProvider(providerName: string): AIProvider {
    switch (providerName.toLowerCase()) {
      case 'openai':
        return new OpenAIProvider();
      case 'deepseek':
        return new DeepSeekProvider();
      case 'gemini':
        return new GeminiProvider();
      case 'claude':
        return new ClaudeProvider();
      case 'local':
        return new LocalAIProvider();
      default:
        throw new Error(`Unsupported AI Provider: ${providerName}`);
    }
  }
}
