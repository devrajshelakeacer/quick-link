import { describe, expect, it } from 'vitest';
import { RoomManager } from '../../server/rooms.ts';
import { signRelayToken, verifyRelayToken } from '../../server/security.ts';

describe('RoomManager pairing & security', () => {
  it('creates a room with random pairing code and secret', () => {
    const manager = new RoomManager();
    const host = manager.createRoom('Laptop', 'desktop');
    expect(host.roomId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(host.pairingCode).toHaveLength(6);
    expect(host.pairingSecret.length).toBeGreaterThanOrEqual(16);
    expect(manager.activeRoomCount).toBe(1);
  });

  it('approves QR join when pairing secret matches and rejects wrong secrets', () => {
    const manager = new RoomManager();
    const host = manager.createRoom('Host', 'desktop');

    const bad = manager.joinRoom({
      roomId: host.roomId,
      pairingSecret: 'wrong-secret-value',
      deviceName: 'Attacker',
      deviceType: 'mobile',
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe('UNAUTHORIZED');

    const good = manager.joinRoom({
      roomId: host.roomId,
      pairingSecret: host.pairingSecret,
      deviceName: 'Phone',
      deviceType: 'mobile',
      nonce: 'unique-nonce-1',
    });
    expect(good.ok).toBe(true);
    if (good.ok) expect(good.data.status).toBe('paired');

    // Replay attack protection with reused nonce
    const replay = manager.joinRoom({
      roomId: host.roomId,
      pairingSecret: host.pairingSecret,
      deviceName: 'Phone',
      deviceType: 'mobile',
      nonce: 'unique-nonce-1',
    });
    expect(replay.ok).toBe(false);
    if (!replay.ok) expect(replay.code).toBe('UNAUTHORIZED');

    // Failed secret check must not burn a valid nonce
    const failedWithFreshNonce = manager.joinRoom({
      roomId: host.roomId,
      pairingSecret: 'wrong-secret',
      deviceName: 'Attacker',
      deviceType: 'mobile',
      nonce: 'unburned-nonce',
    });
    expect(failedWithFreshNonce.ok).toBe(false);
    const validAfterFailed = manager.joinRoom({
      roomId: host.roomId,
      pairingSecret: host.pairingSecret,
      deviceName: 'Second Phone',
      deviceType: 'mobile',
      nonce: 'unburned-nonce',
    });
    expect(validAfterFailed.ok).toBe(true);
  });

  it('requires explicit receiver approval for code-only joins', () => {
    const manager = new RoomManager();
    const host = manager.createRoom('Host', 'desktop');

    const guest = manager.joinRoom({
      pairingCode: host.pairingCode,
      deviceName: 'Guest Tablet',
      deviceType: 'tablet',
    });
    expect(guest.ok).toBe(true);
    if (!guest.ok) return;
    expect(guest.data.status).toBe('awaiting-approval');

    const room = manager.getRoomInfo(host.roomId)!;
    // Unapproved guest cannot spoof approval
    expect(manager.approveGuest(room, guest.data.peerId, guest.data.peerId)).toBe(false);
    // Host can approve
    expect(manager.approveGuest(room, host.peerId, guest.data.peerId)).toBe(true);
  });

  it('rejects invalid room authentication tokens', () => {
    const manager = new RoomManager();
    const host = manager.createRoom('Host', 'desktop');
    expect(manager.authenticatePeer(host.roomId, 'forged-token')).toBeNull();
    expect(manager.authenticatePeer(host.roomId, host.sessionToken)?.peer.peerId).toBe(host.peerId);
  });

  it('sweeps expired rooms cleanly', () => {
    const expired: string[] = [];
    const manager = new RoomManager({ onExpire: (id) => expired.push(id) });
    const host = manager.createRoom('Host', 'desktop');
    const room = manager.getRoomInfo(host.roomId)!;
    room.expiresAt = Date.now() - 1000;
    const removed = manager.sweepExpired();
    expect(removed).toBe(1);
    expect(expired).toContain(host.roomId);
    expect(manager.activeRoomCount).toBe(0);
  });
});

describe('Relay HMAC token signing & tampering defense', () => {
  it('accepts valid token and rejects tampered or expired tokens', () => {
    const token = signRelayToken({
      objectId: '11111111-1111-4111-8111-111111111111',
      roomId: 'room-1',
      action: 'upload',
      exp: Date.now() + 60_000,
      maxBytes: 1024,
    });
    expect(verifyRelayToken(token)?.action).toBe('upload');

    const [body, sig] = token.split('.');
    const tampered = `${body}.${sig.slice(0, -1)}${sig.endsWith('a') ? 'b' : 'a'}`;
    expect(verifyRelayToken(tampered)).toBeNull();

    const expired = signRelayToken({
      objectId: '11111111-1111-4111-8111-111111111111',
      roomId: 'room-1',
      action: 'download',
      exp: Date.now() - 1000,
    });
    expect(verifyRelayToken(expired)).toBeNull();
  });
});
