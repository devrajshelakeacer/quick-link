import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { NearbyLobby } from '../../server/nearby.ts';

function makeMockSocket() {
  const sent: any[] = [];
  const socket = {
    readyState: 1,
    send(raw: string) {
      sent.push(JSON.parse(raw));
    },
  } as unknown as WebSocket;
  return { socket, sent };
}

describe('NearbyLobby', () => {
  it('hashes raw IPs deterministically per instance without exposing raw IP', () => {
    const lobbyA = new NearbyLobby();
    const lobbyB = new NearbyLobby();
    const h1 = lobbyA.hashNetwork('203.0.113.10');
    const h2 = lobbyA.hashNetwork('203.0.113.10');
    const hDiffIp = lobbyA.hashNetwork('203.0.113.11');
    const hDiffSalt = lobbyB.hashNetwork('203.0.113.10');

    expect(h1).toBe(h2);
    expect(h1).not.toBe(hDiffIp);
    expect(h1).not.toBe(hDiffSalt);
    expect(h1).not.toContain('203.0.113.10');
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });

  it('announces peers on the same network, isolates different networks, and cleans up on leave', () => {
    const lobby = new NearbyLobby();
    const a = makeMockSocket();
    const b = makeMockSocket();
    const c = makeMockSocket();

    const ra = lobby.announce(a.socket, '198.51.100.1', 'Laptop', 'desktop');
    const rb = lobby.announce(b.socket, '198.51.100.1', 'Phone', 'mobile');
    const rc = lobby.announce(c.socket, '198.51.100.2', 'Stranger', 'tablet');

    expect(ra.ok && rb.ok && rc.ok).toBe(true);
    if (!ra.ok || !rb.ok || !rc.ok) return;

    expect(lobby.activePeerCount).toBe(3);

    // Same-network invite succeeds
    expect(lobby.invite(ra.entry.nearbyId, rb.entry.nearbyId)).toBe(true);
    expect(b.sent.some((m) => m.type === 'nearby:request' && m.from.nearbyId === ra.entry.nearbyId)).toBe(true);

    // Cross-network invite & respond rejected
    expect(lobby.invite(ra.entry.nearbyId, rc.entry.nearbyId)).toBe(false);
    expect(lobby.respond(rc.entry.nearbyId, ra.entry.nearbyId, true, 'r1', 's1')).toBe(false);

    // Accept same-network invite delivers roomId + pairingSecret
    expect(lobby.respond(rb.entry.nearbyId, ra.entry.nearbyId, true, 'room-123', 'sec-456')).toBe(true);
    expect(
      a.sent.some(
        (m) => m.type === 'nearby:accepted' && m.roomId === 'room-123' && m.pairingSecret === 'sec-456'
      )
    ).toBe(true);

    // Leaving broadcasts updated empty list to remaining peer on same network
    lobby.leave(rb.entry.nearbyId);
    expect(lobby.activePeerCount).toBe(2);
    expect(a.sent.at(-1)).toEqual({ type: 'nearby:peers', peers: [] });
  });

  it('updates an existing peer in place and enforces the 20-peer cap per network', () => {
    const lobby = new NearbyLobby();
    const first = makeMockSocket();
    const r0 = lobby.announce(first.socket, '192.0.2.5', 'Old Name', 'desktop');
    expect(r0.ok).toBe(true);
    if (!r0.ok) return;

    const rUpdate = lobby.announce(first.socket, '192.0.2.5', 'New Name', 'tablet', r0.entry.nearbyId);
    expect(rUpdate.ok).toBe(true);
    if (rUpdate.ok) {
      expect(rUpdate.entry.nearbyId).toBe(r0.entry.nearbyId);
      expect(rUpdate.entry.deviceName).toBe('New Name');
      expect(rUpdate.entry.deviceType).toBe('tablet');
    }

    for (let i = 1; i < 20; i++) {
      const s = makeMockSocket();
      const res = lobby.announce(s.socket, '192.0.2.5', `Peer ${i}`, 'desktop');
      expect(res.ok).toBe(true);
    }

    const overflow = makeMockSocket();
    const rOverflow = lobby.announce(overflow.socket, '192.0.2.5', 'Peer 20', 'desktop');
    expect(rOverflow.ok).toBe(false);
  });
});
