# Roadmap — Quick Link (formerly Quick Sync)

## Shipped (`v2.1.0` — `quick-sync-v2/`)
- Browser-first QR & 6-character device pairing with explicit host approval and non-auto-hosting `/pair`
- Optional in-browser `BarcodeDetector` camera QR scanner
- WebRTC `RTCDataChannel` chunked binary P2P transfers with flow control and live progress/speed on both Send & Receive
- Ephemeral **ECDH P-256 + AES-256-GCM** encrypted `control:relay` fallback with **upload-after-accept** and **one-time auto-delete**
- Global/per-room relay quotas, `MAX_ACTIVE_ROOMS`, `req.ip` rate limiting, strict CSP (`script-src 'self'`), and `X-Frame-Options: DENY`
- GPU-composited pure CSS motion system (`prefers-reduced-motion`-safe) and Core Web Vitals optimizations

## Remaining Next / Later Enhancements
- **Managed TURN Credentials**: Configure Cloudflare Calls TURN / Metered TURN env vars on Render for strict symmetric NATs.
- **Unify Cloudflare Workers + R2 (`workers/`)**: Migrate ephemeral in-memory rooms and `os.tmpdir()` relay blobs to Durable Objects + R2.
- **Streaming File-System Saves + Pause/Resume**: OPFS / `showSaveFilePicker` streaming and offset-based chunk resumption over `QSYN` frames.
- **Async One-Time Share Links**: Upload encrypted blob with key in URL `#hash` so recipients can download when sender is offline.
- **Cross-Browser CI Matrix**: Automated Playwright runs on Firefox and WebKit alongside Chromium.
- **Context Decomposition & v1 Root Cleanup**: Split `QuickSyncContext.tsx` and retire legacy root `src/`/`server/` once confirmed.
