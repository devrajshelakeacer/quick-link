import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createQuickSyncServer, type QuickSyncServerHandle } from '../../server/app.ts';

async function startServer() {
  const handle = createQuickSyncServer({ skipFrontend: true, rateLimitMaxPair: 50, rateLimitMaxApi: 100 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', () => resolve()));
  const addr = handle.server.address();
  if (!addr || typeof addr === 'string') throw new Error('Expected TCP port');
  return { handle, baseUrl: `http://127.0.0.1:${addr.port}`, wsUrl: `ws://127.0.0.1:${addr.port}/ws/signal` };
}

function openWs(url: string) {
  return new Promise<{ ws: WebSocket; next: (pred?: (m: any) => boolean) => Promise<any> }>((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue: any[] = [];
    const waiters: Array<{ pred?: (m: any) => boolean; fn: (m: any) => void }> = [];
    ws.on('message', (buf) => {
      const msg = JSON.parse(buf.toString('utf8'));
      const i = waiters.findIndex((w) => !w.pred || w.pred(msg));
      if (i !== -1) waiters.splice(i, 1)[0].fn(msg);
      else queue.push(msg);
    });
    const next = (pred?: (m: any) => boolean) =>
      new Promise<any>((res, rej) => {
        const q = queue.findIndex((m) => !pred || pred(m));
        if (q !== -1) return res(queue.splice(q, 1)[0]);
        const t = setTimeout(() => rej(new Error('WS timeout')), 4000);
        waiters.push({ pred, fn: (m) => { clearTimeout(t); res(m); } });
      });
    ws.once('open', () => resolve({ ws, next }));
    ws.once('error', reject);
  });
}

describe('Quick Sync v2 API, WebSocket & Relay Integration', () => {
  const handles: QuickSyncServerHandle[] = [];
  afterEach(async () => {
    delete process.env.ANALYTICS_ADMIN_KEY;
    while (handles.length) await handles.pop()!.close();
  });

  it('enforces full pairing, approval, relay upload/download/delete, and orphan cleanup', async () => {
    const { handle, baseUrl, wsUrl } = await startServer();
    handles.push(handle);

    const health = await (await fetch(`${baseUrl}/api/health`)).json();
    expect(health.service).toBe('quick-link');

    // Cross-origin denied & analytics locked by default
    expect((await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://evil.example' } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/analytics/summary`)).status).toBe(403);
    process.env.ANALYTICS_ADMIN_KEY = 'secret-admin-key-12345';
    expect((await fetch(`${baseUrl}/api/analytics/summary`, { headers: { Authorization: 'Bearer wrong' } })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/analytics/summary`, { headers: { Authorization: 'Bearer secret-admin-key-12345' } })).status).toBe(200);

    const host = await (await fetch(`${baseUrl}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deviceName: 'Host', deviceType: 'desktop' }) })).json();
    const hWs = await openWs(`${wsUrl}?roomId=${encodeURIComponent(host.roomId)}`);
    hWs.ws.send(JSON.stringify({ type: 'room:join', roomId: host.roomId, token: host.sessionToken, deviceName: 'Host', deviceType: 'desktop' }));
    await hWs.next((m) => m.type === 'room:joined');

    const guest = await (await fetch(`${baseUrl}/api/rooms/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pairingCode: host.pairingCode, deviceName: 'Phone', deviceType: 'mobile' }) })).json();
    const gWs = await openWs(`${wsUrl}?roomId=${encodeURIComponent(guest.roomId)}`);
    gWs.ws.send(JSON.stringify({ type: 'room:join', roomId: guest.roomId, token: guest.sessionToken, deviceName: 'Phone', deviceType: 'mobile' }));
    await gWs.next((m) => m.type === 'room:joined');
    await hWs.next((m) => m.type === 'pairing:request');

    // Unapproved guest blocked
    gWs.ws.send(JSON.stringify({ type: 'control:relay', targetPeerId: host.peerId, payload: { type: 'text:message', transferId: 't1', content: 'hi', byteSize: 2, sha256: 'x', senderName: 'G', sentAt: 1 } }));
    expect((await gWs.next((m) => m.type === 'error')).code).toBe('UNAUTHORIZED');

    // Approve & relay test
    hWs.ws.send(JSON.stringify({ type: 'pairing:approve', guestPeerId: guest.peerId }));
    await hWs.next((m) => m.type === 'pairing:approved');
    await gWs.next((m) => m.type === 'pairing:approved');

    const cipher = new Uint8Array([10, 20, 30, 40]);
    const upAuth = await (await fetch(`${baseUrl}/api/relay/upload-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.sessionToken}` }, body: JSON.stringify({ roomId: host.roomId, sizeBytes: cipher.byteLength }) })).json();
    expect((await fetch(`${baseUrl}${upAuth.uploadUrl}`, { method: 'PUT', headers: { 'X-Relay-Token': upAuth.uploadToken, 'Content-Type': 'application/octet-stream' }, body: cipher })).status).toBe(201);

    const dlAuth = await (await fetch(`${baseUrl}/api/relay/download-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.sessionToken}` }, body: JSON.stringify({ roomId: host.roomId, objectId: upAuth.objectId }) })).json();
    // Query-string token must be rejected to prevent log leakage
    expect((await fetch(`${baseUrl}${dlAuth.downloadUrl}?token=${encodeURIComponent(dlAuth.downloadToken)}`)).status).toBe(401);

    // Header auth downloads successfully and auto-deletes after one-time delivery
    const dlRes = await fetch(`${baseUrl}${dlAuth.downloadUrl}`, { headers: { 'X-Relay-Token': dlAuth.downloadToken } });
    expect(dlRes.status).toBe(200);
    expect(Array.from(new Uint8Array(await dlRes.arrayBuffer()))).toEqual([10, 20, 30, 40]);
    await new Promise((r) => setTimeout(r, 50));
    expect(handle.relayStorage.activeObjectCount).toBe(0);

    // Security header check
    expect(dlRes.headers.get('x-frame-options')).toBe('DENY');

    // Upload a fresh undownloaded object and verify host WS room:leave cleans it up
    const upAuth2 = await (await fetch(`${baseUrl}/api/relay/upload-token`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${host.sessionToken}` }, body: JSON.stringify({ roomId: host.roomId, sizeBytes: cipher.byteLength }) })).json();
    expect((await fetch(`${baseUrl}${upAuth2.uploadUrl}`, { method: 'PUT', headers: { 'X-Relay-Token': upAuth2.uploadToken, 'Content-Type': 'application/octet-stream' }, body: cipher })).status).toBe(201);
    expect(handle.relayStorage.activeObjectCount).toBe(1);
    hWs.ws.send(JSON.stringify({ type: 'room:leave' }));
    await new Promise((r) => setTimeout(r, 100));
    expect(handle.relayStorage.activeObjectCount).toBe(0);
    expect(handle.roomManager.activeRoomCount).toBe(0);
    hWs.ws.close();
    gWs.ws.close();
  });

  it('supports same-network nearby discovery lobby, invite/accept handshake, and item:ack relay', async () => {
    const { handle, baseUrl, wsUrl } = await startServer();
    handles.push(handle);

    const a = await openWs(wsUrl);
    const b = await openWs(wsUrl);

    a.ws.send(JSON.stringify({ type: 'nearby:announce', deviceName: 'Alpha', deviceType: 'desktop' }));
    const aSelf = await a.next((m) => m.type === 'nearby:self');
    expect(aSelf.peers).toEqual([]);

    b.ws.send(JSON.stringify({ type: 'nearby:announce', deviceName: 'Beta', deviceType: 'mobile' }));
    const bSelf = await b.next((m) => m.type === 'nearby:self');
    expect(bSelf.peers.some((p: any) => p.nearbyId === aSelf.nearbyId && p.deviceName === 'Alpha')).toBe(true);

    const aUpdated = await a.next((m) => m.type === 'nearby:peers' && m.peers.length === 1);
    expect(aUpdated.peers[0].nearbyId).toBe(bSelf.nearbyId);

    // Alpha invites Beta
    a.ws.send(JSON.stringify({ type: 'nearby:invite', targetNearbyId: bSelf.nearbyId }));
    const req = await b.next((m) => m.type === 'nearby:request');
    expect(req.from.nearbyId).toBe(aSelf.nearbyId);

    // Beta creates a room and accepts Alpha's invite
    const room = await (
      await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceName: 'Beta', deviceType: 'mobile' }),
      })
    ).json();

    b.ws.send(
      JSON.stringify({
        type: 'nearby:respond',
        fromNearbyId: aSelf.nearbyId,
        accept: true,
        roomId: room.roomId,
        pairingSecret: room.pairingSecret,
      })
    );
    const accepted = await a.next((m) => m.type === 'nearby:accepted');
    expect(accepted.roomId).toBe(room.roomId);
    expect(accepted.pairingSecret).toBe(room.pairingSecret);

    // Verify item:ack control relay between paired peers
    const hostWs = await openWs(`${wsUrl}?roomId=${encodeURIComponent(room.roomId)}`);
    hostWs.ws.send(JSON.stringify({ type: 'room:join', roomId: room.roomId, token: room.sessionToken, deviceName: 'Beta', deviceType: 'mobile' }));
    await hostWs.next((m) => m.type === 'room:joined');

    const guestJoin = await (
      await fetch(`${baseUrl}/api/rooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: room.roomId, pairingSecret: room.pairingSecret, deviceName: 'Alpha', deviceType: 'desktop' }),
      })
    ).json();
    const guestWs = await openWs(`${wsUrl}?roomId=${encodeURIComponent(room.roomId)}`);
    guestWs.ws.send(JSON.stringify({ type: 'room:join', roomId: room.roomId, token: guestJoin.sessionToken, deviceName: 'Alpha', deviceType: 'desktop' }));
    await guestWs.next((m) => m.type === 'room:joined');
    if (guestJoin.status === 'awaiting-approval') {
      await hostWs.next((m) => m.type === 'pairing:request');
      hostWs.ws.send(JSON.stringify({ type: 'pairing:approve', guestPeerId: guestJoin.peerId }));
      await hostWs.next((m) => m.type === 'pairing:approved');
      await guestWs.next((m) => m.type === 'pairing:approved');
    } else {
      await hostWs.next((m) => m.type === 'peer:joined');
    }

    guestWs.ws.send(
      JSON.stringify({
        type: 'control:relay',
        targetPeerId: room.peerId,
        payload: { type: 'item:ack', transferId: 'tx-ack-1', receivedAt: Date.now() },
      })
    );
    const ackMsg = await hostWs.next((m) => m.type === 'control:relay');
    expect(ackMsg.payload.type).toBe('item:ack');
    expect(ackMsg.payload.transferId).toBe('tx-ack-1');

    a.ws.close();
    b.ws.close();
    hostWs.ws.close();
    guestWs.ws.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(handle.nearbyLobby.activePeerCount).toBe(0);
  });
});
