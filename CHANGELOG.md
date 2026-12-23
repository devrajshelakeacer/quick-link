# Changelog — Quick Link (formerly Quick Sync)

## [2.1.0] — 2026-12-23 (Audit Hardening, E2EE Signalling, UX & CWV Motion)
### Added
- Ephemeral **ECDH P-256 + AES-256-GCM** handshake (`e2ee:pubkey` / `e2ee:envelope`) encrypting all `control:relay` fallback messages (including relay decryption keys, text, and links) end-to-end (`quick-sync-v2/src/services/crypto.ts`, `quick-sync-v2/src/contexts/QuickSyncContext.tsx`).
- **Upload-after-accept** cloud relay flow: `transfer:offer` is sent before encrypting/uploading; encrypted relay metadata is delivered in `transfer:complete` only after recipient approval.
- Global relay disk quota (`MAX_TOTAL_RELAY_BYTES`, default 512 MB), per-room active object cap (`MAX_RELAY_OBJECTS_PER_ROOM`, default 3), one-time download auto-delete (`RELAY_MAX_DOWNLOADS`, default 1), and `MAX_ACTIVE_ROOMS` cap (default 500).
- `ErrorBoundary` wrapping `App`, optional `BarcodeDetector` in-app QR scanner on `/pair`, `E2EE signalling` diagnostics on `/device`, mobile header `Settings` link, `Help & Security` / `Connection Diagnostics` links in Settings, confirmation dialogs for Wipe Data / Clear History, History `When` column + filter `aria-label`, and `pwa-maskable-512x512.png` in `manifest.webmanifest`.
- Live progress bar, percentage, and speed indicator on both `SendPage` and `ReceivePage`, plus `stagedFiles` context so unpaired drops on `HomePage` are preserved.
- GPU-composited pure CSS animation system (`transform`/`opacity` only, `prefers-reduced-motion`-safe, zero JS animation libraries) and Core Web Vitals optimizations (non-blocking Google Fonts preload, immutable `/assets/*` caching, `react-vendor` chunk splitting, `scaleX` progress bars, `fetchPriority="high"` logo).

### Security & Fixes
- Switched `getClientIp()` to Express `req.ip` to prevent `X-Forwarded-For` rate-limit spoofing.
- Removed `?token=` query-string auth on `GET /api/relay/objects/:objectId/download` and added rate limiting.
- Externalized inline dark-mode init to `public/theme-init.js` to enforce strict `script-src 'self'`, added `X-Frame-Options: DENY` and `frame-ancestors 'none'`, tightened `connect-src` to `'self' ws: wss:`, destroyed unknown WebSocket upgrades, and validated `room:join` credential types.
- Fixed `vite.config.ts` `transformIndexHtml.order: 'pre'` to eliminate `%VITE_SITE_URL%` build warnings, fixed `quick-sync-v2/render.yaml` redundant `rootDir`, stopped auto-creating host rooms on `/pair` load, and fixed `retryFilesRef` cleanup on reject/cancel.
- Updated `SendPage` tabs with full ARIA `tablist`/`tabpanel` + Arrow-key navigation, `SettingsPage` device-name sync, and `DevicePage` document metadata.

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
