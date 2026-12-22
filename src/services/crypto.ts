export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = '';
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function sha256HexBuffer(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  const copy =
    buffer instanceof Uint8Array
      ? new Uint8Array(buffer).buffer
      : buffer;
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return bytesToHex(digest);
}

export async function sha256HexText(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  return sha256HexBuffer(encoded);
}

/**
 * Computes SHA-256 over a Blob/File by reading into an ArrayBuffer.
 * Note: browsers' SubtleCrypto does not yet expose a streaming digest API;
 * for relay encryption and files under the configured transfer cap this is
 * fast and hardware-accelerated.
 */
export async function sha256HexBlob(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return sha256HexBuffer(buffer);
}

export async function generateRelayEncryptionKey(): Promise<{
  key: CryptoKey;
  keyB64: string;
}> {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const raw = await crypto.subtle.exportKey('raw', key);
  return { key, keyB64: arrayBufferToBase64(raw) };
}

export async function importRelayEncryptionKey(keyB64: string): Promise<CryptoKey> {
  const raw = base64ToArrayBuffer(keyB64);
  if (raw.byteLength !== 32) {
    throw new Error('Invalid AES-256 relay key length');
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

export async function encryptForRelay(plainBuffer: ArrayBuffer): Promise<{
  ciphertext: ArrayBuffer;
  keyB64: string;
  ivB64: string;
}> {
  const { key, keyB64 } = await generateRelayEncryptionKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plainBuffer
  );
  return {
    ciphertext,
    keyB64,
    ivB64: arrayBufferToBase64(iv.buffer),
  };
}

export async function decryptFromRelay(
  ciphertext: ArrayBuffer,
  keyB64: string,
  ivB64: string
): Promise<ArrayBuffer> {
  const key = await importRelayEncryptionKey(keyB64);
  const iv = new Uint8Array(base64ToArrayBuffer(ivB64));
  if (iv.byteLength !== 12) {
    throw new Error('Invalid AES-GCM IV length');
  }
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext
  );
}

export function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
