# Quick Link *(formerly Quick Sync)*

**"Your devices. One connection. Everything in sync."**

Quick Link is a browser-first, cross-device file, text, and link transfer application built with React 19, TypeScript, Vite, Tailwind CSS, WebRTC, Web Crypto (ECDH P-256 + AES-256-GCM + SHA-256), IndexedDB, and a real-time WebSocket signalling + encrypted relay backend.

It deploys **`quick-sync-v2/`** to Render (`quicklink-p2p.onrender.com`) via `render.yaml`, while keeping the legacy root v1 target and Cloudflare Workers (`workers/`) in the repo pending unification:
1. **Production Runtime (`quick-sync-v2/server.ts`)** — Express + `ws` WebSocket signalling + quota-bounded temporary encrypted relay with one-time auto-delete.
2. **Legacy Cloudflare Workers Target (`workers/`)** — Durable Objects (`RoomDurableObject`) + R2 (`quick-sync-relay`).

## Key Features
- **No Account Required**: Temporary cryptographically random rooms with 6-character codes, QR deep-links, and optional in-app `BarcodeDetector` QR scanner.
- **Receiver Approval**: Code-only joins require explicit approval from the host; incoming files require explicit Accept/Reject before transfer (or cloud relay upload).
- **WebRTC Direct P2P Engine**: 64 KB chunked transfers over `RTCDataChannel` with bounded backpressure (`1 MB` high-water mark), live `getStats()` RTT monitoring, live progress/speed on both Send & Receive, and SHA-256 integrity verification.
- **Zero-Knowledge Encrypted Relay Fallback**: Files upload **only after acceptance**, encrypted client-side with AES-256-GCM; fallback control messages and relay keys are wrapped via an ephemeral **ECDH P-256** shared key (`e2ee:envelope`) and blobs auto-delete after one-time delivery or TTL expiry.
- **Core Web Vitals & Motion**: Pure CSS GPU-composited animations (`transform`/`opacity` only, `prefers-reduced-motion`-safe), non-blocking font loading, immutable hashed asset caching, and `react-vendor` chunk splitting.
- **Text & Link Sharing**: Character-counted text sharing and strict `http://`/`https://` URL validation with safe manual open confirmation.
- **Privacy-First Storage**: Transfer history stores metadata only in IndexedDB—never file contents or text payloads.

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
