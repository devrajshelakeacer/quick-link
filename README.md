# Quick Sync

**"Your devices. One connection. Everything in sync."**

Quick Sync is a browser-first, cross-device file, text, and link transfer application built with React, TypeScript, Vite, Tailwind CSS, WebRTC, Web Crypto (AES-256-GCM + SHA-256), IndexedDB, and a real-time WebSocket signalling + encrypted relay backend.

It ships with two compatible backend targets:
1. **Local / Container Runtime (`server.ts`)** — Express + `ws` WebSocket signalling + bounded temporary encrypted relay (runs on port 3000 right out of the box).
2. **Cloudflare Workers Runtime (`workers/`)** — Durable Objects (`RoomDurableObject`) for signalling + R2 (`quick-sync-relay`) for temporary encrypted blobs.

## Key Features
- **No Account Required**: Temporary cryptographically random rooms with 6-character codes and QR deep-links.
- **Receiver Approval**: Code-only joins require explicit approval from the host; incoming files require explicit Accept/Reject before transfer.
- **WebRTC Direct P2P Engine**: 64 KB chunked transfers over `RTCDataChannel` with bounded backpressure (`1 MB` high-water mark), live `getStats()` RTT monitoring, and SHA-256 integrity verification.
- **Encrypted Cloud Relay Fallback**: When symmetric NAT or firewalls block direct P2P, files are encrypted client-side with a fresh AES-256-GCM key before upload; the server stores only ciphertext and deletes objects upon verified delivery or TTL expiry.
- **Text & Link Sharing**: Character-counted text sharing and strict `http://`/`https://` URL validation with safe manual open confirmation.
- **Privacy-First Storage**: Transfer history stores metadata only in IndexedDB—never file contents or text payloads.
- **Installable PWA**: Web App Manifest, antialiased PNG + maskable icons, offline app shell caching, and in-app install UI.

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

The app runs at `http://localhost:3000`.

## Scripts
- `npm run dev` — Start Express + WebSocket + Vite dev server on port 3000.
- `npm run build` — Build Vite frontend (`dist/`) and bundle `server.ts` (`dist/server.js`).
- `npm start` — Run production bundle (`node dist/server.js`).
- `npm run lint` — TypeScript typecheck (`tsc --noEmit`).
- `npm test` — Execute Vitest unit and security tests.

## Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [SECURITY.md](./SECURITY.md)
- [TRANSFER_PROTOCOL.md](./TRANSFER_PROTOCOL.md)
- [API_DOCUMENTATION.md](./API_DOCUMENTATION.md)
- [ANALYTICS.md](./ANALYTICS.md)
- [DEPLOYMENT.md](./DEPLOYMENT.md)
- [TEST_PLAN.md](./TEST_PLAN.md)
- [PRIVACY.md](./PRIVACY.md)
- [TROUBLESHOOTING.md](./TROUBLESHOOTING.md)
