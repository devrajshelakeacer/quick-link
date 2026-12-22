/**
 * Cloudflare R2 encrypted relay handler.
 * Stores ONLY client-side AES-256-GCM ciphertext with short-lived HMAC authorization tokens
 * and randomized UUID object keys. Never exposes public bucket URLs.
 */

import type { WorkerEnv } from '../../api/src/index.ts';

const UUID_RE = /^[a-f0-9-]{36}$/i;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' },
  });
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

async function hmacSha256(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function signToken(
  secret: string,
  payload: { objectId: string; roomId: string; action: 'upload' | 'download'; exp: number; maxBytes?: number }
): Promise<string> {
  const body = btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sig = await hmacSha256(secret, body);
  return `${body}.${sig}`;
}

async function verifyToken(
  secret: string,
  token: string
): Promise<{ objectId: string; roomId: string; action: 'upload' | 'download'; exp: number; maxBytes?: number } | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = await hmacSha256(secret, body);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const parsed = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
    if (
      typeof parsed?.objectId !== 'string' ||
      typeof parsed?.roomId !== 'string' ||
      (parsed?.action !== 'upload' && parsed?.action !== 'download') ||
      typeof parsed?.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function verifyPeerSession(env: WorkerEnv, roomId: string, token: string): Promise<boolean> {
  if (!UUID_RE.test(roomId) || !token) return false;
  const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
  const res = await stub.fetch('https://room.internal/internal/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) return false;
  const data = (await res.json()) as { ok?: boolean; approved?: boolean };
  return Boolean(data.ok && data.approved);
}

export async function handleR2RelayRequest(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (!env.RELAY_SIGNING_SECRET || env.RELAY_SIGNING_SECRET.length < 16) {
    return json({ error: { code: 'UPLOAD_FAILED', message: 'Relay signing secret is not configured.' } }, 500);
  }

  const maxBytes = Number(env.MAX_RELAY_FILE_BYTES || 104857600);
  const ttlSec = Number(env.RELAY_TTL_SECONDS || 900);

  // POST /api/relay/upload-token
  if (request.method === 'POST' && url.pathname === '/api/relay/upload-token') {
    const token = extractBearer(request);
    const body = (await request.json().catch(() => ({}))) as { roomId?: string; sizeBytes?: number };
    const roomId = body.roomId || '';
    const sizeBytes = Number(body.sizeBytes);

    if (!token || !(await verifyPeerSession(env, roomId, token))) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Active paired session required for cloud relay.' } }, 401);
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
      return json({ error: { code: 'FILE_TOO_LARGE', message: 'Encrypted payload exceeds the relay limit.' } }, 413);
    }

    const objectId = crypto.randomUUID();
    const expiresAt = Date.now() + ttlSec * 1000;
    const uploadToken = await signToken(env.RELAY_SIGNING_SECRET, {
      objectId,
      roomId,
      action: 'upload',
      exp: Math.min(expiresAt, Date.now() + 5 * 60 * 1000),
      maxBytes,
    });

    return json(
      {
        objectId,
        uploadUrl: `/api/relay/objects/${objectId}`,
        uploadToken,
        expiresAt,
        maxBytes,
      },
      201
    );
  }

  // PUT /api/relay/objects/:objectId
  if (request.method === 'PUT' && url.pathname.startsWith('/api/relay/objects/')) {
    const objectId = url.pathname.split('/').pop() || '';
    if (!UUID_RE.test(objectId)) {
      return json({ error: { code: 'UPLOAD_FAILED', message: 'Invalid object identifier.' } }, 400);
    }
    const token = request.headers.get('X-Relay-Token') || extractBearer(request) || '';
    const verified = await verifyToken(env.RELAY_SIGNING_SECRET, token);
    if (!verified || verified.action !== 'upload' || verified.objectId !== objectId) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Invalid upload token.' } }, 401);
    }
    const len = Number(request.headers.get('Content-Length') || 0);
    if (len <= 0 || len > (verified.maxBytes ?? maxBytes)) {
      return json({ error: { code: 'FILE_TOO_LARGE', message: 'Encrypted file exceeds the relay limit.' } }, 413);
    }
    await env.RELAY_BUCKET.put(`relay/${verified.roomId}/${objectId}.enc`, request.body, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: { expiresAt: String(Date.now() + ttlSec * 1000) },
    });
    return json({ objectId, storedBytes: len }, 201);
  }

  // POST /api/relay/download-token
  if (request.method === 'POST' && url.pathname === '/api/relay/download-token') {
    const token = extractBearer(request);
    const body = (await request.json().catch(() => ({}))) as { roomId?: string; objectId?: string };
    const roomId = body.roomId || '';
    const objectId = body.objectId || '';

    if (!token || !UUID_RE.test(objectId) || !(await verifyPeerSession(env, roomId, token))) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Active paired session required.' } }, 401);
    }

    const head = await env.RELAY_BUCKET.head(`relay/${roomId}/${objectId}.enc`);
    if (!head) {
      return json({ error: { code: 'DOWNLOAD_FAILED', message: 'Relay object not found or expired.' } }, 404);
    }

    const expiresAt = Number(head.customMetadata?.expiresAt || Date.now() + ttlSec * 1000);
    if (Date.now() > expiresAt) {
      await env.RELAY_BUCKET.delete(`relay/${roomId}/${objectId}.enc`);
      return json({ error: { code: 'DOWNLOAD_FAILED', message: 'Relay object expired.' } }, 404);
    }

    const downloadToken = await signToken(env.RELAY_SIGNING_SECRET, {
      objectId,
      roomId,
      action: 'download',
      exp: Math.min(expiresAt, Date.now() + 5 * 60 * 1000),
    });

    return json({
      objectId,
      downloadUrl: `/api/relay/objects/${objectId}/download`,
      downloadToken,
      expiresAt,
    });
  }

  // GET /api/relay/objects/:objectId/download
  if (request.method === 'GET' && url.pathname.endsWith('/download')) {
    const parts = url.pathname.split('/');
    const objectId = parts[parts.length - 2] || '';
    if (!UUID_RE.test(objectId)) {
      return json({ error: { code: 'DOWNLOAD_FAILED', message: 'Invalid object identifier.' } }, 400);
    }
    const token = request.headers.get('X-Relay-Token') || extractBearer(request) || url.searchParams.get('token') || '';
    const verified = await verifyToken(env.RELAY_SIGNING_SECRET, token);
    if (!verified || verified.action !== 'download' || verified.objectId !== objectId) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Invalid download token.' } }, 401);
    }
    const obj = await env.RELAY_BUCKET.get(`relay/${verified.roomId}/${objectId}.enc`);
    if (!obj) {
      return json({ error: { code: 'DOWNLOAD_FAILED', message: 'Object not found or expired.' } }, 404);
    }
    return new Response(obj.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(obj.size),
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  // DELETE /api/relay/objects/:objectId
  if (request.method === 'DELETE' && url.pathname.startsWith('/api/relay/objects/')) {
    const objectId = url.pathname.split('/').pop() || '';
    const roomId = url.searchParams.get('roomId') || '';
    const token = extractBearer(request);
    if (!token || !UUID_RE.test(objectId) || !(await verifyPeerSession(env, roomId, token))) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Authorization required.' } }, 401);
    }
    await env.RELAY_BUCKET.delete(`relay/${roomId}/${objectId}.enc`);
    return new Response(null, { status: 204 });
  }

  return json({ error: { code: 'CONNECTION_FAILED', message: 'Relay endpoint not found' } }, 404);
}
