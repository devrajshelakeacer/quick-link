# Architecture — Quick Sync

## High-Level System Diagram

```
[ Browser A (React PWA) ] <==== WebRTC DTLS DataChannel (64 KB QSYN v1) ====> [ Browser B (React PWA) ]
           |                                                                             |
           +---- HTTPS REST + WSS /ws/signal ----> [ Express / CF Worker ] <------------+
                                                         |
                                       +-----------------+-----------------+
                                       |                                   |
                              [ RoomManager / DO ]              [ RelayStorage / R2 ]
                         (pairing, approval, expiry)      (AES-256-GCM ciphertext blobs)
```

## Module Layout (`quick-sync-v2/` is the active Render production app)
- `quick-sync-v2/packages/shared/` — Strict TypeScript protocol definitions (`QSYN` v1 + `e2ee:pubkey`/`e2ee:envelope`), centralized error categories, binary framing constants, and validation/sanitization utilities.
- `quick-sync-v2/server/` & `server.ts` — Production runtime (Express REST API, `ws` WebSocket signalling, quota-bounded temp-dir encrypted relay with one-time auto-delete, `immutable` `/assets/*` caching, strict CSP, and aggregate analytics).
- `workers/` — Legacy Cloudflare deployment target (`wrangler.toml`, API Worker, `RoomDurableObject`, and `r2Relay.ts`) pending unification with v2 protocol.
- `quick-sync-v2/src/services/` — Web Crypto ECDH P-256 + AES-256-GCM & SHA-256, `QSYN` v1 binary chunk framer, IndexedDB metadata store, reconnecting WebSocket client, WebRTC peer connection manager, and typed API client.
- `quick-sync-v2/src/contexts/QuickSyncContext.tsx` — Reactive state machine coordinating pairing, ECDH handshake, signalling, WebRTC negotiation, upload-after-accept cloud fallback, `stagedFiles`, transfers, history, and settings.
- `quick-sync-v2/src/pages/` — All 8 screens (`HomePage`, `PairPage`, `DevicePage`, `SendPage`, `ReceivePage`, `HistoryPage`, `SettingsPage`, `HelpPage`) with route-level code splitting, `ErrorBoundary`, and GPU-composited pure CSS animations (`transform`/`opacity`, `prefers-reduced-motion`-safe).
- `quick-sync-v2/tests/` — Vitest unit and HTTP/WS integration/security suites.
