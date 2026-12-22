/**
 * Cloudflare Worker entry point implementing the same Quick Sync HTTP + WebSocket
 * API as the local Express server, backed by Durable Objects (signalling) and R2 (encrypted relay).
 * Deploy independently with: `npx wrangler deploy -c workers/wrangler.toml`
 */

import { isValidAnalyticsEvent, isValidPairingCode, normalizePairingCode } from '../../../packages/shared/index.ts';
import { RoomDurableObject } from '../../signalling/src/RoomDurableObject.ts';
import { handleR2RelayRequest } from '../../storage/src/r2Relay.ts';

export { RoomDurableObject };

export interface WorkerEnv {
  ROOMS: DurableObjectNamespace;
  RELAY_BUCKET: R2Bucket;
  RELAY_SIGNING_SECRET: string;
  ANALYTICS_ADMIN_KEY?: string;
  ALLOWED_ORIGINS?: string;
  SESSION_TTL_SECONDS?: string;
  RELAY_TTL_SECONDS?: string;
  MAX_RELAY_FILE_BYTES?: string;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

const UUID_RE = /^[a-f0-9-]{36}$/i;

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isOriginAllowed(origin: string | null, requestUrl: URL, env: WorkerEnv): boolean {
  if (!origin) return true;
  if (origin === requestUrl.origin) return true;
  const list = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.includes(origin);
}

function withCors(res: Response, origin: string | null): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Relay-Token');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  }
  return new Response(res.body, { status: res.status, headers });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');

    if (!isOriginAllowed(origin, url, env)) {
      return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Cross-origin request denied.' } }, 403);
    }

    if (request.method === 'OPTIONS') {
      return withCors(new Response(null, { status: 204 }), origin);
    }

    if (url.pathname === '/api/health') {
      return withCors(
        jsonResponse({
          status: 'ok',
          service: 'quick-sync',
          runtime: 'cloudflare-workers',
          hasTurnConfigured: Boolean(env.TURN_URLS?.trim()),
          timestamp: new Date().toISOString(),
        }),
        origin
      );
    }

    if (url.pathname === '/api/rtc-config') {
      const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ];
      let hasTurn = false;
      if (env.TURN_URLS?.trim()) {
        iceServers.push({
          urls: env.TURN_URLS.split(',').map((s) => s.trim()).filter(Boolean),
          ...(env.TURN_USERNAME ? { username: env.TURN_USERNAME } : {}),
          ...(env.TURN_CREDENTIAL ? { credential: env.TURN_CREDENTIAL } : {}),
        });
        hasTurn = true;
      }
      return withCors(
        jsonResponse({
          iceServers,
          hasTurn,
          maxRelayFileBytes: Number(env.MAX_RELAY_FILE_BYTES || 104857600),
          relayTtlSeconds: Number(env.RELAY_TTL_SECONDS || 900),
          sessionTtlSeconds: Number(env.SESSION_TTL_SECONDS || 600),
        }),
        origin
      );
    }

    // Create pairing room in dedicated Durable Object + register pairingCode -> roomId directory
    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      const body = (await request.json().catch(() => ({}))) as { deviceName?: string; deviceType?: unknown };
      const roomId = crypto.randomUUID();
      const roomStub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      const createRes = await roomStub.fetch('https://room.internal/internal/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          deviceName: body.deviceName,
          deviceType: body.deviceType,
          ttlSeconds: Number(env.SESSION_TTL_SECONDS || 600),
        }),
      });
      const created = (await createRes.json()) as {
        roomId: string;
        pairingCode: string;
        expiresAt: number;
      };
      const dirStub = env.ROOMS.get(env.ROOMS.idFromName('global-directory'));
      await dirStub.fetch(`https://dir.internal/directory/${created.pairingCode}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: created.roomId, expiresAt: created.expiresAt }),
      });
      return withCors(jsonResponse(created, 201), origin);
    }

    // Join pairing room via roomId or 6-character pairingCode
    if (request.method === 'POST' && url.pathname === '/api/rooms/join') {
      const body = (await request.json().catch(() => ({}))) as {
        pairingCode?: string;
        roomId?: string;
        pairingSecret?: string;
        nonce?: string;
        deviceName?: string;
        deviceType?: unknown;
      };

      let roomId = body.roomId && UUID_RE.test(body.roomId) ? body.roomId : '';
      if (!roomId) {
        if (!body.pairingCode || !isValidPairingCode(body.pairingCode)) {
          return withCors(
            jsonResponse({ error: { code: 'PAIRING_FAILED', message: 'Enter a valid 6-character pairing code.' } }, 400),
            origin
          );
        }
        const dirStub = env.ROOMS.get(env.ROOMS.idFromName('global-directory'));
        const lookup = await dirStub.fetch(`https://dir.internal/directory/${normalizePairingCode(body.pairingCode)}`);
        if (!lookup.ok) {
          return withCors(
            jsonResponse({ error: { code: 'PAIRING_FAILED', message: 'No active pairing session matches that code.' } }, 404),
            origin
          );
        }
        const resolved = (await lookup.json()) as { roomId: string };
        roomId = resolved.roomId;
      }

      const roomStub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      const joinRes = await roomStub.fetch('https://room.internal/internal/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return withCors(joinRes, origin);
    }

    // Inspect or close room by roomId
    if (url.pathname.startsWith('/api/rooms/')) {
      const roomId = url.pathname.slice('/api/rooms/'.length);
      if (!UUID_RE.test(roomId)) {
        return withCors(jsonResponse({ error: { code: 'PAIRING_FAILED', message: 'Invalid room ID.' } }, 400), origin);
      }
      const roomStub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      if (request.method === 'GET') {
        const auth = request.headers.get('Authorization') || '';
        const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
        if (!token) {
          return withCors(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Missing session token.' } }, 401), origin);
        }
        const res = await roomStub.fetch('https://room.internal/internal/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        return withCors(res, origin);
      }
      if (request.method === 'DELETE') {
        const res = await roomStub.fetch('https://room.internal/internal/room', {
          method: 'DELETE',
          headers: { Authorization: request.headers.get('Authorization') || '' },
        });
        return withCors(res, origin);
      }
    }

    // Encrypted R2 relay routes
    if (url.pathname.startsWith('/api/relay/')) {
      const res = await handleR2RelayRequest(request, env, url);
      return withCors(res, origin);
    }

    // Aggregate analytics endpoints (no PII)
    if (request.method === 'POST' && url.pathname === '/api/analytics/event') {
      const body = (await request.json().catch(() => ({}))) as { event?: string };
      if (!isValidAnalyticsEvent(body.event)) {
        return withCors(jsonResponse({ error: { code: 'UNSUPPORTED_FILE', message: 'Invalid analytics event.' } }, 400), origin);
      }
      return withCors(new Response(null, { status: 204 }), origin);
    }

    if (request.method === 'GET' && url.pathname === '/api/analytics/summary') {
      const adminKey = env.ANALYTICS_ADMIN_KEY?.trim();
      if (!adminKey) {
        return withCors(
          jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Analytics summary disabled.' } }, 403),
          origin
        );
      }
      const auth = request.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!constantTimeEqual(token, adminKey)) {
        return withCors(jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Invalid analytics authorization.' } }, 401), origin);
      }
      return withCors(jsonResponse({ runtime: 'cloudflare-workers', note: 'Use Workers Analytics Engine for global telemetry.' }), origin);
    }

    // WebSocket signalling upgrade routed to the room's Durable Object
    if (url.pathname === '/ws/signal') {
      const roomId = url.searchParams.get('roomId') || '';
      if (!UUID_RE.test(roomId)) {
        return jsonResponse({ error: { code: 'PAIRING_FAILED', message: 'roomId query parameter is required.' } }, 400);
      }
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      return stub.fetch(request);
    }

    return withCors(jsonResponse({ error: { code: 'CONNECTION_FAILED', message: 'Not found' } }, 404), origin);
  },
};
