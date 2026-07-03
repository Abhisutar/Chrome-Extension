import { STORAGE_KEYS } from '@/shared/constants';
import type { Provider } from '@/shared/types';

/**
 * API-key handling. Keys are AES-GCM encrypted at rest with a random
 * device secret, and only ever decrypted inside the background service
 * worker — content scripts never see them.
 *
 * Honest limitation: the device secret lives in the same extension storage,
 * so this is obfuscation against casual inspection/sync-dump exposure, not
 * protection from an attacker with full access to the browser profile.
 * Chrome extensions have no OS keychain access to do better.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

async function getDeviceKey(): Promise<CryptoKey> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.deviceSecret);
  let secretB64 = res[STORAGE_KEYS.deviceSecret] as string | undefined;
  if (!secretB64) {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    secretB64 = btoa(String.fromCharCode(...raw));
    await chrome.storage.local.set({ [STORAGE_KEYS.deviceSecret]: secretB64 });
  }
  const rawBytes = Uint8Array.from(atob(secretB64), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function encryptString(plain: string): Promise<string> {
  const key = await getDeviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain));
  const packed = new Uint8Array(iv.length + cipher.byteLength);
  packed.set(iv);
  packed.set(new Uint8Array(cipher), iv.length);
  return btoa(String.fromCharCode(...packed));
}

async function decryptString(packedB64: string): Promise<string> {
  const key = await getDeviceKey();
  const packed = Uint8Array.from(atob(packedB64), (c) => c.charCodeAt(0));
  const iv = packed.slice(0, 12);
  const cipher = packed.slice(12);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return dec.decode(plain);
}

type EncryptedKeys = Partial<Record<Provider, string>>;

async function readKeys(): Promise<EncryptedKeys> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.apiKeys);
  return (res[STORAGE_KEYS.apiKeys] ?? {}) as EncryptedKeys;
}

export async function storeApiKey(provider: Provider, key: string): Promise<void> {
  const keys = await readKeys();
  if (key.trim() === '') {
    delete keys[provider];
  } else {
    keys[provider] = await encryptString(key.trim());
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.apiKeys]: keys });
}

export async function getApiKey(provider: Provider): Promise<string | undefined> {
  const keys = await readKeys();
  const encrypted = keys[provider];
  if (!encrypted) return undefined;
  try {
    return await decryptString(encrypted);
  } catch {
    // Device secret rotated/corrupted — treat as missing so the user re-enters it.
    return undefined;
  }
}

export async function apiKeyStatus(): Promise<Record<Provider, boolean>> {
  const keys = await readKeys();
  return {
    openai: Boolean(keys.openai),
    anthropic: Boolean(keys.anthropic),
    gemini: Boolean(keys.gemini),
    ollama: true, // local model, no key required
  };
}
