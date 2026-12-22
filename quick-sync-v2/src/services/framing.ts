import {
  CHUNK_FRAME_TYPE_DATA,
  CHUNK_HEADER_SIZE,
  CHUNK_MAGIC,
  PROTOCOL_VERSION,
  isValidUuid,
} from '../../packages/shared/index.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAGIC_BYTES = encoder.encode(CHUNK_MAGIC);

export interface DecodedChunkFrame {
  transferId: string;
  chunkIndex: number;
  payload: Uint8Array;
}

export function encodeChunkFrame(transferId: string, chunkIndex: number, payload: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (!isValidUuid(transferId)) throw new Error('transferId must be a valid 36-character UUID');
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 0xffffffff) {
    throw new Error('chunkIndex must be a non-negative uint32 integer');
  }
  const data = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const frame = new Uint8Array(CHUNK_HEADER_SIZE + data.byteLength);
  frame.set(MAGIC_BYTES, 0);
  frame[4] = PROTOCOL_VERSION;
  frame[5] = CHUNK_FRAME_TYPE_DATA;
  frame.set(encoder.encode(transferId), 6);
  new DataView(frame.buffer).setUint32(42, chunkIndex, false);
  frame.set(data, CHUNK_HEADER_SIZE);
  return frame.buffer;
}

export function decodeChunkFrame(buffer: ArrayBuffer): DecodedChunkFrame | null {
  if (buffer.byteLength < CHUNK_HEADER_SIZE) return null;
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== MAGIC_BYTES[i]) return null;
  }
  if (bytes[4] !== PROTOCOL_VERSION || bytes[5] !== CHUNK_FRAME_TYPE_DATA) return null;
  const transferId = decoder.decode(bytes.subarray(6, 42));
  if (!isValidUuid(transferId)) return null;
  const chunkIndex = new DataView(buffer).getUint32(42, false);
  return { transferId, chunkIndex, payload: bytes.subarray(CHUNK_HEADER_SIZE) };
}
