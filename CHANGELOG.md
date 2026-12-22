# Changelog — Quick Sync

## [1.0.0-rc.1] — 2026-12-22
### Added
- Shared protocol (`packages/shared/`) defining `QSYN` v1 binary chunk framing, WebSocket signalling messages, 13 error codes, and strict validation/sanitization helpers.
- Node.js + Express + `ws` backend (`server/app.ts`, `server/rooms.ts`, `server/relay.ts`, `server/security.ts`, `server/analytics.ts`) with CSPRNG room secrets, constant-time token verification, replay nonce checks, HMAC-signed temporary relay tokens, origin allowlist, rate limiting, and hardened security headers.
- Complete Cloudflare Workers target (`workers/api/src/index.ts`, `workers/signalling/src/RoomDurableObject.ts`, `workers/storage/src/r2Relay.ts`) with `RoomDurableObject` directory + WebSocket signalling + TTL alarms and R2 encrypted relay endpoints.
- Swiss Architectural Utility UI (`Bricolage Grotesque`, `IBM Plex Sans`, `IBM Plex Mono`) across all 8 routes (`/`, `/pair`, `/device`, `/send`, `/receive`, `/history`, `/settings`, `/help`), light/dark themes, interactive `SignalStage`, 6-slot OTP `CodeInput`, and mobile bottom navigation.
- Client-side Web Crypto AES-256-GCM encryption + SHA-256 verification (`src/services/crypto.ts`), WebRTC `RTCDataChannel` chunking with bounded backpressure (`src/services/webrtcPeer.ts`), retry controls on failed transfers, and metadata-only IndexedDB persistence (`src/services/db.ts`).
- Full test coverage: 24 Vitest unit & integration/security tests plus Playwright headless Chromium two-browser E2E suite.
- Complete project documentation set (17 Markdown documents).

### Fixed
- Fixed React 19 live `FileList` clearing race in `SendPage.tsx` (`addFiles`) discovered during two-browser E2E testing.
- Fixed production static asset path resolution in `server/app.ts` when bundled into `dist/server.js`.
