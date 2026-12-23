import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_MAX_RELAY_BYTES, isValidUuid } from '../packages/shared/index.ts';

export interface RelayObjectMeta {
  objectId: string;
  roomId: string;
  filePath: string;
  reservedBytes: number;
  sizeBytes: number;
  uploaded: boolean;
  createdAt: number;
  expiresAt: number;
  downloadCount: number;
}

const RELAY_DIR = path.resolve(os.tmpdir(), 'quicksync-v2-encrypted-relay');

export function getMaxRelayBytes(): number {
  const n = Number(process.env.MAX_RELAY_FILE_BYTES);
  return Number.isFinite(n) && n >= 1024 && n <= 500 * 1024 * 1024 ? Math.floor(n) : DEFAULT_MAX_RELAY_BYTES;
}

export function getMaxTotalRelayBytes(): number {
  const n = Number(process.env.MAX_TOTAL_RELAY_BYTES);
  return Number.isFinite(n) && n >= 1024 && n <= 2 * 1024 * 1024 * 1024 ? Math.floor(n) : 512 * 1024 * 1024;
}

export function getMaxRelayObjectsPerRoom(): number {
  const n = Number(process.env.MAX_RELAY_OBJECTS_PER_ROOM);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? Math.floor(n) : 3;
}

export function getRelayMaxDownloads(): number {
  const n = Number(process.env.RELAY_MAX_DOWNLOADS);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.floor(n) : 1;
}

export function getRelayTtlSeconds(): number {
  const n = Number(process.env.RELAY_TTL_SECONDS);
  return Number.isFinite(n) && n >= 60 && n <= 3600 ? Math.floor(n) : 900;
}

export class RelayStorage {
  private objects = new Map<string, RelayObjectMeta>();

  constructor() {
    fs.mkdirSync(RELAY_DIR, { recursive: true });
  }

  private resolveSafePath(objectId: string): string {
    if (!isValidUuid(objectId)) throw new Error('Invalid relay object identifier');
    const resolved = path.resolve(RELAY_DIR, `${objectId}.enc`);
    if (!resolved.startsWith(RELAY_DIR + path.sep)) throw new Error('Unsafe relay storage path');
    return resolved;
  }

  get totalUsedBytes(): number {
    let total = 0;
    for (const meta of this.objects.values()) {
      total += meta.uploaded ? meta.sizeBytes : meta.reservedBytes;
    }
    return total;
  }

  activeObjectsForRoom(roomId: string): number {
    let count = 0;
    for (const meta of this.objects.values()) {
      if (meta.roomId === roomId) count += 1;
    }
    return count;
  }

  reserve(roomId: string, expectedSizeBytes = 0): RelayObjectMeta {
    this.sweepExpired();
    if (this.activeObjectsForRoom(roomId) >= getMaxRelayObjectsPerRoom()) {
      throw new Error('ROOM_RELAY_LIMIT');
    }
    const reserveSize = Math.max(0, Math.floor(expectedSizeBytes));
    if (this.totalUsedBytes + reserveSize > getMaxTotalRelayBytes()) {
      throw new Error('RELAY_QUOTA_EXCEEDED');
    }
    const objectId = crypto.randomUUID();
    const now = Date.now();
    const meta: RelayObjectMeta = {
      objectId,
      roomId,
      filePath: this.resolveSafePath(objectId),
      reservedBytes: reserveSize,
      sizeBytes: 0,
      uploaded: false,
      createdAt: now,
      expiresAt: now + getRelayTtlSeconds() * 1000,
      downloadCount: 0,
    };
    this.objects.set(objectId, meta);
    return meta;
  }

  get(objectId: string): RelayObjectMeta | undefined {
    const meta = this.objects.get(objectId);
    if (!meta) return undefined;
    if (Date.now() > meta.expiresAt) {
      this.delete(objectId);
      return undefined;
    }
    return meta;
  }

  async writeEncryptedStream(objectId: string, maxBytes: number, stream: NodeJS.ReadableStream): Promise<number> {
    const meta = this.get(objectId);
    if (!meta) throw new Error('Relay object not found or expired');
    if (meta.uploaded) throw new Error('Relay object already uploaded');

    fs.mkdirSync(RELAY_DIR, { recursive: true });
    const filePath = this.resolveSafePath(objectId);

    return new Promise<number>((resolve, reject) => {
      let totalBytes = 0;
      let aborted = false;
      let ended = false;
      const ws = fs.createWriteStream(filePath, { flags: 'wx' });

      const fail = (err: Error) => {
        if (aborted) return;
        aborted = true;
        ws.destroy();
        this.objects.delete(objectId);
        fs.unlink(filePath, () => {});
        reject(err);
      };

      stream.on('data', (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          fail(new Error('FILE_TOO_LARGE'));
          return;
        }
        if (!ws.write(chunk)) {
          (stream as NodeJS.ReadableStream & { pause?: () => void }).pause?.();
          ws.once('drain', () => (stream as NodeJS.ReadableStream & { resume?: () => void }).resume?.());
        }
      });

      stream.on('end', () => {
        ended = true;
        if (aborted) return;
        if (totalBytes === 0) {
          fail(new Error('EMPTY_PAYLOAD'));
          return;
        }
        ws.end(() => {
          meta.sizeBytes = totalBytes;
          meta.uploaded = true;
          resolve(totalBytes);
        });
      });

      stream.on('aborted', () => {
        if (!ended) fail(new Error('UPLOAD_ABORTED'));
      });
      stream.on('error', (err) => fail(err));
      ws.on('error', (err) => fail(err));
    });
  }

  createReadStream(objectId: string): { meta: RelayObjectMeta; stream: fs.ReadStream } | null {
    const meta = this.get(objectId);
    if (!meta || !meta.uploaded || !fs.existsSync(meta.filePath)) {
      if (meta) this.delete(objectId);
      return null;
    }
    if (meta.downloadCount >= getRelayMaxDownloads()) {
      this.delete(objectId);
      return null;
    }
    meta.downloadCount += 1;
    return { meta, stream: fs.createReadStream(meta.filePath) };
  }

  delete(objectId: string): boolean {
    const meta = this.objects.get(objectId);
    if (!meta) return false;
    this.objects.delete(objectId);
    try {
      if (fs.existsSync(meta.filePath)) fs.unlinkSync(meta.filePath);
    } catch {
      // ignore
    }
    return true;
  }

  deleteForRoom(roomId: string): void {
    for (const [objectId, meta] of this.objects.entries()) {
      if (meta.roomId === roomId) this.delete(objectId);
    }
  }

  sweepExpired(): number {
    const now = Date.now();
    let count = 0;
    for (const [objectId, meta] of this.objects.entries()) {
      if (now > meta.expiresAt) {
        this.delete(objectId);
        count++;
      }
    }
    return count;
  }

  get activeObjectCount(): number {
    return this.objects.size;
  }
}
