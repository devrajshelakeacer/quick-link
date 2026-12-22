import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  QuickSyncError,
  isValidAnalyticsEvent,
  isValidPairingCode,
  type ErrorCode,
  type RtcConfigResponse,
  type SignalClientMessage,
} from '../packages/shared/index.ts';
import { AggregateAnalyticsStore } from './analytics.ts';
import { RelayStorage, getMaxRelayBytes, getRelayTtlSeconds } from './relay.ts';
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
  analytics: AggregateAnalyticsStore;
  mountFrontend: () => Promise<void>;
  close: () => Promise<void>;
}

const UUID_RE = /^[a-f0-9-]{36}$/i;

export function createQuickSyncServer(options: CreateServerOptions = {}): QuickSyncServerHandle {
  const isProduction = process.env.NODE_ENV === 'production';

  const analytics = new AggregateAnalyticsStore();
  const relayStorage = new RelayStorage();
  const roomManager = new RoomManager({
    onExpire: (roomId) => {
      relayStorage.deleteForRoom(roomId);
      analytics.record('session_expired');
    },
  });

  const apiLimiter = new SlidingWindowRateLimiter(options.rateLimitMaxApi ?? 120, 60_000);
  const pairLimiter = new SlidingWindowRateLimiter(options.rateLimitMaxPair ?? 30, 60_000);
  const analyticsLimiter = new SlidingWindowRateLimiter(60, 60_000);

  const sweepInterval = setInterval(() => {
    roomManager.sweepExpired();
    relayStorage.sweepExpired();
    apiLimiter.cleanup();
    pairLimiter.cleanup();
    analyticsLimiter.cleanup();
  }, 30_000);
  sweepInterval.unref();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeadersMiddleware);

  // Strict origin validation for cross-origin API requests
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (origin && !isAllowedOrigin(origin, host)) {
      res.status(403).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Cross-origin request denied.',
        },
      });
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

  // JSON body parser for non-binary API routes
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/relay/objects/') && req.method === 'PUT') {
      next();
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  function sendError(
    res: Response,
    err: QuickSyncError | { code: ErrorCode; message: string; statusCode?: number; recovery?: string }
  ) {
    const status = err instanceof QuickSyncError ? err.statusCode : (err.statusCode ?? 400);
    res.status(status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.recovery ? { recovery: err.recovery } : {}),
      },
    });
  }

  function extractBearer(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    const token = header.slice('Bearer '.length).trim();
    return token.length > 0 ? token : null;
  }

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'quick-sync',
      uptimeSeconds: Math.floor(process.uptime()),
      activeRooms: roomManager.activeRoomCount,
      relayObjects: relayStorage.activeObjectCount,
      maxRelayFileBytes: getMaxRelayBytes(),
      hasTurnConfigured: Boolean(process.env.TURN_URLS?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // WebRTC ICE configuration (STUN + optional env-configured TURN)
  app.get('/api/rtc-config', (_req, res) => {
    const iceServers: RTCIceServer[] = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ];

    const turnUrlsRaw = process.env.TURN_URLS?.trim();
    const turnUsername = process.env.TURN_USERNAME?.trim();
    const turnCredential = process.env.TURN_CREDENTIAL?.trim();
    let hasTurn = false;

    if (turnUrlsRaw) {
      const urls = turnUrlsRaw
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        iceServers.push({
          urls,
          ...(turnUsername ? { username: turnUsername } : {}),
          ...(turnCredential ? { credential: turnCredential } : {}),
        });
        hasTurn = true;
      }
    }

    const response: RtcConfigResponse = {
      iceServers,
      hasTurn,
      maxRelayFileBytes: getMaxRelayBytes(),
      relayTtlSeconds: getRelayTtlSeconds(),
      sessionTtlSeconds: Math.floor(getSessionTtlMs() / 1000),
    };

    res.json(response);
  });

  // Create a new pairing room
  app.post('/api/rooms', (req, res) => {
    if (!pairLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many pairing requests. Please wait a moment.', statusCode: 429 });
      return;
    }
    const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName : 'My Device';
    const deviceType = req.body?.deviceType;
    const created = roomManager.createRoom(deviceName, deviceType);
    analytics.record('pairing_started');
    res.status(201).json(created);
  });

  // Join an existing pairing room via code or QR credential
  app.post('/api/rooms/join', (req, res) => {
    if (!pairLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many join attempts. Please wait a moment.', statusCode: 429 });
      return;
    }

    const pairingCode = typeof req.body?.pairingCode === 'string' ? req.body.pairingCode : undefined;
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : undefined;
    const pairingSecret = typeof req.body?.pairingSecret === 'string' ? req.body.pairingSecret : undefined;
    const nonce = typeof req.body?.nonce === 'string' ? req.body.nonce : undefined;
    const deviceName = typeof req.body?.deviceName === 'string' ? req.body.deviceName : 'Guest Device';
    const deviceType = req.body?.deviceType;

    if (!roomId && (!pairingCode || !isValidPairingCode(pairingCode))) {
      sendError(res, { code: 'PAIRING_FAILED', message: 'Enter a valid 6-character pairing code.', statusCode: 400 });
      return;
    }

    const result = roomManager.joinRoom({ pairingCode, roomId, pairingSecret, deviceName, deviceType, nonce });
    if (!result.ok) {
      sendError(res, {
        code: result.code,
        message: result.message,
        statusCode: result.code === 'SESSION_EXPIRED' ? 410 : result.code === 'UNAUTHORIZED' ? 401 : 400,
      });
      return;
    }

    if (result.data.status === 'paired') {
      analytics.record('pairing_completed');
    }

    res.json(result.data);
  });

  // Validate active session
  app.get('/api/rooms/:roomId', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many requests.', statusCode: 429 });
      return;
    }
    const token = extractBearer(req);
    if (!token) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Missing session token.', statusCode: 401 });
      return;
    }
    const auth = roomManager.authenticatePeer(req.params.roomId, token);
    if (!auth) {
      sendError(res, { code: 'SESSION_EXPIRED', message: 'Session expired or unauthorized.', statusCode: 401 });
      return;
    }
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

  // Delete / close a room explicitly
  app.delete('/api/rooms/:roomId', (req, res) => {
    const token = extractBearer(req);
    if (!token) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Missing session token.', statusCode: 401 });
      return;
    }
    const auth = roomManager.authenticatePeer(req.params.roomId, token);
    if (!auth) {
      res.status(204).end();
      return;
    }
    if (auth.peer.role === 'host') {
      relayStorage.deleteForRoom(auth.room.roomId);
      roomManager.deleteRoom(auth.room.roomId, false);
    } else {
      const result = roomManager.removePeer(auth.room.roomId, auth.peer.peerId);
      if (result.room) {
        roomManager.broadcastApproved(result.room, {
          type: 'peer:left',
          peerId: auth.peer.peerId,
          peers: roomManager.publicPeers(result.room),
        });
      }
    }
    res.status(204).end();
  });

  // Request short-lived upload authorization for encrypted cloud relay fallback
  app.post('/api/relay/upload-token', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many requests.', statusCode: 429 });
      return;
    }
    const token = extractBearer(req);
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : '';
    const sizeBytes = Number(req.body?.sizeBytes);

    if (!token || !roomId) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Session authorization is required.', statusCode: 401 });
      return;
    }
    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Active paired session required for cloud relay.', statusCode: 401 });
      return;
    }

    const maxBytes = getMaxRelayBytes();
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
      sendError(res, {
        code: 'FILE_TOO_LARGE',
        message: `Encrypted payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB relay limit.`,
        statusCode: 413,
      });
      return;
    }

    const meta = relayStorage.reserve(roomId);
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

  // Upload encrypted binary blob to temporary relay
  app.put('/api/relay/objects/:objectId', async (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many requests.', statusCode: 429 });
      return;
    }

    if (!UUID_RE.test(req.params.objectId)) {
      sendError(res, { code: 'UPLOAD_FAILED', message: 'Invalid relay object identifier.', statusCode: 400 });
      return;
    }

    const relayToken = (req.headers['x-relay-token'] as string | undefined) ?? extractBearer(req) ?? '';
    const verified = verifyRelayToken(relayToken);
    if (!verified || verified.action !== 'upload' || verified.objectId !== req.params.objectId) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Invalid or expired upload authorization.', statusCode: 401 });
      return;
    }

    const maxBytes = verified.maxBytes ?? getMaxRelayBytes();
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      sendError(res, { code: 'FILE_TOO_LARGE', message: 'Encrypted file exceeds the relay limit.', statusCode: 413 });
      return;
    }

    try {
      const written = await relayStorage.writeEncryptedStream(req.params.objectId, maxBytes, req);
      res.status(201).json({ objectId: req.params.objectId, storedBytes: written });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      if (msg === 'FILE_TOO_LARGE') {
        sendError(res, { code: 'FILE_TOO_LARGE', message: 'Encrypted file exceeds the relay limit.', statusCode: 413 });
        return;
      }
      sendError(res, { code: 'UPLOAD_FAILED', message: 'Could not store temporary encrypted object.', statusCode: 500 });
    }
  });

  // Request short-lived download authorization for paired receiver
  app.post('/api/relay/download-token', (req, res) => {
    if (!apiLimiter.allow(getClientIp(req))) {
      sendError(res, { code: 'RATE_LIMITED', message: 'Too many requests.', statusCode: 429 });
      return;
    }

    const token = extractBearer(req);
    const roomId = typeof req.body?.roomId === 'string' ? req.body.roomId : '';
    const objectId = typeof req.body?.objectId === 'string' ? req.body.objectId : '';

    if (!token || !roomId || !objectId) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Missing download authorization parameters.', statusCode: 401 });
      return;
    }

    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Active paired session required.', statusCode: 401 });
      return;
    }

    if (!UUID_RE.test(objectId)) {
      sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Invalid relay object identifier.', statusCode: 400 });
      return;
    }

    const meta = relayStorage.get(objectId);
    if (!meta || !meta.uploaded || meta.roomId !== roomId) {
      sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Relay object not found or expired.', statusCode: 404 });
      return;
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

  // Download encrypted binary blob
  app.get('/api/relay/objects/:objectId/download', (req, res) => {
    if (!UUID_RE.test(req.params.objectId)) {
      sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Invalid relay object identifier.', statusCode: 400 });
      return;
    }

    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const relayToken = (req.headers['x-relay-token'] as string | undefined) ?? extractBearer(req) ?? queryToken;
    const verified = verifyRelayToken(relayToken);

    if (!verified || verified.action !== 'download' || verified.objectId !== req.params.objectId) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Invalid or expired download authorization.', statusCode: 401 });
      return;
    }

    const result = relayStorage.createReadStream(req.params.objectId);
    if (!result || result.meta.roomId !== verified.roomId) {
      sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Encrypted file no longer available.', statusCode: 404 });
      return;
    }

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(result.meta.sizeBytes));
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    result.stream.on('error', () => {
      if (!res.headersSent) {
        sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Stream interrupted.', statusCode: 500 });
      } else {
        res.end();
      }
    });

    result.stream.pipe(res);
  });

  // Acknowledge & immediately delete temporary encrypted relay object after receiver verifies integrity
  app.delete('/api/relay/objects/:objectId', (req, res) => {
    if (!UUID_RE.test(req.params.objectId)) {
      sendError(res, { code: 'DOWNLOAD_FAILED', message: 'Invalid relay object identifier.', statusCode: 400 });
      return;
    }

    const token = extractBearer(req);
    const roomId = typeof req.query.roomId === 'string' ? req.query.roomId : '';
    if (!token || !roomId) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Authorization required.', statusCode: 401 });
      return;
    }
    const auth = roomManager.authenticatePeer(roomId, token);
    if (!auth || !auth.peer.approved) {
      sendError(res, { code: 'UNAUTHORIZED', message: 'Invalid session.', statusCode: 401 });
      return;
    }
    const meta = relayStorage.get(req.params.objectId);
    if (meta && meta.roomId === roomId) {
      relayStorage.delete(req.params.objectId);
    }
    res.status(204).end();
  });

  // Privacy-conscious aggregate analytics ingestion
  app.post('/api/analytics/event', (req, res) => {
    if (!analyticsLimiter.allow(getClientIp(req))) {
      res.status(204).end();
      return;
    }
    const event = req.body?.event;
    if (!isValidAnalyticsEvent(event)) {
      res.status(400).json({ error: { code: 'UNSUPPORTED_FILE', message: 'Invalid analytics event.' } });
      return;
    }

    const method = req.body?.method === 'webrtc-p2p' || req.body?.method === 'cloud-relay' ? req.body.method : undefined;
    const sizeBytes = typeof req.body?.sizeBytes === 'number' ? req.body.sizeBytes : undefined;
    const durationMs = typeof req.body?.durationMs === 'number' ? req.body.durationMs : undefined;
    const errorCode = typeof req.body?.errorCode === 'string' ? (req.body.errorCode as ErrorCode) : undefined;

    analytics.record(event, { method, sizeBytes, durationMs, errorCode });
    res.status(204).end();
  });

  // Protected aggregate analytics summary
  app.get('/api/analytics/summary', (req, res) => {
    const adminKey = process.env.ANALYTICS_ADMIN_KEY?.trim();
    if (!adminKey) {
      res.status(403).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Analytics dashboard is disabled until ANALYTICS_ADMIN_KEY is configured.',
        },
      });
      return;
    }
    const provided = extractBearer(req) ?? '';
    if (!constantTimeEqual(provided, adminKey)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Invalid analytics authorization.',
        },
      });
      return;
    }
    res.json(analytics.getSummary());
  });

  // HTTP Server + WebSocket Signalling Server
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws/signal') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  interface TrackedSocket extends WebSocket {
    isAlive?: boolean;
    roomId?: string;
    peerId?: string;
  }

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
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    if (origin && !isAllowedOrigin(origin, host)) {
      ws.close(1008, 'Origin not allowed');
      return;
    }

    ws.isAlive = true;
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

      if (msg.type === 'room:join') {
        const auth = roomManager.authenticatePeer(msg.roomId, msg.token);
        if (!auth) {
          ws.send(JSON.stringify({ type: 'error', code: 'SESSION_EXPIRED', message: 'Pairing session expired or unauthorized.' }));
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

        if (auth.peer.role === 'host') {
          for (const p of room.peers.values()) {
            if (p.role === 'guest' && !p.approved) {
              roomManager.sendToPeer(room, room.hostPeerId, {
                type: 'pairing:request',
                guest: {
                  peerId: p.peerId,
                  deviceName: p.deviceName,
                  deviceType: p.deviceType,
                  role: 'guest',
                  joinedAt: p.joinedAt,
                },
              });
            }
          }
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
          const peers = roomManager.publicPeers(room);
          roomManager.broadcastApproved(room, { type: 'pairing:approved', peers });
        }
        return;
      }

      if (msg.type === 'pairing:reject') {
        const rejected = roomManager.rejectGuest(room, ws.peerId, msg.guestPeerId);
        if (rejected?.socket && rejected.socket.readyState === 1) {
          rejected.socket.send(JSON.stringify({ type: 'pairing:rejected', reason: msg.reason ?? 'Declined by host device.' }));
          rejected.socket.close(4003, 'Pairing rejected');
        }
        return;
      }

      if (msg.type === 'room:leave') {
        const res = roomManager.removePeer(ws.roomId, ws.peerId);
        if (res.removedRole === 'host') {
          relayStorage.deleteForRoom(ws.roomId);
        } else if (res.room) {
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
        ws.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Waiting for receiver approval.' }));
        return;
      }

      if (msg.type === 'webrtc:offer' || msg.type === 'webrtc:answer' || msg.type === 'webrtc:ice' || msg.type === 'control:relay') {
        const target = room.peers.get(msg.targetPeerId);
        if (!target || !target.approved) return;

        if (msg.type === 'webrtc:offer') {
          roomManager.sendToPeer(room, target.peerId, {
            type: 'webrtc:offer',
            fromPeerId: sender.peerId,
            sdp: msg.sdp,
          });
        } else if (msg.type === 'webrtc:answer') {
          roomManager.sendToPeer(room, target.peerId, {
            type: 'webrtc:answer',
            fromPeerId: sender.peerId,
            sdp: msg.sdp,
          });
        } else if (msg.type === 'webrtc:ice') {
          roomManager.sendToPeer(room, target.peerId, {
            type: 'webrtc:ice',
            fromPeerId: sender.peerId,
            candidate: msg.candidate,
          });
        } else if (msg.type === 'control:relay') {
          roomManager.sendToPeer(room, target.peerId, {
            type: 'control:relay',
            fromPeerId: sender.peerId,
            payload: msg.payload,
          });
        }
      }
    });

    ws.on('close', () => {
      if (ws.roomId && ws.peerId) {
        roomManager.detachSocket(ws.roomId, ws.peerId, ws);
      }
    });
  });

  let viteCloser: (() => Promise<void>) | null = null;

  async function mountFrontend() {
    if (options.skipFrontend) return;
    if (!isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const disableHmr = process.env.DISABLE_HMR === 'true' || Boolean(process.env.APP_URL);
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: disableHmr ? false : { server },
        },
        appType: 'spa',
      });
      viteCloser = () => vite.close();
      app.use(vite.middlewares);
    } else {
      const fs = await import('node:fs');
      const staticRoot = fs.existsSync(path.join(__dirname, 'index.html'))
        ? __dirname
        : path.resolve(ROOT_DIR, 'dist');
      app.use(express.static(staticRoot));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(staticRoot, 'index.html'));
      });
    }
  }

  async function close() {
    clearInterval(sweepInterval);
    clearInterval(heartbeat);
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {
        // ignore
      }
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    if (viteCloser) {
      await viteCloser().catch(() => {});
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    relayStorage.sweepExpired();
  }

  return {
    app,
    server,
    wss,
    roomManager,
    relayStorage,
    analytics,
    mountFrontend,
    close,
  };
}
