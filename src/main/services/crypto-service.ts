import { safeStorage } from 'electron';
import { logger } from './logger';

const MODULE = 'CryptoService';

/**
 * Encrypts a plaintext string using Electron's safeStorage (OS keychain-backed).
 * Returns a base64-encoded ciphertext suitable for storing in SQLite.
 */
export function encrypt(plaintext: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    logger.error(MODULE, 'OS encryption unavailable — safeStorage not supported in this environment');
    throw new Error('OS encryption unavailable');
  }
  try {
    const buffer = safeStorage.encryptString(plaintext);
    return buffer.toString('base64');
  } catch (err) {
    logger.error(MODULE, 'Encryption failed', { error: (err as Error).message });
    throw err;
  }
}

/**
 * Decrypts a base64-encoded ciphertext previously produced by encrypt().
 */
export function decrypt(encrypted: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    logger.error(MODULE, 'OS encryption unavailable — safeStorage not supported in this environment');
    throw new Error('OS encryption unavailable');
  }
  try {
    const buffer = Buffer.from(encrypted, 'base64');
    return safeStorage.decryptString(buffer);
  } catch (err) {
    logger.error(MODULE, 'Decryption failed', { error: (err as Error).message });
    throw err;
  }
}
