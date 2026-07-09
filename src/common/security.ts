import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const SALT_LENGTH = 16;
const KEY_LENGTH = 32;
const ITERATIONS = 10000;

/**
 * Derives a key from a master password (in a real app, this could be stored securely in Electron keytar / system keychain)
 */
function deriveKey(password: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha256');
}

export class SecurityUtils {
  private masterKey: string;

  constructor(masterKey?: string) {
    // In production, load this from system keychain (e.g., node-keytar or electron safeStorage)
    this.masterKey = masterKey || process.env.APP_SECRET || 'nova-flow-default-secret-key-32chars!';
  }

  /**
   * Encrypts a string value using AES-256-GCM
   */
  encrypt(text: string): string {
    const iv = crypto.randomBytes(IV_LENGTH);
    const salt = crypto.randomBytes(SALT_LENGTH);
    const key = deriveKey(this.masterKey, salt);

    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag().toString('hex');

    // Return everything needed to decrypt as a single colon-separated hex string
    return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag}:${encrypted}`;
  }

  /**
   * Decrypts an AES-256-GCM encrypted string
   */
  decrypt(encryptedData: string): string {
    const parts = encryptedData.split(':');
    if (parts.length !== 4) {
      throw new Error('Invalid encrypted data format');
    }

    const salt = Buffer.from(parts[0], 'hex');
    const iv = Buffer.from(parts[1], 'hex');
    const authTag = Buffer.from(parts[2], 'hex');
    const encryptedText = parts[3];

    const key = deriveKey(this.masterKey, salt);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Desensitizes standard sensitive logs like cookie strings, Authorization tokens, and passwords
   */
  static desensitize(text: string): string {
    if (!text) return text;
    let desensitized = text;

    // Redact cookie values: replace "session_id=abcdef12345" with "session_id=********"
    desensitized = desensitized.replace(/(cookie|session_id|sid|token|auth|password|pwd|secret|key|api_key|apikey)(["']?\s*[:=]\s*["']?)([^"';\s&]+)/ig, '$1$2********');

    // Redact Bearer tokens
    desensitized = desensitized.replace(/(Bearer\s+)([a-zA-Z0-9_\-\.]+)/ig, '$1********');

    return desensitized;
  }
}
