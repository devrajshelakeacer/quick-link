import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_MAX_RELAY_BYTES } from '../packages/shared/index.ts';

export interface RelayObjectMeta {
  objectId: string;
  roomId: string;
  filePath: string;
  sizeBytes: number;
  uploaded: boolean;
  createdAt: number;
  expiresAt: number;
  downloadCount: number;
}

const RELAY_DIR = path.resolve(os.tmpdir(), 'quicksync-encrypted-relay');

export function getMaxRelayBytes(): number {
  const n = Number(process.env.MAX_RELAY_FILE_BYTES);
  if (Number.isFinite(n) && n >= 1024 && n <= 500 * 1024 * 1024) {
    return Math.floor(n);
  }
  return DEFAULT_MAX_RELAY_BYTES;
}

export function getRelayTtlSeconds(): number {
  const n = Number(process.env.RELAY_TTL_SECONDS);
  if (Number.isFinite(n) && n >= 60 && n <= 3600) {
    return Math.floor(n);
  }
  return 900; // 15 minutes
}

export class RelayStorage {
  private objects = new Map<string, RelayObjectMeta>();

  constructor() {
    fs.mkdirSync(RELAY_DIR, { recursive: true });
  }

  private resolveSafePath(objectId: string): string {
    if (!/^[a-f0-9-]{36}$/i.test(objectId)) {
      throw new Error('Invalid relay object identifier');
    }
    const resolved = path.resolve(RELAY_DIR, `${objectId}.enc`);
    if (!resolved.startsWith(RELAY_DIR + path.sep)) {
      throw new Error('Unsafe relay storage path');
    }
    return resolved;
  }

  reserve(roomId: string): RelayObjectMeta {
    const objectId = crypto.randomUUID();
    const now = Date.now();
    const expiresAt = now + getRelayTtlSeconds() * 1000;
    const meta: RelayObjectMeta = {
      objectId,
      roomId,
      filePath: this.resolveSafePath(objectId),
      sizeBytes: 0,
      uploaded: false,
      createdAt: now,
      expiresAt,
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
      let streamEnded = false;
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
          ws.once('drain', () => {
            (stream as NodeJS.ReadableStream & { resume?: () => void }).resume?.();
          });
        }
      });

      stream.on('end', () => {
        streamEnded = true;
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
        if (!streamEnded) fail(new Error('UPLOAD_ABORTED'));
      });
      stream.on('error', (err) => fail(err));
      ws.on('error', (err) => fail(err));
    });
  }

  createReadStream(objectId: string): { meta: RelayObjectMeta; stream: fs.ReadStream } | null {
    const meta = this.get(objectId);
    if (!meta || !meta.uploaded) return null;
    if (!fs.existsSync(meta.filePath)) {
      this.delete(objectId);
      return null;
    }
    meta.downloadCount += 1;
    return {
      meta,
      stream: fs.createReadStream(meta.filePath),
    };
  }

  delete(objectId: string): boolean {
    const meta = this.objects.get(objectId);
    if (!meta) return false;
    this.objects.delete(objectId);
    try {
      if (fs.existsSync(meta.filePath)) {
        fs.unlinkSync(meta.filePath);
      }
    } catch {
      // ignore cleanup failures
    }
    return true;
  }

  deleteForRoom(roomId: string): void {
    for (const [objectId, meta] of this.objects.entries()) {
      if (meta.roomId === roomId) {
        this.delete(objectId);
      }
    }
  }

  sweepExpired(): number {
    const now = Date.now();
    let removed = 0;
    for (const [objectId, meta] of this.objects.entries()) {
      if (now > meta.expiresAt) {
        this.delete(objectId);
        removed++;
      }
    }
    return removed;
  }

  get activeObjectCount(): number {
    return this.objects.size;
  }
}
