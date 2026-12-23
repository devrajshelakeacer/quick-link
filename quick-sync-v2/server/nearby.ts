import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  sanitizeDeviceName,
  validateDeviceType,
  type DeviceType,
  type NearbyPeerInfo,
  type SignalServerMessage,
} from '../packages/shared/index.ts';

interface LobbyEntry {
  nearbyId: string;
  networkKey: string;
  deviceName: string;
  deviceType: DeviceType;
  joinedAt: number;
  socket: WebSocket;
}

const MAX_PEERS_PER_NETWORK = 20;

/**
 * Privacy-first same-network discovery lobby.
 * Groups sockets by a salted SHA-256 hash of client IP — raw IPs are never
 * persisted, logged, or exposed to other peers.
 */
export class NearbyLobby {
  private readonly salt = crypto.randomBytes(32);
  private readonly byId = new Map<string, LobbyEntry>();
  private readonly byNetwork = new Map<string, Set<string>>();

  hashNetwork(rawIp: string): string {
    return crypto.createHmac('sha256', this.salt).update(rawIp.trim() || 'unknown', 'utf8').digest('hex');
  }

  get activePeerCount(): number {
    return this.byId.size;
  }

  private toPublic(entry: LobbyEntry): NearbyPeerInfo {
    return {
      nearbyId: entry.nearbyId,
      deviceName: entry.deviceName,
      deviceType: entry.deviceType,
      joinedAt: entry.joinedAt,
    };
  }

  private send(socket: WebSocket, msg: SignalServerMessage): void {
    if (socket.readyState !== 1) return;
    try {
      socket.send(JSON.stringify(msg));
    } catch {
      // ignore closed socket race
    }
  }

  peersFor(networkKey: string, excludeNearbyId?: string): NearbyPeerInfo[] {
    const ids = this.byNetwork.get(networkKey);
    if (!ids) return [];
    const list: NearbyPeerInfo[] = [];
    for (const id of ids) {
      if (id === excludeNearbyId) continue;
      const entry = this.byId.get(id);
      if (entry) list.push(this.toPublic(entry));
    }
    return list;
  }

  private broadcastLobby(networkKey: string): void {
    const ids = this.byNetwork.get(networkKey);
    if (!ids) return;
    for (const id of ids) {
      const entry = this.byId.get(id);
      if (!entry) continue;
      this.send(entry.socket, {
        type: 'nearby:peers',
        peers: this.peersFor(networkKey, id),
      });
    }
  }

  announce(
    socket: WebSocket,
    rawIp: string,
    deviceNameRaw: string,
    deviceTypeRaw: unknown,
    existingId?: string
  ): { ok: true; entry: LobbyEntry; peers: NearbyPeerInfo[] } | { ok: false; message: string } {
    const networkKey = this.hashNetwork(rawIp);
    if (existingId && this.byId.has(existingId)) {
      const existing = this.byId.get(existingId)!;
      if (existing.socket === socket && existing.networkKey === networkKey) {
        existing.deviceName = sanitizeDeviceName(deviceNameRaw);
        existing.deviceType = validateDeviceType(deviceTypeRaw);
        this.broadcastLobby(networkKey);
        return { ok: true, entry: existing, peers: this.peersFor(networkKey, existing.nearbyId) };
      }
      this.leave(existingId);
    }

    let group = this.byNetwork.get(networkKey);
    if (!group) {
      group = new Set();
      this.byNetwork.set(networkKey, group);
    }
    if (group.size >= MAX_PEERS_PER_NETWORK) {
      return { ok: false, message: 'Too many nearby devices on this network lobby.' };
    }

    const nearbyId = crypto.randomUUID();
    const entry: LobbyEntry = {
      nearbyId,
      networkKey,
      deviceName: sanitizeDeviceName(deviceNameRaw),
      deviceType: validateDeviceType(deviceTypeRaw),
      joinedAt: Date.now(),
      socket,
    };
    this.byId.set(nearbyId, entry);
    group.add(nearbyId);
    this.send(socket, {
      type: 'nearby:self',
      nearbyId,
      peers: this.peersFor(networkKey, nearbyId),
    });
    this.broadcastLobby(networkKey);
    return { ok: true, entry, peers: this.peersFor(networkKey, nearbyId) };
  }

  invite(fromNearbyId: string, targetNearbyId: string): boolean {
    const from = this.byId.get(fromNearbyId);
    const target = this.byId.get(targetNearbyId);
    if (!from || !target) return false;
    if (from.nearbyId === target.nearbyId) return false;
    if (from.networkKey !== target.networkKey) return false;
    this.send(target.socket, {
      type: 'nearby:request',
      from: this.toPublic(from),
    });
    return true;
  }

  respond(
    responderNearbyId: string,
    fromNearbyId: string,
    accept: boolean,
    roomId?: string,
    pairingSecret?: string
  ): boolean {
    const responder = this.byId.get(responderNearbyId);
    const requester = this.byId.get(fromNearbyId);
    if (!responder || !requester) return false;
    if (responder.networkKey !== requester.networkKey) return false;
    if (accept && roomId && pairingSecret) {
      this.send(requester.socket, {
        type: 'nearby:accepted',
        by: this.toPublic(responder),
        roomId,
        pairingSecret,
      });
    } else {
      this.send(requester.socket, {
        type: 'nearby:declined',
        by: this.toPublic(responder),
      });
    }
    return true;
  }

  leave(nearbyId: string): void {
    const entry = this.byId.get(nearbyId);
    if (!entry) return;
    this.byId.delete(nearbyId);
    const group = this.byNetwork.get(entry.networkKey);
    if (group) {
      group.delete(nearbyId);
      if (group.size === 0) this.byNetwork.delete(entry.networkKey);
      else this.broadcastLobby(entry.networkKey);
    }
  }
}
