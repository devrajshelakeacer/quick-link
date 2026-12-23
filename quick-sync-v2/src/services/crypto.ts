export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let hex = '';
  for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
  return hex;
}

export async function sha256HexBuffer(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  const input = buffer instanceof Uint8Array ? new Uint8Array(buffer).buffer : buffer;
  const digest = await crypto.subtle.digest('SHA-256', input);
  return bytesToHex(digest);
}

export async function sha256HexText(text: string): Promise<string> {
  return sha256HexBuffer(new TextEncoder().encode(text));
}

export async function sha256HexBlob(blob: Blob): Promise<string> {
  return sha256HexBuffer(await blob.arrayBuffer());
}

export async function encryptForRelay(plainBuffer: ArrayBuffer): Promise<{
  ciphertext: ArrayBuffer;
  keyB64: string;
  ivB64: string;
}> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const raw = await crypto.subtle.exportKey('raw', key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBuffer);
  return { ciphertext, keyB64: arrayBufferToBase64(raw), ivB64: arrayBufferToBase64(iv.buffer) };
}

export async function decryptFromRelay(ciphertext: ArrayBuffer, keyB64: string, ivB64: string): Promise<ArrayBuffer> {
  const rawKey = base64ToArrayBuffer(keyB64);
  if (rawKey.byteLength !== 32) throw new Error('Invalid AES-256 relay key length');
  const iv = new Uint8Array(base64ToArrayBuffer(ivB64));
  if (iv.byteLength !== 12) throw new Error('Invalid AES-GCM IV length');
  const key = await crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
}

export async function generateEcdhKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
}

export async function exportPublicKeyJwk(publicKey: CryptoKey): Promise<JsonWebKey> {
  return crypto.subtle.exportKey('jwk', publicKey);
}

export async function deriveSharedAesKey(privateKey: CryptoKey, peerPublicJwk: JsonWebKey): Promise<CryptoKey> {
  const peerPub = await crypto.subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peerPub },
    privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptControlPayload<T>(
  sharedKey: CryptoKey,
  payload: T
): Promise<{ type: 'e2ee:envelope'; iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sharedKey, encoded);
  return { type: 'e2ee:envelope', iv: arrayBufferToBase64(iv.buffer), ct: arrayBufferToBase64(ct) };
}

export async function decryptControlPayload<T>(
  sharedKey: CryptoKey,
  envelope: { iv: string; ct: string }
): Promise<T> {
  const iv = new Uint8Array(base64ToArrayBuffer(envelope.iv));
  if (iv.byteLength !== 12) throw new Error('Invalid E2EE envelope IV length');
  const ct = base64ToArrayBuffer(envelope.ct);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, sharedKey, ct);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
