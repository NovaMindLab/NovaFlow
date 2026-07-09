import * as fs from 'fs';
import * as path from 'path';

/**
 * Loads key-value pairs from a local .env file in the current working directory
 * and writes them to process.env.
 */
export function loadEnv(): void {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    console.log('[Env] No .env file found in working directory.');
    return;
  }

  try {
    const content = fs.readFileSync(envPath, 'utf-8');
    const lines = content.split('\n');

    let count = 0;
    for (const line of lines) {
      const trimmed = line.trim();
      // Skip empty lines or comments
      if (!trimmed || trimmed.startsWith('#')) {
        continue;
      }

      const separatorIndex = trimmed.indexOf('=');
      if (separatorIndex > 0) {
        const key = trimmed.substring(0, separatorIndex).trim();
        let value = trimmed.substring(separatorIndex + 1).trim();

        // Strip surrounding single/double quotes if present
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.substring(1, value.length - 1);
        }

        process.env[key] = value;
        count++;
      }
    }
    console.log(`[Env] Loaded ${count} environment variables from .env file.`);
  } catch (error: any) {
    console.error('[Env] Error reading .env file:', error.message);
  }
}
