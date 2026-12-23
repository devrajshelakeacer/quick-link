import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  isValidAnalyticsEvent,
  isValidPairingCode,
  isValidUuid,
  type ErrorCode,
  type RtcConfigResponse,
  type SignalClientMessage,
} from '../packages/shared/index.ts';
import { AggregateAnalyticsStore } from './analytics.ts';
import { NearbyLobby } from './nearby.ts';
import { RelayStorage, getMaxRelayBytes, getRelayMaxDownloads, getRelayTtlSeconds } from './relay.ts';
import { RoomManager, getSessionTtlMs } from './rooms.ts';
import {
  SlidingWindowRateLimiter,
  constantTimeEqual,
  getClientIp,
  isAllowedOrigin,
  securityHeadersMiddleware,
  signRelayToken,
  verifyRelayToken,
} from './security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

export interface CreateServerOptions {
  skipFrontend?: boolean;
  rateLimitMaxApi?: number;
  rateLimitMaxPair?: number;
}

export interface QuickSyncServerHandle {
  app: express.Express;
  server: http.Server;
  wss: WebSocketServer;
  roomManager: RoomManager;
  relayStorage: RelayStorage;
  nearbyLobby: NearbyLobby;
  analytics: AggregateAnalyticsStore;
  mountFrontend: () => Promise<void>;
  close: () => Promise<void>;
}

interface TrackedSocket extends WebSocket {
  isAlive?: boolean;
  roomId?: string;
  peerId?: string;
  nearbyId?: string;
  clientIp?: string;
}

export function createQuickSyncServer(options: CreateServerOptions = {}): QuickSyncServerHandle {
  const analytics = new AggregateAnalyticsStore();
  const relayStorage = new RelayStorage();
  const nearbyLobby = new NearbyLobby();
  const roomManager = new RoomManager({
    onExpire: (roomId) => {
      relayStorage.deleteForRoom(roomId);
      analytics.record('session_expired');
    },
  });

  const apiLimiter = new SlidingWindowRateLimiter(options.rateLimitMaxApi ?? 120, 60_000);
  const pairLimiter = new SlidingWindowRateLimiter(options.rateLimitMaxPair ?? 30, 60_000);
  const analyticsLimiter = new SlidingWindowRateLimiter(60, 60_000);

  const sweepTimer = setInterval(() => {
    roomManager.sweepExpired();
    relayStorage.sweepExpired();
    apiLimiter.cleanup();
    pairLimiter.cleanup();
    analyticsLimiter.cleanup();
  }, 30_000);
  sweepTimer.unref();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (origin && !isAllowedOrigin(origin, host)) {
      res.status(403).json({ error: { code: 'UNAUTHORIZED', message: 'Cross-origin request denied.' } });
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Relay-Token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/relay/objects/') && req.method === 'PUT') {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  const sendError = (res: Response, code: ErrorCode, message: string, statusCode: number) => {
    res.status(statusCode).json({ error: { code, message } });
  };

  const extractBearer = (req: Request): string | null => {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) return null;
    const token = h.slice(7).trim();
    return token.length > 0 ? token : null;
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'quick-link',
      uptimeSeconds: Math.floor(process.uptime()),
      activeRooms: roomManager.activeRoomCount,
      relayObjects: relayStorage.activeObjectCount,
      maxRelayFileBytes: getMaxRelayBytes(),
      hasTurnConfigured: Boolean(process.env.TURN_URLS?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/rtc-config', (_req, res) => {
    const iceServers: RTCIceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ];
    let hasTurn = false;
    const turnUrls = (process.env.TURN_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (turnUrls.length > 0) {
      iceServers.push({
        urls: turnUrls,
        ...(process.env.TURN_USERNAME?.trim() ? { username: process.env.TURN_USERNAME.trim() } : {}),
        ...(process.env.TURN_CREDENTIAL?.trim() ? { credential: process.env.TURN_CREDENTIAL.trim() } : {}),
      });
      hasTurn = true;
    }
    const payload: RtcConfigResponse = {
      iceServers,
      hasTurn,
      maxRelayFileBytes: getMaxRelayBytes(),
      relayTtlSeconds: getRelayTtlSeconds(),
      sessionTtlSeconds: Math.floor(getSessionTtlMs() / 1000),
    };
    res.json(payload);
  });

  app.post('/api/rooms', (req, res) => {
    if (!pairLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many pairing requests.', 429);
    try {
      const created = roomManager.createRoom(
        typeof req.body?.deviceName === 'string' ? req.body.deviceName : 'My Device',
        req.body?.deviceType
      );
      analytics.record('pairing_started');
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === 'SERVER_FULL') {
        return sendError(res, 'RATE_LIMITED', 'Server is temporarily at room capacity. Please try again shortly.', 503);
      }
      return sendError(res, 'CONNECTION_FAILED', 'Could not create pairing room.', 500);
    }
  });

  app.post('/api/rooms/join', (req, res) => {
    if (!pairLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many join attempts.', 429);
    const pairingCode = typeof req.body?.pairingCode === 'string' ? req.body.pairingCode : undefined;
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : undefined;
    const pairingSecret = typeof req.body?.pairingSecret === 'string' ? req.body.pairingSecret : undefined;
    const nonce = typeof req.body?.nonce === 'string' ? req.body.nonce : undefined;
    const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName : 'Guest Device';

    if (!roomId && (!pairingCode || !isValidPairingCode(pairingCode))) {
      return sendError(res, 'PAIRING_FAILED', 'Enter a valid 6-character pairing code.', 400);
    }
    const result = roomManager.joinRoom({ pairingCode, roomId, pairingSecret, nonce, deviceName, deviceType: req.body?.deviceType });
    if (!result.ok) {
      const status = result.code === 'SESSION_EXPIRED' ? 410 : result.code === 'UNAUTHORIZED' ? 401 : 400;
      return sendError(res, result.code, result.message, status);
    }
    if (result.data.status === 'paired') analytics.record('pairing_completed');
    res.json(result.data);
  });

  app.get('/api/rooms/:roomId', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many requests.', 429);
    const token = extractBearer(req);
    if (!token) return sendError(res, 'UNAUTHORIZED', 'Missing session token.', 401);
    const auth = roomManager.authenticatePeer(req.params.roomId, token);
    if (!auth) return sendError(res, 'SESSION_EXPIRED', 'Session expired or unauthorized.', 401);
    res.json({
      roomId: auth.room.roomId,
      pairingCode: auth.room.pairingCode,
      peerId: auth.peer.peerId,
      role: auth.peer.role,
      approved: auth.peer.approved,
      status: auth.room.status,
      expiresAt: auth.room.expiresAt,
      peers: roomManager.publicPeers(auth.room),
    });
  });

  app.delete('/api/rooms/:roomId', (req, res) => {
    const token = extractBearer(req);
    if (!token) return sendError(res, 'UNAUTHORIZED', 'Missing session token.', 401);
    const auth = roomManager.authenticatePeer(req.params.roomId, token);
    if (!auth) {
      res.status(204).end();
      return;
    }
    if (auth.peer.role === 'host') {
      relayStorage.deleteForRoom(auth.room.roomId);
      roomManager.deleteRoom(auth.room.roomId, false);
    } else {
      const removed = roomManager.removePeer(auth.room.roomId, auth.peer.peerId);
      if (removed.room) {
        roomManager.broadcastApproved(removed.room, {
          type: 'peer:left',
          peerId: auth.peer.peerId,
          peers: roomManager.publicPeers(removed.room),
        });
      }
    }
    res.status(204).end();
  });

  app.post('/api/relay/upload-token', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many requests.', 429);
    const token = extractBearer(req);
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : '';
    const sizeBytes = Number(req.body?.sizeBytes);
    if (!token || !roomId) return sendError(res, 'UNAUTHORIZED', 'Session authorization required.', 401);
    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) return sendError(res, 'UNAUTHORIZED', 'Active paired session required.', 401);
    const maxBytes = getMaxRelayBytes();
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
      return sendError(res, 'FILE_TOO_LARGE', 'Encrypted payload exceeds relay limit.', 413);
    }
    let meta;
    try {
      meta = relayStorage.reserve(roomId, sizeBytes);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'ROOM_RELAY_LIMIT') {
        return sendError(res, 'RATE_LIMITED', 'Too many active relay uploads for this room.', 429);
      }
      if (code === 'RELAY_QUOTA_EXCEEDED') {
        return sendError(res, 'UPLOAD_FAILED', 'Relay storage is temporarily full. Please try again shortly.', 507);
      }
      return sendError(res, 'UPLOAD_FAILED', 'Could not reserve relay storage.', 500);
    }
    const uploadToken = signRelayToken({
      objectId: meta.objectId,
      roomId,
      action: 'upload',
      exp: Math.min(meta.expiresAt, Date.now() + 5 * 60 * 1000),
      maxBytes,
    });
    analytics.record('cloud_fallback_used');
    res.status(201).json({
      objectId: meta.objectId,
      uploadUrl: `/api/relay/objects/${meta.objectId}`,
      uploadToken,
      expiresAt: meta.expiresAt,
      maxBytes,
    });
  });

  app.put('/api/relay/objects/:objectId', async (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many requests.', 429);
    if (!isValidUuid(req.params.objectId)) return sendError(res, 'UPLOAD_FAILED', 'Invalid object identifier.', 400);
    const relayToken = (req.headers['x-relay-token'] as string | undefined) ?? extractBearer(req) ?? '';
    const verified = verifyRelayToken(relayToken);
    if (!verified || verified.action !== 'upload' || verified.objectId !== req.params.objectId) {
      return sendError(res, 'UNAUTHORIZED', 'Invalid or expired upload token.', 401);
    }
    const maxBytes = verified.maxBytes ?? getMaxRelayBytes();
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return sendError(res, 'FILE_TOO_LARGE', 'Encrypted file exceeds relay limit.', 413);
    }
    try {
      const written = await relayStorage.writeEncryptedStream(req.params.objectId, maxBytes, req);
      res.status(201).json({ objectId: req.params.objectId, storedBytes: written });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'FILE_TOO_LARGE') return sendError(res, 'FILE_TOO_LARGE', 'Encrypted file exceeds relay limit.', 413);
      return sendError(res, 'UPLOAD_FAILED', 'Could not store temporary encrypted object.', 500);
    }
  });

  app.post('/api/relay/download-token', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many requests.', 429);
    const token = extractBearer(req);
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : '';
    const objectId = typeof req.body?.objectId === 'string' ? req.body.objectId : '';
    if (!token || !roomId || !objectId) return sendError(res, 'UNAUTHORIZED', 'Missing download authorization.', 401);
    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) return sendError(res, 'UNAUTHORIZED', 'Active paired session required.', 401);
    if (!isValidUuid(objectId)) return sendError(res, 'DOWNLOAD_FAILED', 'Invalid object identifier.', 400);
    const meta = relayStorage.get(objectId);
    if (!meta || !meta.uploaded || meta.roomId !== roomId) {
      return sendError(res, 'DOWNLOAD_FAILED', 'Relay object not found or expired.', 404);
    }
    const downloadToken = signRelayToken({
      objectId,
      roomId,
      action: 'download',
      exp: Math.min(meta.expiresAt, Date.now() + 5 * 60 * 1000),
    });
    res.json({
      objectId,
      downloadUrl: `/api/relay/objects/${objectId}/download`,
      downloadToken,
      expiresAt: meta.expiresAt,
    });
  });

  app.get('/api/relay/objects/:objectId/download', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) return sendError(res, 'RATE_LIMITED', 'Too many requests.', 429);
    if (!isValidUuid(req.params.objectId)) return sendError(res, 'DOWNLOAD_FAILED', 'Invalid object identifier.', 400);
    const relayToken = (req.headers['x-relay-token'] as string | undefined) ?? extractBearer(req) ?? '';
    const verified = verifyRelayToken(relayToken);
    if (!verified || verified.action !== 'download' || verified.objectId !== req.params.objectId) {
      return sendError(res, 'UNAUTHORIZED', 'Invalid or expired download token.', 401);
    }
    const result = relayStorage.createReadStream(req.params.objectId);
    if (!result || result.meta.roomId !== verified.roomId) {
      return sendError(res, 'DOWNLOAD_FAILED', 'Encrypted file no longer available.', 404);
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(result.meta.sizeBytes));
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.on('finish', () => {
      if (result.meta.downloadCount >= getRelayMaxDownloads()) {
        relayStorage.delete(req.params.objectId);
      }
    });
    result.stream.on('error', () => {
      if (!res.headersSent) sendError(res, 'DOWNLOAD_FAILED', 'Stream interrupted.', 500);
      else res.end();
    });
    result.stream.pipe(res);
  });

  app.delete('/api/relay/objects/:objectId', (req, res) => {
    if (!isValidUuid(req.params.objectId)) return sendError(res, 'DOWNLOAD_FAILED', 'Invalid object identifier.', 400);
    const token = extractBearer(req);
    const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : '';
    if (!token || !roomId) return sendError(res, 'UNAUTHORIZED', 'Authorization required.', 401);
    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) return sendError(res, 'UNAUTHORIZED', 'Invalid session.', 401);
    const meta = relayStorage.get(req.params.objectId);
    if (meta && meta.roomId === roomId) relayStorage.delete(req.params.objectId);
    res.status(204).end();
  });

  app.post('/api/analytics/event', (req, res) => {
    if (!analyticsLimiter.allow(getClientIp(req))) {
      res.status(204).end();
      return;
    }
    if (!isValidAnalyticsEvent(req.body?.event)) {
      return sendError(res, 'UNSUPPORTED_FILE', 'Invalid analytics event.', 400);
    }
    const method = req.body?.method === 'webrtc-p2p' || req.body?.method === 'cloud-relay' ? req.body.method : undefined;
    analytics.record(req.body.event, {
      method,
      sizeBytes: typeof req.body?.sizeBytes === 'number' ? req.body.sizeBytes : undefined,
      durationMs: typeof req.body?.durationMs === 'number' ? req.body.durationMs : undefined,
      errorCode: typeof req.body?.errorCode === 'string' ? (req.body.errorCode as ErrorCode) : undefined,
    });
    res.status(204).end();
  });

  app.get('/api/analytics/summary', (req, res) => {
    const adminKey = process.env.ANALYTICS_ADMIN_KEY?.trim();
    if (!adminKey) return sendError(res, 'UNAUTHORIZED', 'Analytics summary disabled.', 403);
    if (!constantTimeEqual(extractBearer(req) ?? '', adminKey)) {
      return sendError(res, 'UNAUTHORIZED', 'Invalid analytics authorization.', 401);
    }
    res.json(analytics.getSummary());
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    try {
      const pathname = new URL(req.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws/signal') {
        wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      const ws = client as TrackedSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25_000);
  heartbeat.unref();

  wss.on('connection', (rawSocket, req) => {
    const ws = rawSocket as TrackedSocket;
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (req.headers.origin && !isAllowedOrigin(req.headers.origin, host)) {
      ws.close(1008, 'Origin not allowed');
      return;
    }
    ws.isAlive = true;
    // Use rightmost proxy-appended IP in production (prevents client XFF spoofing)
    const fwd = req.headers['x-forwarded-for'];
    ws.clientIp =
      (process.env.NODE_ENV === 'production' && typeof fwd === 'string' && fwd.length > 0
        ? fwd.split(',').pop()?.trim()
        : undefined) ??
      req.socket.remoteAddress ??
      'unknown';
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      let msg: SignalClientMessage;
      try {
        msg = JSON.parse(data.toString('utf8'));
      } catch {
        ws.send(JSON.stringify({ type: 'error', code: 'PAIRING_FAILED', message: 'Invalid signalling frame.' }));
        return;
      }

      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (msg.type === 'nearby:announce') {
        const res = nearbyLobby.announce(ws, ws.clientIp ?? 'unknown', msg.deviceName, msg.deviceType, ws.nearbyId);
        if (!res.ok) {
          ws.send(JSON.stringify({ type: 'error', code: 'RATE_LIMITED', message: res.message }));
          return;
        }
        ws.nearbyId = res.entry.nearbyId;
        return;
      }

      if (msg.type === 'nearby:leave') {
        if (ws.nearbyId) {
          nearbyLobby.leave(ws.nearbyId);
          ws.nearbyId = undefined;
        }
        return;
      }

      if (msg.type === 'nearby:invite') {
        if (!ws.nearbyId || typeof msg.targetNearbyId !== 'string') return;
        if (!nearbyLobby.invite(ws.nearbyId, msg.targetNearbyId)) {
          ws.send(JSON.stringify({ type: 'error', code: 'PAIRING_FAILED', message: 'Nearby device is no longer available.' }));
        }
        return;
      }

      if (msg.type === 'nearby:respond') {
        if (!ws.nearbyId || typeof msg.fromNearbyId !== 'string') return;
        nearbyLobby.respond(
          ws.nearbyId,
          msg.fromNearbyId,
          Boolean(msg.accept),
          typeof msg.roomId === 'string' ? msg.roomId : undefined,
          typeof msg.pairingSecret === 'string' ? msg.pairingSecret : undefined
        );
        return;
      }

      if (msg.type === 'room:join') {
        if (typeof msg.roomId !== 'string' || typeof msg.token !== 'string' || !msg.roomId || !msg.token) {
          ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Invalid room credentials.' }));
          ws.close(4000, 'Unauthorized');
          return;
        }
        const auth = roomManager.authenticatePeer(msg.roomId, msg.token);
        if (!auth) {
          ws.send(JSON.stringify({ type: 'error', code: 'SESSION_EXPIRED', message: 'Session expired or unauthorized.' }));
          ws.close(4000, 'Unauthorized');
          return;
        }
        ws.roomId = auth.room.roomId;
        ws.peerId = auth.peer.peerId;
        const room = roomManager.attachSocket(auth.room.roomId, auth.peer.peerId, ws, msg.deviceName, msg.deviceType);
        if (!room) return;
        ws.send(
          JSON.stringify({
            type: 'room:joined',
            roomId: room.roomId,
            pairingCode: room.pairingCode,
            peerId: auth.peer.peerId,
            role: auth.peer.role,
            status: auth.peer.approved ? room.status : 'awaiting-approval',
            expiresAt: room.expiresAt,
            peers: auth.peer.approved ? roomManager.publicPeers(room) : [],
          })
        );
        if (auth.peer.role === 'guest' && !auth.peer.approved) {
          roomManager.sendToPeer(room, room.hostPeerId, {
            type: 'pairing:request',
            guest: {
              peerId: auth.peer.peerId,
              deviceName: auth.peer.deviceName,
              deviceType: auth.peer.deviceType,
              role: 'guest',
              joinedAt: auth.peer.joinedAt,
            },
          });
        } else if (auth.peer.approved) {
          roomManager.broadcastApproved(
            room,
            {
              type: 'peer:joined',
              peer: {
                peerId: auth.peer.peerId,
                deviceName: auth.peer.deviceName,
                deviceType: auth.peer.deviceType,
                role: auth.peer.role,
                joinedAt: auth.peer.joinedAt,
              },
              peers: roomManager.publicPeers(room),
            },
            auth.peer.peerId
          );
        }
        return;
      }

      if (!ws.roomId || !ws.peerId) {
        ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Join a room first.' }));
        return;
      }
      const room = roomManager.getRoomInfo(ws.roomId);
      if (!room) {
        ws.send(JSON.stringify({ type: 'room:expired' }));
        return;
      }
      const sender = room.peers.get(ws.peerId);
      if (!sender) {
        ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Peer not in room.' }));
        return;
      }

      if (msg.type === 'pairing:approve') {
        if (roomManager.approveGuest(room, ws.peerId, msg.guestPeerId)) {
          analytics.record('pairing_completed');
          roomManager.broadcastApproved(room, { type: 'pairing:approved', peers: roomManager.publicPeers(room) });
        }
        return;
      }
      if (msg.type === 'pairing:reject') {
        const rejected = roomManager.rejectGuest(room, ws.peerId, msg.guestPeerId);
        if (rejected?.socket && rejected.socket.readyState === 1) {
          rejected.socket.send(JSON.stringify({ type: 'pairing:rejected', reason: msg.reason ?? 'Declined by host.' }));
          rejected.socket.close(4003, 'Pairing rejected');
        }
        return;
      }
      if (msg.type === 'room:leave') {
        const res = roomManager.removePeer(ws.roomId, ws.peerId);
        if (res.removedRole === 'host') relayStorage.deleteForRoom(ws.roomId);
        else if (res.room) {
          roomManager.broadcastApproved(res.room, {
            type: 'peer:left',
            peerId: ws.peerId,
            peers: roomManager.publicPeers(res.room),
          });
        }
        ws.roomId = undefined;
        ws.peerId = undefined;
        return;
      }

      if (!sender.approved) {
        ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Waiting for host approval.' }));
        return;
      }
      if (msg.type === 'webrtc:offer' || msg.type === 'webrtc:answer' || msg.type === 'webrtc:ice' || msg.type === 'control:relay') {
        const target = room.peers.get(msg.targetPeerId);
        if (!target || !target.approved) return;
        if (msg.type === 'webrtc:offer') {
          roomManager.sendToPeer(room, target.peerId, { type: 'webrtc:offer', fromPeerId: sender.peerId, sdp: msg.sdp });
        } else if (msg.type === 'webrtc:answer') {
          roomManager.sendToPeer(room, target.peerId, { type: 'webrtc:answer', fromPeerId: sender.peerId, sdp: msg.sdp });
        } else if (msg.type === 'webrtc:ice') {
          roomManager.sendToPeer(room, target.peerId, { type: 'webrtc:ice', fromPeerId: sender.peerId, candidate: msg.candidate });
        } else {
          roomManager.sendToPeer(room, target.peerId, { type: 'control:relay', fromPeerId: sender.peerId, payload: msg.payload });
        }
      }
    });

    ws.on('close', () => {
      if (ws.nearbyId) {
        nearbyLobby.leave(ws.nearbyId);
        ws.nearbyId = undefined;
      }
      if (ws.roomId && ws.peerId) roomManager.detachSocket(ws.roomId, ws.peerId, ws);
    });
  });

  let viteCloser: (() => Promise<void>) | null = null;

  async function mountFrontend() {
    if (options.skipFrontend) return;
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: process.env.DISABLE_HMR === 'true' ? false : { server } },
        appType: 'spa',
      });
      viteCloser = () => vite.close();
      app.use(vite.middlewares);
    } else {
      const fs = await import('node:fs');
      const staticRoot = fs.existsSync(path.join(__dirname, 'index.html')) ? __dirname : path.resolve(ROOT_DIR, 'dist');
      app.use(
        express.static(staticRoot, {
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=86400');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(staticRoot, 'index.html'));
      });
    }
  }

  async function close() {
    clearInterval(sweepTimer);
    clearInterval(heartbeat);
    for (const c of wss.clients) {
      try {
        c.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (viteCloser) await viteCloser().catch(() => {});
    await new Promise<void>((resolve) => server.close(() => resolve()));
    relayStorage.sweepExpired();
  }

  return { app, server, wss, roomManager, relayStorage, nearbyLobby, analytics, mountFrontend, close };
}
