import { PlatformAdapter } from '../core/interfaces/platform.interface';
import { BrowserManager } from '../core/interfaces/browser.interface';
import { JuejinPlatformAdapter } from './adapters/juejin.adapter';
import { ToutiaoPlatformAdapter } from './adapters/toutiao.adapter';

export class PlatformRegistry {
  private adapters: Map<string, PlatformAdapter> = new Map();

  constructor(browserManager: BrowserManager) {
    // Register built-in platform adapters
    this.register(new JuejinPlatformAdapter(browserManager));
    this.register(new ToutiaoPlatformAdapter(browserManager));
  }

  register(adapter: PlatformAdapter) {
    this.adapters.set(adapter.platformId, adapter);
    console.log(`[PlatformRegistry] Registered adapter for: ${adapter.platformId}`);
  }

  getAdapter(platformId: string): PlatformAdapter | undefined {
    return this.adapters.get(platformId);
  }

  getAllAdapters(): PlatformAdapter[] {
    return Array.from(this.adapters.values());
  }
}
