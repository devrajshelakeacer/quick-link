# API Documentation — Quick Sync

## HTTP Endpoints
- `GET /api/health` — Returns service health, uptime, active room count, relay object count, and TURN status.
- `GET /api/rtc-config` — Returns STUN servers, optional env-configured TURN credentials, relay byte cap, and TTL settings.
- `POST /api/rooms` — Creates a new pairing room. Returns `{ roomId, pairingCode, pairingSecret, sessionToken, peerId, expiresAt }`.
- `POST /api/rooms/join` — Joins by `{ pairingCode }` (requires host approval) or `{ roomId, pairingSecret, nonce }` (QR credential verified server-side).
- `GET /api/rooms/:roomId` — Validates active Bearer session token (used on browser refresh).
- `DELETE /api/rooms/:roomId` — Closes room (host) or disconnects peer (guest).
- `POST /api/relay/upload-token` — Issues short-lived HMAC upload authorization for encrypted relay fallback.
- `PUT /api/relay/objects/:objectId` — Streams encrypted ciphertext (`X-Relay-Token` required, bounded size).
- `POST /api/relay/download-token` — Issues short-lived HMAC download token for paired peer.
- `GET /api/relay/objects/:objectId/download` — Streams encrypted ciphertext with `Cache-Control: no-store, private`.
- `DELETE /api/relay/objects/:objectId?roomId=...` — Immediately deletes relay object after receiver verification.
- `POST /api/analytics/event` — Records anonymous aggregate event name and optional transport/size metrics (no PII/content).
- `GET /api/analytics/summary` — Protected summary requiring `Authorization: Bearer <ANALYTICS_ADMIN_KEY>`.

## WebSocket Endpoint
- `WS /ws/signal` — Room-scoped JSON signalling supporting `room:join`, `pairing:approve`, `pairing:reject`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice`, `control:relay`, `room:leave`, and `ping`/`pong`.
