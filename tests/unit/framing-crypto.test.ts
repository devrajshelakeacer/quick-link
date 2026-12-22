import { describe, expect, it } from 'vitest';
import { decryptFromRelay, encryptForRelay, sha256HexBuffer } from '../../src/services/crypto.ts';
import { decodeChunkFrame, encodeChunkFrame } from '../../src/services/framing.ts';

describe('Binary chunk framing protocol (QSYN v1)', () => {
  it('round-trips chunk header, transferId, chunkIndex, and payload bytes', () => {
    const transferId = '123e4567-e89b-12d3-a456-426614174000';
    const payload = new Uint8Array([0, 1, 2, 3, 42, 255]);
    const encoded = encodeChunkFrame(transferId, 7, payload);
    const decoded = decodeChunkFrame(encoded);

    expect(decoded).not.toBeNull();
    expect(decoded?.transferId).toBe(transferId);
    expect(decoded?.chunkIndex).toBe(7);
    expect(Array.from(decoded?.payload ?? [])).toEqual([0, 1, 2, 3, 42, 255]);
  });

  it('rejects corrupt or truncated frames', () => {
    expect(decodeChunkFrame(new ArrayBuffer(10))).toBeNull();
    const garbage = new Uint8Array(64).fill(0x55);
    expect(decodeChunkFrame(garbage.buffer)).toBeNull();
  });

  it('rejects invalid transferId or out-of-range chunkIndex on encode', () => {
    expect(() => encodeChunkFrame('not-a-uuid', 0, new Uint8Array([1]))).toThrow();
    expect(() =>
      encodeChunkFrame('123e4567-e89b-12d3-a456-426614174000', -1, new Uint8Array([1]))
    ).toThrow();
    expect(() =>
      encodeChunkFrame('123e4567-e89b-12d3-a456-426614174000', 0x100000000, new Uint8Array([1]))
    ).toThrow();
  });
});

describe('AES-256-GCM cloud relay encryption & SHA-256 integrity', () => {
  it('encrypts, decrypts, and verifies integrity hash end-to-end', async () => {
    const plaintext = new TextEncoder().encode('Quick Sync confidential payload').buffer;
    const expectedHash = await sha256HexBuffer(plaintext);

    const { ciphertext, keyB64, ivB64 } = await encryptForRelay(plaintext);
    // Ciphertext must differ from plaintext
    expect(ciphertext.byteLength).toBeGreaterThan(plaintext.byteLength);

    const decrypted = await decryptFromRelay(ciphertext, keyB64, ivB64);
    const actualHash = await sha256HexBuffer(decrypted);
    expect(actualHash).toBe(expectedHash);
    expect(new TextDecoder().decode(decrypted)).toBe('Quick Sync confidential payload');
  });

  it('fails decryption if ciphertext is tampered', async () => {
    const plaintext = new TextEncoder().encode('Integrity protected bytes').buffer;
    const { ciphertext, keyB64, ivB64 } = await encryptForRelay(plaintext);
    const tampered = new Uint8Array(ciphertext.slice(0));
    tampered[0] ^= 0xff;
    await expect(decryptFromRelay(tampered.buffer, keyB64, ivB64)).rejects.toThrow();
  });

  it('rejects malformed key or IV lengths on decrypt', async () => {
    const plaintext = new TextEncoder().encode('Length check').buffer;
    const { ciphertext, keyB64, ivB64 } = await encryptForRelay(plaintext);
    const shortKeyB64 = btoa('short-key');
    const shortIvB64 = btoa('short-iv');
    await expect(decryptFromRelay(ciphertext, shortKeyB64, ivB64)).rejects.toThrow();
    await expect(decryptFromRelay(ciphertext, keyB64, shortIvB64)).rejects.toThrow();
  });
});
