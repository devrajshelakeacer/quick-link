import {
  generateRandomPairingCode,
  normalizePairingCode,
  sanitizeDeviceName,
  validateDeviceType,
  type PeerInfo,
  type SignalClientMessage,
  type SignalServerMessage,
} from '../../../packages/shared/index.ts';

interface StoredPeer extends PeerInfo {
  tokenHash: string;
  approved: boolean;
  lastSeenAt: number;
}

interface StoredRoomState {
  roomId: string;
  pairingCode: string;
  pairingSecretHash: string;
  createdAt: number;
  expiresAt: number;
  status: 'waiting' | 'awaiting-approval' | 'paired';
  hostPeerId: string;
  peers: Record<string, StoredPeer>;
  usedNonces: string[];
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomToken(byteLen = 24): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export class RoomDurableObject {
  private sockets = new Map<string, WebSocket>();

  constructor(private readonly state: DurableObjectState) {}

  private async loadRoom(): Promise<StoredRoomState | null> {
    const room = await this.state.storage.get<StoredRoomState>('room');
    if (!room) return null;
    if (Date.now() > room.expiresAt) {
      await this.expireRoom();
      return null;
    }
    return room;
  }

  private async saveRoom(room: StoredRoomState): Promise<void> {
    await this.state.storage.put('room', room);
    await this.state.storage.setAlarm(room.expiresAt);
  }

  private publicPeers(room: StoredRoomState, includeUnapproved = false): PeerInfo[] {
    return Object.values(room.peers)
      .filter((p) => includeUnapproved || p.approved)
      .map((p) => ({
        peerId: p.peerId,
        deviceName: p.deviceName,
        deviceType: p.deviceType,
        role: p.role,
        joinedAt: p.joinedAt,
      }));
  }

  private sendToPeer(peerId: string, msg: SignalServerMessage): void {
    const sock = this.sockets.get(peerId);
    if (!sock || sock.readyState !== WebSocket.OPEN) return;
    try {
      sock.send(JSON.stringify(msg));
    } catch {
      // ignore send errors
    }
  }

  private broadcastApproved(room: StoredRoomState, msg: SignalServerMessage, excludePeerId?: string): void {
    for (const peer of Object.values(room.peers)) {
      if (!peer.approved) continue;
      if (excludePeerId && peer.peerId === excludePeerId) continue;
      this.sendToPeer(peer.peerId, msg);
    }
  }

  private async authenticate(token: string): Promise<{ room: StoredRoomState; peer: StoredPeer } | null> {
    const room = await this.loadRoom();
    if (!room || !token) return null;
    const tokenHash = await sha256Hex(token);
    for (const peer of Object.values(room.peers)) {
      if (constantTimeEqual(peer.tokenHash, tokenHash)) {
        peer.lastSeenAt = Date.now();
        return { room, peer };
      }
    }
    return null;
  }

  private async expireRoom(): Promise<void> {
    for (const socket of this.sockets.values()) {
      try {
        socket.send(JSON.stringify({ type: 'room:expired' }));
        socket.close(4000, 'Session expired');
      } catch {
        // ignore closed sockets
      }
    }
    this.sockets.clear();
    await this.state.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Code-to-roomId global directory endpoints
    if (url.pathname.startsWith('/directory/')) {
      const code = normalizePairingCode(url.pathname.slice('/directory/'.length));
      if (request.method === 'PUT') {
        const body = (await request.json()) as { roomId: string; expiresAt: number };
        await this.state.storage.put(`code:${code}`, body);
        // Opportunistically sweep expired entries so global-directory stays bounded
        const existing = await this.state.storage.list<{ roomId: string; expiresAt: number }>({ prefix: 'code:' });
        const now = Date.now();
        for (const [k, v] of existing.entries()) {
          if (now > v.expiresAt) {
            await this.state.storage.delete(k);
          }
        }
        return json({ ok: true });
      }
      if (request.method === 'GET') {
        const entry = await this.state.storage.get<{ roomId: string; expiresAt: number }>(`code:${code}`);
        if (!entry || Date.now() > entry.expiresAt) {
          if (entry) await this.state.storage.delete(`code:${code}`);
          return json({ ok: false }, 404);
        }
        return json({ ok: true, roomId: entry.roomId });
      }
      if (request.method === 'DELETE') {
        await this.state.storage.delete(`code:${code}`);
        return new Response(null, { status: 204 });
      }
    }

    // Create room state
    if (request.method === 'POST' && url.pathname === '/internal/create') {
      const body = (await request.json()) as {
        roomId: string;
        deviceName?: string;
        deviceType?: unknown;
        ttlSeconds?: number;
      };
      const now = Date.now();
      const ttlMs = Math.min(3600, Math.max(60, Number(body.ttlSeconds || 600))) * 1000;
      const expiresAt = now + ttlMs;
      const hostPeerId = crypto.randomUUID();
      const pairingCode = generateRandomPairingCode((len) => crypto.getRandomValues(new Uint8Array(len)));
      const pairingSecret = randomToken(18);
      const sessionToken = randomToken(24);

      const hostPeer: StoredPeer = {
        peerId: hostPeerId,
        deviceName: sanitizeDeviceName(body.deviceName || 'My Device'),
        deviceType: validateDeviceType(body.deviceType),
        role: 'host',
        approved: true,
        joinedAt: now,
        lastSeenAt: now,
        tokenHash: await sha256Hex(sessionToken),
      };

      const room: StoredRoomState = {
        roomId: body.roomId,
        pairingCode,
        pairingSecretHash: await sha256Hex(pairingSecret),
        createdAt: now,
        expiresAt,
        status: 'waiting',
        hostPeerId,
        peers: { [hostPeerId]: hostPeer },
        usedNonces: [],
      };

      await this.saveRoom(room);

      return json(
        {
          roomId: room.roomId,
          pairingCode,
          pairingSecret,
          sessionToken,
          peerId: hostPeerId,
          expiresAt,
        },
        201
      );
    }

    // Join room
    if (request.method === 'POST' && url.pathname === '/internal/join') {
      const room = await this.loadRoom();
      if (!room) {
        return json({ error: { code: 'PAIRING_FAILED', message: 'No active pairing session matches that code.' } }, 404);
      }

      const body = (await request.json()) as {
        pairingSecret?: string;
        nonce?: string;
        deviceName?: string;
        deviceType?: unknown;
      };

      const cleanNonce =
        typeof body.nonce === 'string' && body.nonce.length > 0 && body.nonce.length <= 128 ? body.nonce : undefined;
      if (cleanNonce && room.usedNonces.includes(cleanNonce)) {
        return json({ error: { code: 'UNAUTHORIZED', message: 'This pairing request has already been used.' } }, 401);
      }

      let approvedBySecret = false;
      if (body.pairingSecret) {
        const providedHash = await sha256Hex(body.pairingSecret);
        if (!constantTimeEqual(providedHash, room.pairingSecretHash)) {
          return json({ error: { code: 'UNAUTHORIZED', message: 'Invalid pairing credential.' } }, 401);
        }
        approvedBySecret = true;
      }

      const existingGuests = Object.values(room.peers).filter((p) => p.role === 'guest');
      if (existingGuests.length >= 2) {
        return json({ error: { code: 'PAIRING_FAILED', message: 'This session already has a pending or connected device.' } }, 400);
      }

      if (cleanNonce) {
        room.usedNonces = [...room.usedNonces.slice(-63), cleanNonce];
      }

      const now = Date.now();
      const guestPeerId = crypto.randomUUID();
      const sessionToken = randomToken(24);
      const guestPeer: StoredPeer = {
        peerId: guestPeerId,
        deviceName: sanitizeDeviceName(body.deviceName || 'Guest Device'),
        deviceType: validateDeviceType(body.deviceType),
        role: 'guest',
        approved: approvedBySecret,
        joinedAt: now,
        lastSeenAt: now,
        tokenHash: await sha256Hex(sessionToken),
      };

      room.peers[guestPeerId] = guestPeer;
      room.status = approvedBySecret ? 'paired' : 'awaiting-approval';
      await this.saveRoom(room);

      const host = room.peers[room.hostPeerId];
      return json({
        roomId: room.roomId,
        pairingCode: room.pairingCode,
        sessionToken,
        peerId: guestPeerId,
        expiresAt: room.expiresAt,
        status: guestPeer.approved ? 'paired' : 'awaiting-approval',
        ...(host ? { host: { deviceName: host.deviceName, deviceType: host.deviceType } } : {}),
      });
    }

    // Authenticate bearer token & inspect room state
    if (request.method === 'POST' && url.pathname === '/internal/auth') {
      const body = (await request.json()) as { token?: string };
      const auth = await this.authenticate(body.token || '');
      if (!auth) {
        return json({ ok: false }, 401);
      }
      return json({
        ok: true,
        roomId: auth.room.roomId,
        pairingCode: auth.room.pairingCode,
        peerId: auth.peer.peerId,
        role: auth.peer.role,
        approved: auth.peer.approved,
        status: auth.room.status,
        expiresAt: auth.room.expiresAt,
        peers: this.publicPeers(auth.room),
      });
    }

    // Close / leave room
    if (request.method === 'DELETE' && url.pathname === '/internal/room') {
      const authHeader = request.headers.get('Authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const auth = await this.authenticate(token);
      if (!auth) return new Response(null, { status: 204 });

      if (auth.peer.role === 'host') {
        await this.expireRoom();
      } else {
        delete auth.room.peers[auth.peer.peerId];
        const sock = this.sockets.get(auth.peer.peerId);
        if (sock) {
          try {
            sock.close(1000, 'Left room');
          } catch {
            // ignore
          }
          this.sockets.delete(auth.peer.peerId);
        }
        const hasGuest = Object.values(auth.room.peers).some((p) => p.role === 'guest' && p.approved);
        auth.room.status = hasGuest ? 'paired' : 'waiting';
        await this.saveRoom(auth.room);
        this.broadcastApproved(auth.room, {
          type: 'peer:left',
          peerId: auth.peer.peerId,
          peers: this.publicPeers(auth.room),
        });
      }
      return new Response(null, { status: 204 });
    }

    // WebSocket signalling upgrade
    if (request.headers.get('Upgrade') === 'websocket' && url.pathname === '/ws/signal') {
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1] as unknown as CfWebSocket;
      server.accept();

      let boundPeerId: string | null = null;

      server.addEventListener('message', (event) => {
        void (async () => {
          const raw = typeof event.data === 'string' ? event.data : '';
          if (!raw) return;
          let msg: SignalClientMessage;
          try {
            msg = JSON.parse(raw) as SignalClientMessage;
          } catch {
            server.send(JSON.stringify({ type: 'error', code: 'PAIRING_FAILED', message: 'Invalid signalling frame.' }));
            return;
          }

          if (msg.type === 'ping') {
            server.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
            return;
          }

          if (msg.type === 'room:join') {
            const auth = await this.authenticate(msg.token);
            if (!auth || auth.room.roomId !== msg.roomId) {
              server.send(JSON.stringify({ type: 'error', code: 'SESSION_EXPIRED', message: 'Pairing session expired or unauthorized.' }));
              server.close(4000, 'Unauthorized');
              return;
            }

            if (msg.deviceName) auth.peer.deviceName = sanitizeDeviceName(msg.deviceName);
            if (msg.deviceType) auth.peer.deviceType = validateDeviceType(msg.deviceType);
            await this.saveRoom(auth.room);

            const prevSocket = this.sockets.get(auth.peer.peerId);
            if (prevSocket && prevSocket !== server && prevSocket.readyState === WebSocket.OPEN) {
              try {
                prevSocket.close(4001, 'Replaced by newer connection');
              } catch {
                // ignore
              }
            }

            boundPeerId = auth.peer.peerId;
            this.sockets.set(boundPeerId, server);

            server.send(
              JSON.stringify({
                type: 'room:joined',
                roomId: auth.room.roomId,
                pairingCode: auth.room.pairingCode,
                peerId: auth.peer.peerId,
                role: auth.peer.role,
                status: auth.peer.approved ? auth.room.status : 'awaiting-approval',
                expiresAt: auth.room.expiresAt,
                peers: auth.peer.approved ? this.publicPeers(auth.room) : [],
              })
            );

            if (auth.peer.role === 'guest' && !auth.peer.approved) {
              this.sendToPeer(auth.room.hostPeerId, {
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
              this.broadcastApproved(
                auth.room,
                {
                  type: 'peer:joined',
                  peer: {
                    peerId: auth.peer.peerId,
                    deviceName: auth.peer.deviceName,
                    deviceType: auth.peer.deviceType,
                    role: auth.peer.role,
                    joinedAt: auth.peer.joinedAt,
                  },
                  peers: this.publicPeers(auth.room),
                },
                auth.peer.peerId
              );
            }
            return;
          }

          if (!boundPeerId) {
            server.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Join a room first.' }));
            return;
          }

          const room = await this.loadRoom();
          if (!room) {
            server.send(JSON.stringify({ type: 'room:expired' }));
            return;
          }

          const sender = room.peers[boundPeerId];
          if (!sender) {
            server.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Peer not in room.' }));
            return;
          }

          if (msg.type === 'pairing:approve') {
            if (room.hostPeerId === sender.peerId && room.peers[msg.guestPeerId]?.role === 'guest') {
              room.peers[msg.guestPeerId].approved = true;
              room.status = 'paired';
              room.expiresAt = Math.max(room.expiresAt, Date.now() + 30 * 60 * 1000);
              await this.saveRoom(room);
              this.broadcastApproved(room, { type: 'pairing:approved', peers: this.publicPeers(room) });
            }
            return;
          }

          if (msg.type === 'pairing:reject') {
            if (room.hostPeerId === sender.peerId && room.peers[msg.guestPeerId]?.role === 'guest') {
              delete room.peers[msg.guestPeerId];
              const hasGuest = Object.values(room.peers).some((p) => p.role === 'guest' && p.approved);
              room.status = hasGuest ? 'paired' : 'waiting';
              await this.saveRoom(room);
              const guestSock = this.sockets.get(msg.guestPeerId);
              if (guestSock && guestSock.readyState === WebSocket.OPEN) {
                guestSock.send(JSON.stringify({ type: 'pairing:rejected', reason: msg.reason ?? 'Declined by host device.' }));
                guestSock.close(4003, 'Pairing rejected');
              }
              this.sockets.delete(msg.guestPeerId);
            }
            return;
          }

          if (msg.type === 'room:leave') {
            if (sender.role === 'host') {
              await this.expireRoom();
            } else {
              delete room.peers[sender.peerId];
              const hasGuest = Object.values(room.peers).some((p) => p.role === 'guest' && p.approved);
              room.status = hasGuest ? 'paired' : 'waiting';
              await this.saveRoom(room);
              this.sockets.delete(sender.peerId);
              this.broadcastApproved(room, {
                type: 'peer:left',
                peerId: sender.peerId,
                peers: this.publicPeers(room),
              });
            }
            return;
          }

          if (!sender.approved) {
            server.send(JSON.stringify({ type: 'error', code: 'UNAUTHORIZED', message: 'Waiting for receiver approval.' }));
            return;
          }

          if (msg.type === 'webrtc:offer' || msg.type === 'webrtc:answer' || msg.type === 'webrtc:ice' || msg.type === 'control:relay') {
            const target = room.peers[msg.targetPeerId];
            if (!target || !target.approved) return;

            if (msg.type === 'webrtc:offer') {
              this.sendToPeer(target.peerId, { type: 'webrtc:offer', fromPeerId: sender.peerId, sdp: msg.sdp });
            } else if (msg.type === 'webrtc:answer') {
              this.sendToPeer(target.peerId, { type: 'webrtc:answer', fromPeerId: sender.peerId, sdp: msg.sdp });
            } else if (msg.type === 'webrtc:ice') {
              this.sendToPeer(target.peerId, { type: 'webrtc:ice', fromPeerId: sender.peerId, candidate: msg.candidate });
            } else if (msg.type === 'control:relay') {
              this.sendToPeer(target.peerId, { type: 'control:relay', fromPeerId: sender.peerId, payload: msg.payload });
            }
          }
        })();
      });

      server.addEventListener('close', () => {
        if (boundPeerId && this.sockets.get(boundPeerId) === server) {
          this.sockets.delete(boundPeerId);
        }
      });

      return new Response(null, { status: 101, webSocket: client } as CfResponseInit);
    }

    return json({ ok: true, durableObject: 'RoomDurableObject' });
  }

  async alarm(): Promise<void> {
    await this.expireRoom();
  }
}
