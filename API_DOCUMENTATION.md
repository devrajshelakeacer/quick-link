# API Documentation — Quick Sync

## HTTP Endpoints
- `GET /api/health` — Returns service health, uptime, active room count, relay object count, and TURN status.
- `GET /api/rtc-config` — Returns STUN servers, optional env-configured TURN credentials, relay byte cap, and TTL settings.
- `POST /api/rooms` — Creates a new pairing room. Returns `{ roomId, pairingCode, pairingSecret, sessionToken, peerId, expiresAt }` (`503` if `MAX_ACTIVE_ROOMS` reached).
- `POST /api/rooms/join` — Joins by `{ pairingCode }` (requires host approval) or `{ roomId, pairingSecret, nonce }` (QR credential verified server-side; max 2 guest devices per room).
- `GET /api/rooms/:roomId` — Validates active Bearer session token (used on browser refresh).
- `DELETE /api/rooms/:roomId` — Closes room (host) or disconnects peer (guest).
- `POST /api/relay/upload-token` — Issues short-lived HMAC upload authorization for encrypted relay fallback (`429` if `MAX_RELAY_OBJECTS_PER_ROOM` exceeded, `507` if `MAX_TOTAL_RELAY_BYTES` exceeded).
- `PUT /api/relay/objects/:objectId` — Streams encrypted ciphertext (`X-Relay-Token` or `Authorization: Bearer` required, bounded size).
- `POST /api/relay/download-token` — Issues short-lived HMAC download token for paired peer.
- `GET /api/relay/objects/:objectId/download` — Rate-limited download streaming encrypted ciphertext with `Cache-Control: no-store, private`. **Header auth only** (`X-Relay-Token` or `Authorization: Bearer`; `?token=` query string returns `401`). Auto-deletes after `RELAY_MAX_DOWNLOADS` (default `1`) completed download.
- `DELETE /api/relay/objects/:objectId?roomId=...` — Immediately deletes relay object after receiver verification.
- `POST /api/analytics/event` — Records anonymous aggregate event name and optional transport/size metrics (no PII/content).
- `GET /api/analytics/summary` — Protected summary requiring `Authorization: Bearer <ANALYTICS_ADMIN_KEY>`.

## WebSocket Endpoint
- `WS /ws/signal` — Room-scoped JSON signalling supporting `room:join` (validates string `roomId`/`token`), `pairing:approve`, `pairing:reject`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice`, `control:relay` (carries E2EE `e2ee:envelope` payloads after pairing), `room:leave`, and `ping`/`pong`. Unknown upgrade paths are immediately destroyed.
