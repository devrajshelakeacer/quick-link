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

## Module Layout
- `packages/shared/` — Strict TypeScript protocol definitions, centralized error categories, binary framing constants, and validation/sanitization utilities shared between client, Express server, and Cloudflare Workers.
- `server/` & `server.ts` — Local/container full-stack runtime (Express REST API, `ws` WebSocket signalling, bounded temp-dir encrypted relay, aggregate analytics, Vite dev middleware).
- `workers/` — Cloudflare deployment target (`wrangler.toml`, API Worker, `RoomDurableObject`, and `r2Relay.ts`).
- `src/services/` — Web Crypto AES-256-GCM & SHA-256, `QSYN` v1 binary chunk framer, IndexedDB metadata store, reconnecting WebSocket client, WebRTC peer connection manager, and typed API client.
- `src/contexts/QuickSyncContext.tsx` — Unified reactive state machine coordinating pairing, signalling, WebRTC negotiation, cloud fallback, transfers, history, and settings.
- `src/pages/` — All 8 screens (`HomePage`, `PairPage`, `DevicePage`, `SendPage`, `ReceivePage`, `HistoryPage`, `SettingsPage`, `HelpPage`) with route-level code splitting.
- `tests/unit/` — Vitest unit and security suites.
