import { describe, expect, it } from 'vitest';
import {
  decryptControlPayload,
  decryptFromRelay,
  deriveSharedAesKey,
  encryptControlPayload,
  encryptForRelay,
  exportPublicKeyJwk,
  generateEcdhKeyPair,
  sha256HexBuffer,
} from '../../src/services/crypto.ts';
import { decodeChunkFrame, encodeChunkFrame } from '../../src/services/framing.ts';

describe('QSYN v1 framing & AES-256-GCM crypto (SRS FR-8.4, FR-8.7, FR-8.8)', () => {
  const tid = '123e4567-e89b-12d3-a456-426614174000';

  it('round-trips a binary chunk frame and rejects invalid inputs', () => {
    const payload = new Uint8Array([0, 1, 2, 42, 255]);
    const decoded = decodeChunkFrame(encodeChunkFrame(tid, 9, payload));
    expect(decoded?.transferId).toBe(tid);
    expect(decoded?.chunkIndex).toBe(9);
    expect(Array.from(decoded?.payload ?? [])).toEqual([0, 1, 2, 42, 255]);
    expect(decodeChunkFrame(new ArrayBuffer(12))).toBeNull();
    expect(() => encodeChunkFrame('bad-id', 0, payload)).toThrow();
    expect(() => encodeChunkFrame(tid, -1, payload)).toThrow();
  });

  it('encrypts/decrypts AES-256-GCM with SHA-256 integrity and rejects tampering', async () => {
    const plain = new TextEncoder().encode('Quick Sync v2 E2EE payload').buffer;
    const expectedHash = await sha256HexBuffer(plain);
    const { ciphertext, keyB64, ivB64 } = await encryptForRelay(plain);
    const decrypted = await decryptFromRelay(ciphertext, keyB64, ivB64);
    expect(await sha256HexBuffer(decrypted)).toBe(expectedHash);

    const tampered = new Uint8Array(ciphertext.slice(0));
    tampered[0] ^= 0xff;
    await expect(decryptFromRelay(tampered.buffer, keyB64, ivB64)).rejects.toThrow();
    await expect(decryptFromRelay(ciphertext, btoa('short'), ivB64)).rejects.toThrow();
    await expect(decryptFromRelay(ciphertext, keyB64, btoa('short'))).rejects.toThrow();
  });

  it('derives matching ECDH P-256 keys and encrypts control envelopes end-to-end', async () => {
    const alice = await generateEcdhKeyPair();
    const bob = await generateEcdhKeyPair();
    const aliceKey = await deriveSharedAesKey(alice.privateKey, await exportPublicKeyJwk(bob.publicKey));
    const bobKey = await deriveSharedAesKey(bob.privateKey, await exportPublicKeyJwk(alice.publicKey));

    const secret = { type: 'text:message', content: 'top-secret relay message', keyB64: 'abc' };
    const env = await encryptControlPayload(aliceKey, secret);
    expect(env.type).toBe('e2ee:envelope');
    expect(JSON.stringify(env)).not.toContain('top-secret');

    const opened = await decryptControlPayload<typeof secret>(bobKey, env);
    expect(opened).toEqual(secret);
    await expect(decryptControlPayload(bobKey, { ...env, ct: btoa('corrupted') })).rejects.toThrow();
  });
});
