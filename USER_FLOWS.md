# User Flows — Quick Sync

## 1. Host & QR / 6-Character Pairing Flow
1. Device A opens `/pair` (or clicks **Pair device**).
2. Frontend calls `POST /api/rooms` -> receives `{ roomId, pairingCode, pairingSecret, sessionToken, peerId, expiresAt }`.
3. Device A opens WebSocket `/ws/signal` (`room:join`) and renders:
   - Scannable QR code (`?room=...&secret=...`)
   - Copyable 6-character code (excluding ambiguous `0/O/1/I`)
   - Live TTL countdown bar
4. **Path A (QR Scan)**: Device B visits the QR URL -> auto-calls `POST /api/rooms/join` with `pairingSecret` + `nonce` -> immediately transitions to `paired`.
5. **Path B (Manual 6-Char Code)**: Device B enters code in `CodeInput` -> `POST /api/rooms/join` -> status `awaiting-approval`. Device A sees an `alertdialog` doorbell (`Approve` / `Decline`). Clicking **Approve** broadcasts `pairing:approved` to both peers.

## 2. WebRTC P2P Negotiation & Automatic Relay Fallback
1. Once `paired`, Host initiates `RTCPeerConnection` (`RTCIceServer[]` from `GET /api/rtc-config`) and opens the ordered binary `RTCDataChannel` (`quicksync-v1`).
2. SDP offer/answer and ICE candidates flow over authenticated `/ws/signal`.
3. If `RTCDataChannel` opens within 12 seconds, `activeMethod` switches to `webrtc-p2p`. Otherwise `WebRtcPeerManager` emits `fallback-ready` and Quick Sync routes transfers via `cloud-relay`.

## 3. File Transfer Flow (Accept / Reject / Cancel / Retry)
1. Sender selects files via dropzone, file picker, or `Ctrl/Cmd+V`, computes SHA-256 (`SubtleCrypto`), and chooses transport (`Auto`, `Direct WebRTC P2P`, or `Encrypted Cloud Relay`).
2. If `cloud-relay`, Sender encrypts the file in-browser with ephemeral AES-256-GCM `(key, iv)` before requesting `POST /api/relay/upload-token` and streaming ciphertext via `PUT /api/relay/objects/:objectId`. Encryption key + IV travel strictly inside the peer-to-peer/signalling `transfer:offer` envelope—never stored server-side.
3. Receiver sees the card on `/receive` and clicks **Accept** or **Decline** (`transfer:reject`).
4. On **Accept**:
   - **P2P**: Sender streams 64 KB `QSYN` v1 binary chunks with `bufferedAmountLowThreshold` flow control, ending with `transfer:complete`.
   - **Cloud Relay**: Receiver fetches `downloadToken`, downloads ciphertext, decrypts locally, and triggers `DELETE /api/relay/objects/:objectId`.
5. Receiver verifies `actualSha256 === offer.sha256` and `byteLength === offer.fileSize`, enables the `Download` blob link, and sends `transfer:ack`.
6. Either peer may click **Cancel** (`transfer:cancel`); failed relay downloads or P2P sends offer a **Retry** control.

## 4. Text & Link Transfer Flow
1. Sender enters validated UTF-8 text or `http:`/`https:` URL and clicks send.
2. Receiver receives `text:message` (verified by SHA-256) or `link:message` (`validateShareUrl` rejects `javascript:` / `data:` schemes).
3. Opening any received link presents an explicit **"Open external link?"** verification modal showing the full destination URL first.
