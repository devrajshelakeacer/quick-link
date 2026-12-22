import {
  QuickSyncError,
  type AnalyticsEventName,
  type DeviceType,
  type ErrorCode,
  type RelayDownloadTokenResponse,
  type RelayUploadTokenResponse,
  type RoomCreateResponse,
  type RoomJoinResponse,
  type RtcConfigResponse,
} from '../../packages/shared/index.ts';

async function parseApiResponse<T>(res: Response): Promise<T> {
  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  let code: ErrorCode = 'CONNECTION_FAILED';
  let message = 'Request failed. Please try again.';
  let recovery: string | undefined;

  try {
    const json = await res.json();
    if (json?.error?.code) code = json.error.code;
    if (json?.error?.message) message = json.error.message;
    if (json?.error?.recovery) recovery = json.error.recovery;
  } catch {
    if (res.status === 429) code = 'RATE_LIMITED';
    else if (res.status === 401) code = 'UNAUTHORIZED';
    else if (res.status === 410) code = 'SESSION_EXPIRED';
    else if (res.status === 413) code = 'FILE_TOO_LARGE';
  }

  throw new QuickSyncError(code, message, { statusCode: res.status, recovery });
}

export async function fetchRtcConfig(): Promise<RtcConfigResponse> {
  const res = await fetch('/api/rtc-config');
  return parseApiResponse<RtcConfigResponse>(res);
}

export async function createPairingRoom(deviceName: string, deviceType: DeviceType): Promise<RoomCreateResponse> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceName, deviceType }),
  });
  return parseApiResponse<RoomCreateResponse>(res);
}

export async function joinPairingRoom(params: {
  pairingCode?: string;
  roomId?: string;
  pairingSecret?: string;
  nonce?: string;
  deviceName: string;
  deviceType: DeviceType;
}): Promise<RoomJoinResponse> {
  const res = await fetch('/api/rooms/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parseApiResponse<RoomJoinResponse>(res);
}

export async function checkRoomSession(roomId: string, token: string): Promise<{
  roomId: string;
  pairingCode: string;
  peerId: string;
  role: 'host' | 'guest';
  approved: boolean;
  status: 'waiting' | 'awaiting-approval' | 'paired';
  expiresAt: number;
}> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseApiResponse(res);
}

export async function closePairingRoom(roomId: string, token: string): Promise<void> {
  try {
    await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function requestRelayUploadToken(
  roomId: string,
  sessionToken: string,
  sizeBytes: number
): Promise<RelayUploadTokenResponse> {
  const res = await fetch('/api/relay/upload-token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
    },
    body: JSON.stringify({ roomId, sizeBytes }),
  });
  return parseApiResponse<RelayUploadTokenResponse>(res);
}

export async function uploadEncryptedRelayBlob(
  uploadUrl: string,
  uploadToken: string,
  ciphertext: ArrayBuffer,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('X-Relay-Token', uploadToken);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    const onAbort = () => xhr.abort();
    const cleanupAbort = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress?.(ev.loaded, ev.total);
    };
    xhr.onload = () => {
      cleanupAbort();
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (xhr.status === 413) reject(new QuickSyncError('FILE_TOO_LARGE', 'Encrypted file exceeds relay limit.', { statusCode: 413 }));
      else reject(new QuickSyncError('UPLOAD_FAILED', 'Cloud relay upload failed.', { statusCode: xhr.status }));
    };
    xhr.onerror = () => {
      cleanupAbort();
      reject(new QuickSyncError('UPLOAD_FAILED', 'Network error during relay upload.'));
    };
    xhr.onabort = () => {
      cleanupAbort();
      reject(new QuickSyncError('TRANSFER_FAILED', 'Upload cancelled.'));
    };

    if (signal) {
      if (signal.aborted) {
        reject(new QuickSyncError('TRANSFER_FAILED', 'Upload cancelled.'));
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.send(ciphertext);
  });
}

export async function requestRelayDownloadToken(
  roomId: string,
  sessionToken: string,
  objectId: string
): Promise<RelayDownloadTokenResponse> {
  const res = await fetch('/api/relay/download-token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${sessionToken}`,
    },
    body: JSON.stringify({ roomId, objectId }),
  });
  return parseApiResponse<RelayDownloadTokenResponse>(res);
}

export async function downloadEncryptedRelayBlob(
  downloadUrl: string,
  downloadToken: string,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const res = await fetch(downloadUrl, {
    headers: { 'X-Relay-Token': downloadToken },
    signal,
  });
  if (!res.ok) {
    throw new QuickSyncError('DOWNLOAD_FAILED', 'Could not download encrypted file from relay.', {
      statusCode: res.status,
    });
  }
  const totalHeader = Number(res.headers.get('content-length')) || 0;
  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress?.(buf.byteLength, buf.byteLength);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded, totalHeader || loaded);
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged.buffer;
}

export async function deleteRelayObject(objectId: string, roomId: string, sessionToken: string): Promise<void> {
  try {
    await fetch(`/api/relay/objects/${encodeURIComponent(objectId)}?roomId=${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${sessionToken}` },
    });
  } catch {
    // non-fatal; server TTL will also remove object
  }
}

export function trackAnalyticsEvent(
  event: AnalyticsEventName,
  meta?: {
    method?: 'webrtc-p2p' | 'cloud-relay';
    sizeBytes?: number;
    durationMs?: number;
    errorCode?: ErrorCode;
  }
): void {
  try {
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, ...(meta ?? {}) }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore analytics errors
  }
}
