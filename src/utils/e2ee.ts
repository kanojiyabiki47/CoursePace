export const E2EE_PREFIX = 'E2EE:v1:';
export const PBKDF2_ITERATIONS = 210_000;
export const MAX_PLAINTEXT_NOTES_CHARS = 5000;
export const MAX_ENCRYPTED_NOTES_CHARS = 10000;
const VAULT_CANARY = 'COURSEPACE_VAULT_V1';

export type VaultMode = 'device-key' | 'passphrase';

export interface VaultConfigRecord {
  id: string;
  ownerId: string;
  version: number;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  verifierCiphertext: string;
  fingerprint: string;
  updatedAt?: unknown;
}

export class E2EEDecryptionError extends Error {
  constructor(message = 'Unable to decrypt encrypted data with the current key.') {
    super(message);
    this.name = 'E2EEDecryptionError';
  }
}

function getCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return c;
}

export function isEncryptedPayload(value: string | undefined | null): boolean {
  return typeof value === 'string' && value.startsWith(E2EE_PREFIX);
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateRandomSaltB64(byteLength = 16): string {
  const cryptoApi = getCrypto();
  const salt = new Uint8Array(byteLength);
  cryptoApi.getRandomValues(salt);
  return bytesToBase64(salt);
}

export async function generateDeviceKey(): Promise<{ key: CryptoKey; rawB64: string }> {
  const cryptoApi = getCrypto();
  const raw = new Uint8Array(32);
  cryptoApi.getRandomValues(raw);
  const rawB64 = bytesToBase64(raw);
  const key = await importDeviceKey(rawB64);
  return { key, rawB64 };
}

export async function importDeviceKey(rawB64: string): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const rawBytes = base64ToBytes(rawB64);
  if (rawBytes.byteLength !== 32) {
    throw new Error('Invalid AES-256 device key length.');
  }
  const keyBuffer = new Uint8Array(rawBytes).buffer;
  return cryptoApi.subtle.importKey(
    'raw',
    keyBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function derivePassphraseKey(
  passphrase: string,
  saltB64: string,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  if (!passphrase) {
    throw new Error('Passphrase cannot be empty.');
  }
  const safeIterations = Math.max(100_000, Math.min(1_000_000, Math.round(iterations)));
  const enc = new TextEncoder();
  const passBytes = enc.encode(passphrase);
  const saltBytes = base64ToBytes(saltB64);
  const saltBuffer = new Uint8Array(saltBytes).buffer;

  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    passBytes,
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: safeIterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function computePublicFingerprint(seed: string): Promise<string> {
  const cryptoApi = getCrypto();
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(seed));
  const bytes = new Uint8Array(digest).slice(0, 8);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join('');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

export async function encryptText(
  plaintext: string,
  key: CryptoKey,
  saltTag = 'local'
): Promise<string> {
  if (!plaintext) return '';
  if (isEncryptedPayload(plaintext)) return plaintext;

  const cryptoApi = getCrypto();
  const clamped = plaintext.slice(0, MAX_PLAINTEXT_NOTES_CHARS);
  const encoded = new TextEncoder().encode(clamped);

  const iv = new Uint8Array(12);
  cryptoApi.getRandomValues(iv);

  const cipherBuffer = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const ivB64 = bytesToBase64(iv);
  const cipherB64 = bytesToBase64(new Uint8Array(cipherBuffer));
  const cleanSaltTag = saltTag.replace(/[^a-zA-Z0-9+/=_-]/g, '').slice(0, 48) || 'local';
  const envelope = `${E2EE_PREFIX}${cleanSaltTag}:${ivB64}:${cipherB64}`;
  if (envelope.length > MAX_ENCRYPTED_NOTES_CHARS) {
    throw new Error('Encrypted payload exceeds safe document size limit.');
  }
  return envelope;
}

export async function decryptText(payload: string, key: CryptoKey): Promise<string> {
  if (!payload) return '';
  if (!isEncryptedPayload(payload)) return payload;

  const cryptoApi = getCrypto();
  const parts = payload.split(':');
  // Expected: ["E2EE", "v1", saltTag, ivB64, cipherB64]
  if (parts.length !== 5 || parts[0] !== 'E2EE' || parts[1] !== 'v1') {
    throw new E2EEDecryptionError('Malformed encrypted payload header.');
  }

  let ivBytes: Uint8Array;
  let cipherBytes: Uint8Array;
  try {
    ivBytes = base64ToBytes(parts[3]);
    cipherBytes = base64ToBytes(parts[4]);
  } catch {
    throw new E2EEDecryptionError('Corrupted Base64 encoding inside encrypted payload.');
  }

  if (ivBytes.byteLength !== 12 || cipherBytes.byteLength < 16) {
    throw new E2EEDecryptionError('Invalid AES-GCM nonce or authentication tag.');
  }

  try {
    const ivBuffer = new Uint8Array(ivBytes).buffer;
    const cipherBuffer = new Uint8Array(cipherBytes).buffer;
    const plainBuffer = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      key,
      cipherBuffer
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new E2EEDecryptionError('Incorrect encryption key or ciphertext integrity mismatch.');
  }
}

export function evaluatePassphraseStrength(passphrase: string): {
  score: number;
  label: string;
  valid: boolean;
  hint: string;
} {
  if (!passphrase || passphrase.length < 8) {
    return {
      score: 0,
      label: 'Too short',
      valid: false,
      hint: 'Use at least 8 characters with mixed types.',
    };
  }
  let score = 1;
  if (passphrase.length >= 12) score += 1;
  if (/[a-z]/.test(passphrase) && /[A-Z]/.test(passphrase)) score += 1;
  if (/\d/.test(passphrase) && /[^a-zA-Z0-9]/.test(passphrase)) score += 1;

  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Zero-Knowledge Ready'];
  return {
    score,
    label: labels[Math.min(labels.length - 1, score)],
    valid: true,
    hint:
      score >= 3
        ? 'High-entropy passphrase protected by 210k PBKDF2-SHA256 rounds.'
        : 'Add uppercase, numbers, or symbols for stronger key entropy.',
  };
}

export async function createPassphraseVaultRecord(
  passphrase: string,
  ownerId = 'guest'
): Promise<{ key: CryptoKey; record: VaultConfigRecord }> {
  if (passphrase.length < 8) {
    throw new Error('Passphrase must be at least 8 characters long.');
  }
  const saltB64 = generateRandomSaltB64(16);
  const key = await derivePassphraseKey(passphrase, saltB64, PBKDF2_ITERATIONS);
  const verifierCiphertext = await encryptText(VAULT_CANARY, key, saltB64);
  const fingerprint = await computePublicFingerprint(`${saltB64}:${verifierCiphertext}`);

  return {
    key,
    record: {
      id: 'vault',
      ownerId,
      version: 1,
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      saltB64,
      verifierCiphertext,
      fingerprint,
    },
  };
}

export async function unlockPassphraseVault(
  passphrase: string,
  record: VaultConfigRecord
): Promise<CryptoKey> {
  if (!passphrase) {
    throw new E2EEDecryptionError('Enter your vault passphrase to decrypt private notes.');
  }
  const key = await derivePassphraseKey(
    passphrase,
    record.saltB64,
    record.iterations || PBKDF2_ITERATIONS
  );
  const decoded = await decryptText(record.verifierCiphertext, key);
  if (decoded !== VAULT_CANARY) {
    throw new E2EEDecryptionError('Incorrect encryption passphrase.');
  }
  return key;
}

export const SECURITY_CODE_PBKDF2_ITERATIONS = 120_000;
const SECURITY_CODE_DOMAIN = 'COURSEPACE_PIN_V1:';

export interface SecurityCodeRecord {
  version: 1;
  saltB64: string;
  hashB64: string;
  codeLength: number;
  lockOnOpen: boolean;
  updatedAt: string;
}

export function validateSecurityCodeFormat(rawCode: string): {
  valid: boolean;
  normalized: string;
  error: string;
} {
  const normalized = (rawCode || '').trim();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Enter a 4 to 12 character security code.' };
  }
  if (/\s/.test(normalized)) {
    return { valid: false, normalized: '', error: 'Security code cannot contain spaces.' };
  }
  if (normalized.length < 4 || normalized.length > 12) {
    return {
      valid: false,
      normalized: '',
      error: 'Security code must be 4 to 12 characters long.',
    };
  }
  return { valid: true, normalized, error: '' };
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveSecurityCodeDigestB64(code: string, saltB64: string): Promise<string> {
  const cryptoApi = getCrypto();
  const enc = new TextEncoder();
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    enc.encode(`${SECURITY_CODE_DOMAIN}${code}`),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = base64ToBytes(saltB64);
  const saltBuffer = new Uint8Array(saltBytes).buffer;
  const bits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: SECURITY_CODE_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

export async function createSecurityCodeRecord(
  rawCode: string,
  lockOnOpen = true
): Promise<SecurityCodeRecord> {
  const check = validateSecurityCodeFormat(rawCode);
  if (!check.valid) {
    throw new Error(check.error);
  }
  const saltB64 = generateRandomSaltB64(16);
  const hashB64 = await deriveSecurityCodeDigestB64(check.normalized, saltB64);
  return {
    version: 1,
    saltB64,
    hashB64,
    codeLength: check.normalized.length,
    lockOnOpen,
    updatedAt: new Date().toISOString(),
  };
}

export async function verifySecurityCode(
  rawCode: string,
  record: SecurityCodeRecord
): Promise<boolean> {
  const normalized = (rawCode || '').trim();
  if (!normalized || !record?.saltB64 || !record?.hashB64) {
    return false;
  }
  try {
    const candidateB64 = await deriveSecurityCodeDigestB64(normalized, record.saltB64);
    const expected = base64ToBytes(record.hashB64);
    const actual = base64ToBytes(candidateB64);
    return constantTimeBytesEqual(expected, actual);
  } catch {
    return false;
  }
}

