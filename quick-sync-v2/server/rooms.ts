import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  generateRandomPairingCode,
  normalizePairingCode,
  sanitizeDeviceName,
  validateDeviceType,
  type DeviceType,
  type PeerInfo,
  type RoomCreateResponse,
  type RoomJoinResponse,
  type SignalServerMessage,
} from '../packages/shared/index.ts';
import { constantTimeEqual, randomBytesUint8, randomToken, sha256Hex } from './security.ts';

export interface RoomPeer extends PeerInfo {
  tokenHash: string;
  approved: boolean;
  socket?: WebSocket;
  lastSeenAt: number;
}

export interface PairingRoom {
  roomId: string;
  pairingCode: string;
  pairingSecretHash: string;
  createdAt: number;
  expiresAt: number;
  status: 'waiting' | 'awaiting-approval' | 'paired';
  hostPeerId: string;
  peers: Map<string, RoomPeer>;
  usedNonces: Set<string>;
}

export function getSessionTtlMs(): number {
  const sec = Number(process.env.SESSION_TTL_SECONDS);
  return Number.isFinite(sec) && sec >= 60 && sec <= 3600 ? Math.floor(sec) * 1000 : 10 * 60 * 1000;
}

export function getMaxActiveRooms(): number {
  const n = Number(process.env.MAX_ACTIVE_ROOMS);
  return Number.isFinite(n) && n >= 10 && n <= 10_000 ? Math.floor(n) : 500;
}

export class RoomManager {
  private rooms = new Map<string, PairingRoom>();
  private codeToRoomId = new Map<string, string>();
  private readonly onExpire?: (roomId: string) => void;

  constructor(options?: { onExpire?: (roomId: string) => void }) {
    this.onExpire = options?.onExpire;
  }

  get activeRoomCount(): number {
    return this.rooms.size;
  }

  createRoom(deviceNameRaw: string, deviceTypeRaw: unknown): RoomCreateResponse {
    if (this.rooms.size >= getMaxActiveRooms()) {
      this.sweepExpired();
      if (this.rooms.size >= getMaxActiveRooms()) {
        throw new Error('SERVER_FULL');
      }
    }
    const now = Date.now();
    const expiresAt = now + getSessionTtlMs();
    const roomId = crypto.randomUUID();
    const hostPeerId = crypto.randomUUID();

    let pairingCode = generateRandomPairingCode(randomBytesUint8);
    for (let i = 0; i < 20 && this.codeToRoomId.has(pairingCode); i++) {
      pairingCode = generateRandomPairingCode(randomBytesUint8);
    }

    const pairingSecret = randomToken(18);
    const sessionToken = randomToken(24);
    const hostPeer: RoomPeer = {
      peerId: hostPeerId,
      deviceName: sanitizeDeviceName(deviceNameRaw),
      deviceType: validateDeviceType(deviceTypeRaw),
      role: 'host',
      approved: true,
      joinedAt: now,
      lastSeenAt: now,
      tokenHash: sha256Hex(sessionToken),
    };

    this.rooms.set(roomId, {
      roomId,
      pairingCode,
      pairingSecretHash: sha256Hex(pairingSecret),
      createdAt: now,
      expiresAt,
      status: 'waiting',
      hostPeerId,
      peers: new Map([[hostPeerId, hostPeer]]),
      usedNonces: new Set(),
    });
    this.codeToRoomId.set(pairingCode, roomId);

    return { roomId, pairingCode, pairingSecret, sessionToken, peerId: hostPeerId, expiresAt };
  }

  joinRoom(params: {
    pairingCode?: string;
    roomId?: string;
    pairingSecret?: string;
    deviceName: string;
    deviceType: unknown;
    nonce?: string;
  }):
    | { ok: true; data: RoomJoinResponse }
    | { ok: false; code: 'PAIRING_FAILED' | 'SESSION_EXPIRED' | 'UNAUTHORIZED'; message: string } {
    let room: PairingRoom | undefined;
    if (params.roomId) {
      room = this.rooms.get(params.roomId);
    } else if (params.pairingCode) {
      const id = this.codeToRoomId.get(normalizePairingCode(params.pairingCode));
      if (id) room = this.rooms.get(id);
    }

    if (!room) {
      return { ok: false, code: 'PAIRING_FAILED', message: 'No active pairing session matches that code.' };
    }
    if (Date.now() > room.expiresAt) {
      this.deleteRoom(room.roomId, true);
      return { ok: false, code: 'SESSION_EXPIRED', message: 'This pairing session has expired.' };
    }

    const cleanNonce =
      typeof params.nonce === 'string' && params.nonce.length > 0 && params.nonce.length <= 128 ? params.nonce : undefined;
    if (cleanNonce && room.usedNonces.has(cleanNonce)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'This pairing request has already been used.' };
    }

    let approvedBySecret = false;
    if (params.pairingSecret) {
      if (!constantTimeEqual(sha256Hex(params.pairingSecret), room.pairingSecretHash)) {
        return { ok: false, code: 'UNAUTHORIZED', message: 'Invalid pairing credential.' };
      }
      approvedBySecret = true;
    }

    const existingGuests = Array.from(room.peers.values()).filter((p) => p.role === 'guest');
    if (existingGuests.length >= 2) {
      return { ok: false, code: 'PAIRING_FAILED', message: 'This session has reached its maximum of 2 guest devices.' };
    }

    if (cleanNonce) {
      if (room.usedNonces.size >= 64) {
        const oldest = room.usedNonces.values().next().value;
        if (oldest !== undefined) room.usedNonces.delete(oldest);
      }
      room.usedNonces.add(cleanNonce);
    }

    const now = Date.now();
    const guestPeerId = crypto.randomUUID();
    const sessionToken = randomToken(24);
    const guestPeer: RoomPeer = {
      peerId: guestPeerId,
      deviceName: sanitizeDeviceName(params.deviceName),
      deviceType: validateDeviceType(params.deviceType),
      role: 'guest',
      approved: approvedBySecret,
      joinedAt: now,
      lastSeenAt: now,
      tokenHash: sha256Hex(sessionToken),
    };

    room.peers.set(guestPeerId, guestPeer);
    room.status = approvedBySecret ? 'paired' : 'awaiting-approval';
    const host = room.peers.get(room.hostPeerId);

    return {
      ok: true,
      data: {
        roomId: room.roomId,
        pairingCode: room.pairingCode,
        sessionToken,
        peerId: guestPeerId,
        expiresAt: room.expiresAt,
        status: approvedBySecret ? 'paired' : 'awaiting-approval',
        ...(host ? { host: { deviceName: host.deviceName, deviceType: host.deviceType } } : {}),
      },
    };
  }

  authenticatePeer(roomId: string, token: string): { room: PairingRoom; peer: RoomPeer } | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    if (Date.now() > room.expiresAt) {
      this.deleteRoom(roomId, true);
      return null;
    }
    const tokenHash = sha256Hex(token);
    for (const peer of room.peers.values()) {
      if (constantTimeEqual(peer.tokenHash, tokenHash)) {
        peer.lastSeenAt = Date.now();
        return { room, peer };
      }
    }
    return null;
  }

  getRoomInfo(roomId: string): PairingRoom | undefined {
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    if (Date.now() > room.expiresAt) {
      this.deleteRoom(roomId, true);
      return undefined;
    }
    return room;
  }

  attachSocket(roomId: string, peerId: string, socket: WebSocket, deviceName?: string, deviceType?: DeviceType): PairingRoom | null {
    const room = this.getRoomInfo(roomId);
    const peer = room?.peers.get(peerId);
    if (!room || !peer) return null;
    if (peer.socket && peer.socket !== socket && peer.socket.readyState === 1) {
      try {
        peer.socket.close(4001, 'Replaced by newer connection');
      } catch {
        // ignore
      }
    }
    peer.socket = socket;
    peer.lastSeenAt = Date.now();
    if (deviceName) peer.deviceName = sanitizeDeviceName(deviceName);
    if (deviceType) peer.deviceType = validateDeviceType(deviceType);
    return room;
  }

  detachSocket(roomId: string, peerId: string, socket: WebSocket): void {
    const peer = this.rooms.get(roomId)?.peers.get(peerId);
    if (!peer || peer.socket !== socket) return;
    peer.socket = undefined;
    peer.lastSeenAt = Date.now();
  }

  publicPeers(room: PairingRoom, includeUnapproved = false): PeerInfo[] {
    return Array.from(room.peers.values())
      .filter((p) => includeUnapproved || p.approved)
      .map(({ peerId, deviceName, deviceType, role, joinedAt }) => ({ peerId, deviceName, deviceType, role, joinedAt }));
  }

  sendToPeer(room: PairingRoom, peerId: string, message: SignalServerMessage): void {
    const target = room.peers.get(peerId);
    if (!target?.socket || target.socket.readyState !== 1) return;
    try {
      target.socket.send(JSON.stringify(message));
    } catch {
      // ignore
    }
  }

  broadcastApproved(room: PairingRoom, message: SignalServerMessage, excludePeerId?: string): void {
    for (const peer of room.peers.values()) {
      if (!peer.approved || peer.peerId === excludePeerId) continue;
      if (peer.socket && peer.socket.readyState === 1) {
        try {
          peer.socket.send(JSON.stringify(message));
        } catch {
          // ignore
        }
      }
    }
  }

  approveGuest(room: PairingRoom, hostPeerId: string, guestPeerId: string): boolean {
    if (room.hostPeerId !== hostPeerId) return false;
    const guest = room.peers.get(guestPeerId);
    if (!guest || guest.role !== 'guest') return false;
    guest.approved = true;
    room.status = 'paired';
    room.expiresAt = Math.max(room.expiresAt, Date.now() + 30 * 60 * 1000);
    return true;
  }

  rejectGuest(room: PairingRoom, hostPeerId: string, guestPeerId: string): RoomPeer | null {
    if (room.hostPeerId !== hostPeerId) return null;
    const guest = room.peers.get(guestPeerId);
    if (!guest || guest.role !== 'guest') return null;
    room.peers.delete(guestPeerId);
    room.status = Array.from(room.peers.values()).some((p) => p.role === 'guest' && p.approved) ? 'paired' : 'waiting';
    return guest;
  }

  removePeer(roomId: string, peerId: string): { room?: PairingRoom; removedRole?: 'host' | 'guest' } {
    const room = this.rooms.get(roomId);
    if (!room) return {};
    const peer = room.peers.get(peerId);
    if (!peer) return { room };
    const removedRole = peer.role;
    room.peers.delete(peerId);
    if (peer.socket && peer.socket.readyState === 1) {
      try {
        peer.socket.close(1000, 'Left room');
      } catch {
        // ignore
      }
    }
    if (removedRole === 'host') {
      for (const other of room.peers.values()) {
        if (other.socket && other.socket.readyState === 1) {
          this.sendToPeer(room, other.peerId, { type: 'room:expired' });
          try {
            other.socket.close(4000, 'Host closed session');
          } catch {
            // ignore
          }
        }
      }
      this.deleteRoom(roomId, false);
      return { removedRole };
    }
    room.status = Array.from(room.peers.values()).some((p) => p.role === 'guest' && p.approved) ? 'paired' : 'waiting';
    return { room, removedRole };
  }

  deleteRoom(roomId: string, notifyExpired: boolean): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    if (notifyExpired) {
      for (const peer of room.peers.values()) {
        if (peer.socket && peer.socket.readyState === 1) {
          try {
            peer.socket.send(JSON.stringify({ type: 'room:expired' }));
            peer.socket.close(4000, 'Session expired');
          } catch {
            // ignore
          }
        }
      }
      this.onExpire?.(roomId);
    }
    this.codeToRoomId.delete(room.pairingCode);
    this.rooms.delete(roomId);
  }

  sweepExpired(): number {
    const now = Date.now();
    let count = 0;
    for (const [roomId, room] of this.rooms.entries()) {
      if (now > room.expiresAt) {
        this.deleteRoom(roomId, true);
        count++;
      }
    }
    return count;
  }
}
