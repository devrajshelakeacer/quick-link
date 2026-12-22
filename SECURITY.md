# Security & Threat Model — Quick Sync

## Security Controls Implemented
- **Cryptographic Room Identity**: Rooms use UUIDv4 `roomId`, 6-character non-ambiguous Crockford-like `pairingCode` (CSPRNG), and 18-byte `pairingSecret` hashed with SHA-256 server-side and compared via constant-time `crypto.timingSafeEqual`.
- **Short-Lived Session Tokens**: 24-byte random Bearer tokens hashed before storage; sessions expire automatically after `SESSION_TTL_SECONDS` (default 10 minutes).
- **Replay Protection**: Join requests accept single-use nonces stored per room to prevent replayed QR joins.
- **Receiver Approval**: Code-only pairing requires explicit host approval. Incoming files require explicit recipient acceptance.
- **Transport & Application Encryption**:
  - Direct transfers ride on WebRTC DTLS-encrypted `RTCDataChannel`.
  - Cloud relay fallback encrypts payloads client-side using **Web Crypto AES-256-GCM** with a random 96-bit IV; the ephemeral key is sent only over the peer channel and never stored with the relay blob.
- **Relay Authorization & Isolation**: Randomized UUID object keys, HMAC-SHA256 short-lived upload/download tokens, strict `path.resolve` + `path.sep` confinement, `Cache-Control: no-store, private`, bounded file size limits, and automatic deletion on verified completion or TTL expiry.
- **Input & Output Hardening**: Filename path-traversal stripping, MIME sanitization, safe URL scheme allowlist (`http:`/`https:` only), plain-text React rendering (no `dangerouslySetInnerHTML`), and manual confirmation before opening received links.
- **HTTP Security & Abuse Controls**: Sliding-window per-IP rate limiting, origin checks on API/WebSocket upgrades, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP and HSTS in production.
- **No Public Admin Endpoints**: `GET /api/analytics/summary` returns `403` unless `ANALYTICS_ADMIN_KEY` is set and matched via Bearer header in constant time.

## Threat Model & Residual Risks
| Threat | Mitigation | Residual Risk |
|---|---|---|
| Room code brute force | Per-IP rate limiting + 6-char alphabet (~1B combinations) + 10 min TTL + host approval | Distributed brute force across many IPs requires upstream WAF/Cloudflare Turnstile. |
| Relay storage compromise | Client-side AES-256-GCM; server stores ciphertext only | If the signalling server itself is actively compromised and swaps peer keys, MITM is possible until out-of-band SAS verification is added. |
| Malicious file payload | Filename sanitization, `download` attribute, never executed inline | Users must still exercise judgment before opening executables downloaded to their OS. |
| Phishing links | Strict `http:`/`https:` check + manual confirmation modal | Valid HTTPS phishing domains cannot be detected purely client-side. |
| Ephemeral in-memory room state | Clean restart behavior | Single-instance `server.ts` stores rooms in memory; multi-region deployments should use the Cloudflare Durable Objects backend (`workers/`). |
