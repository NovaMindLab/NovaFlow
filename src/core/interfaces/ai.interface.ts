export interface AIOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  [key: string]: any;
}

export interface SEOOptimizationResult {
  title: string;
  content: string;
  keywords: string[];
  description: string;
}

export interface AIProvider {
  providerName: string; // e.g. 'openai', 'deepseek', 'gemini', 'claude', 'local'
  
  generate(prompt: string, options?: AIOptions): Promise<string>;
  
  rewrite(text: string, instructions?: string, options?: AIOptions): Promise<string>;
  
  translate(text: string, targetLanguage: string, options?: AIOptions): Promise<string>;
  
  summary(text: string, length?: number, options?: AIOptions): Promise<string>;
  
  seoOptimize(text: string, keywords: string[], options?: AIOptions): Promise<SEOOptimizationResult>;
  
  titleGenerate(content: string, count?: number, options?: AIOptions): Promise<string[]>;
}
