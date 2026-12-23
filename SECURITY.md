# Security & Threat Model — Quick Sync

## Security Controls Implemented
- **Cryptographic Room Identity**: Rooms use UUIDv4 `roomId`, 6-character non-ambiguous Crockford-like `pairingCode` (CSPRNG), and 18-byte `pairingSecret` hashed with SHA-256 server-side and compared via constant-time `crypto.timingSafeEqual`.
- **Short-Lived Session Tokens**: 24-byte random Bearer tokens hashed before storage; sessions expire automatically after `SESSION_TTL_SECONDS` (default 10 minutes).
- **Replay Protection**: Join requests accept single-use nonces stored per room to prevent replayed QR joins.
- **Receiver Approval**: Code-only pairing requires explicit host approval. Incoming files require explicit recipient acceptance.
- **Transport & Application Encryption**:
  - Direct transfers ride on WebRTC DTLS-encrypted `RTCDataChannel`.
  - Cloud relay fallback uploads **only after recipient accepts**, encrypts payloads client-side using **Web Crypto AES-256-GCM** with a random 96-bit IV, and wraps fallback control messages (including relay decryption keys, text, and links) via an ephemeral **ECDH P-256** shared key (`e2ee:pubkey` / `e2ee:envelope`) so the signalling server sees only opaque ciphertext.
- **Relay Authorization, Quotas & Isolation**: Randomized UUID object keys, HMAC-SHA256 short-lived upload/download tokens (**header-only**: `X-Relay-Token` or `Authorization: Bearer`, query-string `?token=` rejected), strict `path.resolve` + `path.sep` confinement, `Cache-Control: no-store, private`, per-file size cap (`MAX_RELAY_FILE_BYTES`), global disk quota (`MAX_TOTAL_RELAY_BYTES`, default 512 MB), per-room cap (`MAX_RELAY_OBJECTS_PER_ROOM`, default 3), and **one-time auto-delete** (`RELAY_MAX_DOWNLOADS`, default 1) upon completed download or TTL expiry.
- **Input & Output Hardening**: Filename path-traversal stripping, MIME sanitization, safe URL scheme allowlist (`http:`/`https:` only), plain-text React rendering (no `dangerouslySetInnerHTML`), and manual confirmation before opening received links.
- **HTTP Security & Abuse Controls**: Sliding-window per-IP rate limiting using Express `req.ip` (respecting `trust proxy = 1`, preventing `X-Forwarded-For` spoofing), `MAX_ACTIVE_ROOMS` cap (default 500), origin checks on API/WebSocket upgrades, immediate destruction of unknown WS upgrade paths, `room:join` type validation, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and strict production CSP (`script-src 'self'`, `frame-ancestors 'none'`, `connect-src 'self' ws: wss:`).
- **No Public Admin Endpoints**: `GET /api/analytics/summary` returns `403` unless `ANALYTICS_ADMIN_KEY` is set and matched via Bearer header in constant time.

## Threat Model & Residual Risks
| Threat | Mitigation | Residual Risk |
|---|---|---|
| Room code brute force | Per-IP rate limiting (`req.ip`) + 6-char alphabet (~1B combinations) + 10 min TTL + host approval | Distributed brute force across many IPs requires upstream WAF/Cloudflare Turnstile. |
| Relay storage or signalling inspection | Client-side AES-256-GCM blobs + ephemeral ECDH P-256 envelope on `control:relay` + one-time auto-delete | Active MITM key substitution by a malicious signalling server remains theoretically possible until out-of-band SAS fingerprint verification is added. |
| Malicious file payload | Filename sanitization, `download` attribute, never executed inline | Users must still exercise judgment before opening executables downloaded to their OS. |
| Phishing links | Strict `http:`/`https:` check + manual confirmation modal | Valid HTTPS phishing domains cannot be detected purely client-side. |
| Ephemeral in-memory room state | Clean restart behavior + quotas | Single-instance `server.ts` stores rooms in memory and relay blobs in `os.tmpdir()`; multi-region deployments should migrate to Cloudflare Durable Objects + R2 (`workers/`). |
