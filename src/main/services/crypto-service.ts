import { safeStorage, app } from 'electron';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import * as path from 'path';
import { logger } from './logger';

const MODULE = 'CryptoService';

// ── Fallback: AES-256-GCM with a per-machine key stored in userData ───────────
// Used when Electron's safeStorage (OS keychain) is unavailable (e.g. Linux
// without GNOME Keyring / KWallet).

function getFallbackKey(): Buffer {
  const dir = app.getPath('userData');
  const keyPath = path.join(dir, '.enc_key');
  if (existsSync(keyPath)) {
    return Buffer.from(readFileSync(keyPath, 'utf8').trim(), 'hex');
  }
  mkdirSync(dir, { recursive: true });
  const key = randomBytes(32);
  writeFileSync(keyPath, key.toString('hex'), { mode: 0o600 });
  return key;
}

function fallbackEncrypt(plaintext: string): string {
  const key = getFallbackKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'aes:' + Buffer.concat([iv, tag, ct]).toString('base64');
}

function fallbackDecrypt(encoded: string): string {
  const key = getFallbackKey();
  const buf = Buffer.from(encoded.slice(4), 'base64'); // strip 'aes:' prefix
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Encrypts a plaintext string.
 * Prefers Electron safeStorage (OS keychain). Falls back to AES-256-GCM with
 * a locally-stored key when safeStorage is unavailable (e.g. Linux headless).
 * Returned value is prefixed so decrypt() knows which path to use.
 */
export function encrypt(plaintext: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return 'ss:' + safeStorage.encryptString(plaintext).toString('base64');
  }
  logger.warn(MODULE, 'safeStorage unavailable — using AES-256-GCM local key fallback');
  return fallbackEncrypt(plaintext);
}

/**
 * Decrypts a value produced by encrypt().
 * Handles both safeStorage blobs ('ss:' prefix) and AES fallback ('aes:' prefix).
 */
export function decrypt(encoded: string): string {
  if (encoded.startsWith('aes:')) {
    return fallbackDecrypt(encoded);
  }
  const blob = encoded.startsWith('ss:') ? encoded.slice(3) : encoded;
  if (!safeStorage.isEncryptionAvailable()) {
    logger.error(MODULE, 'Cannot decrypt safeStorage blob — safeStorage unavailable');
    throw new Error('OS encryption unavailable');
  }
  return safeStorage.decryptString(Buffer.from(blob, 'base64'));
}
