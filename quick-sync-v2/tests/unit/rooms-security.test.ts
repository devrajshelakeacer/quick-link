import { describe, expect, it } from 'vitest';
import { RoomManager } from '../../server/rooms.ts';
import { SlidingWindowRateLimiter, signRelayToken, verifyRelayToken } from '../../server/security.ts';

describe('RoomManager & security controls (SRS SR-1..SR-8)', () => {
  it('supports QR pairing secret, nonce replay defense, and host approval', () => {
    const manager = new RoomManager();
    const host = manager.createRoom('Laptop', 'desktop');

    expect(manager.joinRoom({ roomId: host.roomId, pairingSecret: 'wrong', deviceName: 'X', deviceType: 'mobile', nonce: 'n-free' }).ok).toBe(false);
    // Failed secret check must not burn nonce
    const ok = manager.joinRoom({ roomId: host.roomId, pairingSecret: host.pairingSecret, deviceName: 'Phone', deviceType: 'mobile', nonce: 'n-free' });
    expect(ok.ok).toBe(true);
    // Replay must fail
    const replay = manager.joinRoom({ roomId: host.roomId, pairingSecret: host.pairingSecret, deviceName: 'Phone', deviceType: 'mobile', nonce: 'n-free' });
    expect(replay.ok).toBe(false);
  });

  it('requires host approval for code-only joins and sweeps expired rooms', () => {
    const expired: string[] = [];
    const manager = new RoomManager({ onExpire: (id) => expired.push(id) });
    const host = manager.createRoom('Host', 'desktop');
    const guest = manager.joinRoom({ pairingCode: host.pairingCode, deviceName: 'Tablet', deviceType: 'tablet' });
    expect(guest.ok && guest.data.status === 'awaiting-approval').toBe(true);
    const room = manager.getRoomInfo(host.roomId)!;
    if (guest.ok) {
      expect(manager.approveGuest(room, guest.data.peerId, guest.data.peerId)).toBe(false);
      expect(manager.approveGuest(room, host.peerId, guest.data.peerId)).toBe(true);
    }
    room.expiresAt = Date.now() - 1;
    expect(manager.sweepExpired()).toBe(1);
    expect(expired).toContain(host.roomId);
  });

  it('verifies HMAC relay tokens and bounds rate-limiter buckets', () => {
    const token = signRelayToken({ objectId: '11111111-1111-4111-8111-111111111111', roomId: 'r1', action: 'upload', exp: Date.now() + 60_000 });
    expect(verifyRelayToken(token)?.action).toBe('upload');
    expect(verifyRelayToken(`${token}x`)).toBeNull();

    const limiter = new SlidingWindowRateLimiter(2, 60_000, 2);
    expect(limiter.allow('ip1')).toBe(true);
    expect(limiter.allow('ip2')).toBe(true);
    expect(limiter.allow('ip3')).toBe(true); // evicts oldest bucket cleanly
  });
});
