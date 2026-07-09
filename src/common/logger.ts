import { SecurityUtils } from './security';

export class Logger {
  private context: string;

  constructor(context: string) {
    this.context = context;
  }

  log(message: string, ...args: any[]) {
    const sanitizedMsg = SecurityUtils.desensitize(message);
    const sanitizedArgs = args.map(arg => 
      typeof arg === 'string' ? SecurityUtils.desensitize(arg) : arg
    );
    console.log(`[LOG][${this.context}] ${sanitizedMsg}`, ...sanitizedArgs);
  }

  warn(message: string, ...args: any[]) {
    const sanitizedMsg = SecurityUtils.desensitize(message);
    const sanitizedArgs = args.map(arg => 
      typeof arg === 'string' ? SecurityUtils.desensitize(arg) : arg
    );
    console.warn(`[WARN][${this.context}] ${sanitizedMsg}`, ...sanitizedArgs);
  }

  error(message: string, ...args: any[]) {
    const sanitizedMsg = SecurityUtils.desensitize(message);
    const sanitizedArgs = args.map(arg => 
      typeof arg === 'string' ? SecurityUtils.desensitize(arg) : arg
    );
    console.error(`[ERROR][${this.context}] ${sanitizedMsg}`, ...sanitizedArgs);
  }
}
