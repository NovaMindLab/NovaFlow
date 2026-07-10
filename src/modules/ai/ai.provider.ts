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
  private apiKey: string;
  private model: string;

  constructor() {
    super('gemini');
    this.apiKey = process.env.GEMINI_API_KEY || '';
    this.model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  }

  setApiKey(key: string) {
    this.apiKey = key;
  }

  async generate(prompt: string, options?: AIOptions): Promise<string> {
    const key = options?.apiKey || this.apiKey;
    const modelName = options?.model || this.model;

    if (!key) {
      console.warn('[GeminiProvider] Warning: GEMINI_API_KEY is not configured. Falling back to mock generation.');
      return super.generate(prompt, options);
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${key}`;

    try {
      const payload: any = {
        contents: [
          {
            parts: [{ text: prompt }]
          }
        ]
      };

      if (options?.responseMimeType) {
        payload.generationConfig = {
          responseMimeType: options.responseMimeType
        };
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API HTTP ${response.status}: ${errorText}`);
      }

      const data = await response.json() as any;
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) {
        throw new Error('Gemini API returned an empty response or invalid structure.');
      }
      return text;
    } catch (error: any) {
      console.error(`[GeminiProvider] Error generating content:`, error.message);
      throw error;
    }
  }

  async rewrite(text: string, instructions?: string, options?: AIOptions): Promise<string> {
    const prompt = `你是一个专业的自媒体内容创作者和润色专家。请对以下文章内容进行润色和文笔优化，使其更加通顺、生动、符合自媒体风格。\n` +
      `修改指令：${instructions || '无'}\n\n` +
      `待润色的文章内容：\n${text}\n\n` +
      `请仅输出润色后的正文内容，不要包含任何前导语、解释或 Markdown 格式包裹（除非是正文本身的排版格式）：`;
    return this.generate(prompt, options);
  }

  async translate(text: string, targetLanguage: string, options?: AIOptions): Promise<string> {
    const prompt = `请将以下文本翻译为 [${targetLanguage}]，确保翻译地道、流畅且符合专业语境。只需输出翻译后的文本，不要带有任何额外的解释、说明或包裹符号：\n\n${text}`;
    return this.generate(prompt, options);
  }

  async summary(text: string, length?: number, options?: AIOptions): Promise<string> {
    const prompt = `请为以下文本生成一份精简的摘要，长度控制在 ${length || 100} 字以内。只需返回摘要本身：\n\n${text}`;
    return this.generate(prompt, options);
  }

  async seoOptimize(text: string, keywords: string[], options?: AIOptions): Promise<SEOOptimizationResult> {
    const prompt = `你是一个资深的 SEO 专家。请对以下文章进行 SEO 优化，并提供优化后的标题、优化后的正文、核心关键词列表以及一段网页元描述 (meta description)。\n` +
      `目标 SEO 关键词：${keywords.join(', ')}\n\n` +
      `文章内容：\n${text}\n\n` +
      `请按 JSON 格式严格返回以下字段。必须返回合法的 JSON 字符串，不要包含任何 markdown 块标记（如 \`\`\`json 标记），只返回纯 JSON：\n` +
      `{\n` +
      `  "title": "优化后的文章标题",\n` +
      `  "content": "优化后的文章正文内容",\n` +
      `  "keywords": ["关键词1", "关键词2"],\n` +
      `  "description": "网页 SEO 元描述"\n` +
      `}`;

    const responseJsonStr = await this.generate(prompt, { ...options, responseMimeType: 'application/json' });
    try {
      const cleaned = responseJsonStr.replace(/```json/g, '').replace(/```/g, '').trim();
      return JSON.parse(cleaned) as SEOOptimizationResult;
    } catch (error) {
      console.warn('[GeminiProvider] Failed to parse SEO JSON response, returning fallback parsing.', error);
      return {
        title: `【SEO】${text.substring(0, 20)}`,
        content: text,
        keywords: keywords,
        description: text.substring(0, 100)
      };
    }
  }

  async titleGenerate(content: string, count: number = 3, options?: AIOptions): Promise<string[]> {
    const prompt = `请根据以下文章正文内容，生成 ${count} 个非常有吸引力、能带来高点击率的爆款标题。\n` +
      `请仅以 JSON 数组（字符串数组）的格式返回标题列表，例如：["标题1", "标题2"]。不要包含 markdown 的 \`\`\`json 包裹标记，只返回纯 JSON 数组：\n\n` +
      `文章内容：\n${content}`;

    const responseJsonStr = await this.generate(prompt, { ...options, responseMimeType: 'application/json' });
    try {
      const cleaned = responseJsonStr.replace(/```json/g, '').replace(/```/g, '').trim();
      return JSON.parse(cleaned) as string[];
    } catch (error) {
      console.warn('[GeminiProvider] Failed to parse title JSON response, returning fallback.', error);
      return [`爆款标题：${content.substring(0, 15)}`];
    }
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
