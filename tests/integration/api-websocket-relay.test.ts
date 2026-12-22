import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createQuickSyncServer, type QuickSyncServerHandle } from '../../server/app.ts';

async function startTestServer(opts?: { rateLimitMaxPair?: number }) {
  const handle = createQuickSyncServer({
    skipFrontend: true,
    rateLimitMaxPair: opts?.rateLimitMaxPair ?? 100,
    rateLimitMaxApi: 200,
  });
  await new Promise<void>((resolve) => {
    handle.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = handle.server.address();
  if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws/signal`;
  return { handle, baseUrl, wsUrl };
}

function connectWs(url: string): Promise<{ ws: WebSocket; queue: any[]; nextMessage: (pred?: (m: any) => boolean) => Promise<any> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue: any[] = [];
    const waiters: Array<{ pred?: (m: any) => boolean; resolve: (m: any) => void }> = [];

    ws.on('message', (buf) => {
      const msg = JSON.parse(buf.toString('utf8'));
      const idx = waiters.findIndex((w) => !w.pred || w.pred(msg));
      if (idx !== -1) {
        const [waiter] = waiters.splice(idx, 1);
        waiter.resolve(msg);
      } else {
        queue.push(msg);
      }
    });

    const nextMessage = (pred?: (m: any) => boolean) =>
      new Promise<any>((res, rej) => {
        const qIdx = queue.findIndex((m) => !pred || pred(m));
        if (qIdx !== -1) {
          const [match] = queue.splice(qIdx, 1);
          res(match);
          return;
        }
        const timer = setTimeout(() => rej(new Error('Timed out waiting for WebSocket message')), 4000);
        waiters.push({
          pred,
          resolve: (m) => {
            clearTimeout(timer);
            res(m);
          },
        });
      });

    ws.once('open', () => resolve({ ws, queue, nextMessage }));
    ws.once('error', reject);
  });
}

describe('Quick Sync HTTP + WebSocket + Cloud Relay Integration & Security', () => {
  const handles: QuickSyncServerHandle[] = [];
  const origAnalyticsKey = process.env.ANALYTICS_ADMIN_KEY;

  afterEach(async () => {
    if (origAnalyticsKey === undefined) {
      delete process.env.ANALYTICS_ADMIN_KEY;
    } else {
      process.env.ANALYTICS_ADMIN_KEY = origAnalyticsKey;
    }
    while (handles.length > 0) {
      const h = handles.pop()!;
      await h.close();
    }
  });

  it('serves health, rtc-config, and hardened security headers', async () => {
    const { handle, baseUrl } = await startTestServer();
    handles.push(handle);

    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(healthRes.headers.get('x-powered-by')).toBeNull();
    const health = await healthRes.json();
    expect(health.status).toBe('ok');
    expect(health.service).toBe('quick-sync');

    const rtcRes = await fetch(`${baseUrl}/api/rtc-config`);
    expect(rtcRes.status).toBe(200);
    const rtc = await rtcRes.json();
    expect(Array.isArray(rtc.iceServers)).toBe(true);
    expect(rtc.iceServers.length).toBeGreaterThanOrEqual(2);
    expect(rtc.maxRelayFileBytes).toBeGreaterThan(0);
  });

  it('enforces origin validation, analytics access control, and rate limiting', async () => {
    const { handle, baseUrl } = await startTestServer({ rateLimitMaxPair: 3 });
    handles.push(handle);

    // Cross-origin rejection
    const evilOriginRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(evilOriginRes.status).toBe(403);

    // Analytics disabled when ANALYTICS_ADMIN_KEY is unset
    delete process.env.ANALYTICS_ADMIN_KEY;
    const disabledRes = await fetch(`${baseUrl}/api/analytics/summary`);
    expect(disabledRes.status).toBe(403);

    // Analytics enabled with Bearer key & rejects bad key
    process.env.ANALYTICS_ADMIN_KEY = 'super-secret-analytics-key';
    const wrongKeyRes = await fetch(`${baseUrl}/api/analytics/summary`, {
      headers: { Authorization: 'Bearer wrong-key' },
    });
    expect(wrongKeyRes.status).toBe(401);

    await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'app_opened' }),
    });
    const okRes = await fetch(`${baseUrl}/api/analytics/summary`, {
      headers: { Authorization: 'Bearer super-secret-analytics-key' },
    });
    expect(okRes.status).toBe(200);
    const summary = await okRes.json();
    expect(summary.events.app_opened).toBe(1);

    // Pair endpoint rate limiting after 3 calls
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName: `Device ${i}`, deviceType: 'desktop' }),
      });
      expect(r.status).toBe(201);
    }
    const limited = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName: 'Device 4', deviceType: 'desktop' }),
    });
    expect(limited.status).toBe(429);
  });

  it('runs full two-peer WebSocket pairing approval, signalling, and rejection protections', async () => {
    const { handle, baseUrl, wsUrl } = await startTestServer();
    handles.push(handle);

    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName: 'Desktop Host', deviceType: 'desktop' }),
    });
    expect(createRes.status).toBe(201);
    const host = await createRes.json();

    // Unauthenticated room GET fails
    const unauthRoom = await fetch(`${baseUrl}/api/rooms/${host.roomId}`);
    expect(unauthRoom.status).toBe(401);

    // Valid room GET succeeds
    const authRoom = await fetch(`${baseUrl}/api/rooms/${host.roomId}`, {
      headers: { Authorization: `Bearer ${host.sessionToken}` },
    });
    expect(authRoom.status).toBe(200);

    // Wrong pairing secret rejected
    const badJoin = await fetch(`${baseUrl}/api/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: host.roomId, pairingSecret: 'forged-secret', deviceName: 'Evil', deviceType: 'mobile' }),
    });
    expect(badJoin.status).toBe(401);

    // Host connects WS
    const hostSock = await connectWs(wsUrl);
    hostSock.ws.send(
      JSON.stringify({ type: 'room:join', roomId: host.roomId, token: host.sessionToken, deviceName: 'Desktop Host', deviceType: 'desktop' })
    );
    const hostJoined = await hostSock.nextMessage((m) => m.type === 'room:joined');
    expect(hostJoined.role).toBe('host');

    // Guest joins via pairing code (requires explicit host approval)
    const joinRes = await fetch(`${baseUrl}/api/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairingCode: host.pairingCode, deviceName: 'Phone Guest', deviceType: 'mobile', nonce: 'n1' }),
    });
    expect(joinRes.status).toBe(200);
    const guest = await joinRes.json();
    expect(guest.status).toBe('awaiting-approval');

    const guestSock = await connectWs(wsUrl);
    guestSock.ws.send(
      JSON.stringify({ type: 'room:join', roomId: guest.roomId, token: guest.sessionToken, deviceName: 'Phone Guest', deviceType: 'mobile' })
    );
    const guestJoined = await guestSock.nextMessage((m) => m.type === 'room:joined');
    expect(guestJoined.status).toBe('awaiting-approval');

    const pairReq = await hostSock.nextMessage((m) => m.type === 'pairing:request');
    expect(pairReq.guest.peerId).toBe(guest.peerId);

    // Unapproved guest cannot relay control messages
    guestSock.ws.send(
      JSON.stringify({
        type: 'control:relay',
        targetPeerId: host.peerId,
        payload: { type: 'text:message', transferId: 't1', content: 'hi', byteSize: 2, sha256: 'x', senderName: 'G', sentAt: 1 },
      })
    );
    const unapprovedErr = await guestSock.nextMessage((m) => m.type === 'error');
    expect(unapprovedErr.code).toBe('UNAUTHORIZED');

    // Host approves guest
    hostSock.ws.send(JSON.stringify({ type: 'pairing:approve', guestPeerId: guest.peerId }));
    const hostApproved = await hostSock.nextMessage((m) => m.type === 'pairing:approved');
    const guestApproved = await guestSock.nextMessage((m) => m.type === 'pairing:approved');
    expect(hostApproved.peers).toHaveLength(2);
    expect(guestApproved.peers).toHaveLength(2);

    // Approved peers can exchange WebRTC signalling frames
    hostSock.ws.send(
      JSON.stringify({ type: 'webrtc:offer', targetPeerId: guest.peerId, sdp: { type: 'offer', sdp: 'v=0...' } })
    );
    const relayedOffer = await guestSock.nextMessage((m) => m.type === 'webrtc:offer');
    expect(relayedOffer.fromPeerId).toBe(host.peerId);
    expect(relayedOffer.sdp.sdp).toBe('v=0...');

    hostSock.ws.close();
    guestSock.ws.close();
  });

  it('enforces encrypted cloud relay token auth, size limits, download, and delete cleanup', async () => {
    const { handle, baseUrl } = await startTestServer();
    handles.push(handle);

    const host = await (
      await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName: 'Host', deviceType: 'desktop' }),
      })
    ).json();

    const guest = await (
      await fetch(`${baseUrl}/api/rooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: host.roomId, pairingSecret: host.pairingSecret, deviceName: 'Guest', deviceType: 'mobile' }),
      })
    ).json();
    expect(guest.status).toBe('paired');

    // Oversized upload token request fails with 413
    const tooLarge = await fetch(`${baseUrl}/api/relay/upload-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.sessionToken}` },
      body: JSON.stringify({ roomId: host.roomId, sizeBytes: 500 * 1024 * 1024 }),
    });
    expect(tooLarge.status).toBe(413);

    // Request valid upload token
    const ciphertext = new Uint8Array([1, 2, 3, 4, 99, 100, 200, 255]);
    const uploadTokRes = await fetch(`${baseUrl}/api/relay/upload-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.sessionToken}` },
      body: JSON.stringify({ roomId: host.roomId, sizeBytes: ciphertext.byteLength }),
    });
    expect(uploadTokRes.status).toBe(201);
    const uploadAuth = await uploadTokRes.json();

    // Tampered upload token denied
    const badPut = await fetch(`${baseUrl}${uploadAuth.uploadUrl}`, {
      method: 'PUT',
      headers: { 'X-Relay-Token': `${uploadAuth.uploadToken}tamper`, 'Content-Type': 'application/octet-stream' },
      body: ciphertext,
    });
    expect(badPut.status).toBe(401);

    // Valid upload succeeds
    const okPut = await fetch(`${baseUrl}${uploadAuth.uploadUrl}`, {
      method: 'PUT',
      headers: { 'X-Relay-Token': uploadAuth.uploadToken, 'Content-Type': 'application/octet-stream' },
      body: ciphertext,
    });
    expect(okPut.status).toBe(201);

    // Paired guest requests download token & downloads exact bytes
    const dlTokRes = await fetch(`${baseUrl}/api/relay/download-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.sessionToken}` },
      body: JSON.stringify({ roomId: host.roomId, objectId: uploadAuth.objectId }),
    });
    expect(dlTokRes.status).toBe(200);
    const dlAuth = await dlTokRes.json();

    const dlRes = await fetch(`${baseUrl}${dlAuth.downloadUrl}`, {
      headers: { 'X-Relay-Token': dlAuth.downloadToken },
    });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('cache-control')).toContain('no-store');
    const downloaded = new Uint8Array(await dlRes.arrayBuffer());
    expect(Array.from(downloaded)).toEqual(Array.from(ciphertext));

    // Delete object immediately on verification
    const delRes = await fetch(`${baseUrl}/api/relay/objects/${uploadAuth.objectId}?roomId=${encodeURIComponent(host.roomId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${guest.sessionToken}` },
    });
    expect(delRes.status).toBe(204);

    // Subsequent download fails 404
    const afterDel = await fetch(`${baseUrl}${dlAuth.downloadUrl}`, {
      headers: { 'X-Relay-Token': dlAuth.downloadToken },
    });
    expect(afterDel.status).toBe(404);
  });

  it('cleans up orphaned relay objects when host leaves via WebSocket and accepts ?roomId query', async () => {
    const { handle, baseUrl, wsUrl } = await startTestServer();
    handles.push(handle);

    const host = await (
      await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName: 'Host', deviceType: 'desktop' }),
      })
    ).json();

    const hostSock = await connectWs(`${wsUrl}?roomId=${encodeURIComponent(host.roomId)}`);
    hostSock.ws.send(
      JSON.stringify({
        type: 'room:join',
        roomId: host.roomId,
        token: host.sessionToken,
        deviceName: 'Host',
        deviceType: 'desktop',
      })
    );
    await hostSock.nextMessage((m) => m.type === 'room:joined');

    const ciphertext = new Uint8Array([9, 8, 7, 6]);
    const uploadAuth = await (
      await fetch(`${baseUrl}/api/relay/upload-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.sessionToken}` },
        body: JSON.stringify({ roomId: host.roomId, sizeBytes: ciphertext.byteLength }),
      })
    ).json();
    const putRes = await fetch(`${baseUrl}${uploadAuth.uploadUrl}`, {
      method: 'PUT',
      headers: { 'X-Relay-Token': uploadAuth.uploadToken, 'Content-Type': 'application/octet-stream' },
      body: ciphertext,
    });
    expect(putRes.status).toBe(201);
    expect(handle.relayStorage.activeObjectCount).toBe(1);

    hostSock.ws.send(JSON.stringify({ type: 'room:leave' }));
    await new Promise((r) => setTimeout(r, 100));
    expect(handle.relayStorage.activeObjectCount).toBe(0);
    expect(handle.roomManager.activeRoomCount).toBe(0);
    hostSock.ws.close();
  });
});
