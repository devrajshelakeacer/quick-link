# Roadmap — Quick Link (formerly Quick Sync)

## Shipped (`v2.2.0` — `quick-sync-v2/`, Render-native Node/Express/`ws` + React)
- Zero-code same-network **Nearby Discovery** lobby (salted HMAC-SHA256 IP hash, explicit invite/accept handshake)
- **Live Scratchpad Room (`/scratchpad`)** with bidirectional text/link/image/file feed, Ctrl/Cmd+V paste, and real `item:ack` delivery confirmation
- **PWA `share_target`** handoff into `/send` and safe inline `<audio>` / `<video>` receive previews
- Wired `DESKTOP NOTIFICATIONS` switch, graceful `SIGTERM`/`SIGINT` shutdown, and removed unused `lucide-react`
- Browser-first QR & 6-character device pairing with explicit host approval and optional `BarcodeDetector` camera QR scanner
- WebRTC `RTCDataChannel` chunked binary P2P transfers with live progress/speed on both Send & Receive
- Ephemeral **ECDH P-256 + AES-256-GCM** encrypted `control:relay` fallback with **upload-after-accept**, **one-time auto-delete**, quotas, `req.ip` rate limiting, strict CSP (`script-src 'self'`), and `X-Frame-Options: DENY`
- GPU-composited pure CSS motion system (`prefers-reduced-motion`-safe) and Core Web Vitals optimizations

## Remaining Next / Later Enhancements
- **Managed TURN Credentials**: Configure Metered/coturn TURN env vars on Render for strict symmetric NATs.
- **Streaming File-System Saves + Pause/Resume**: OPFS / `showSaveFilePicker` streaming and offset-based chunk resumption over `QSYN` frames.
- **Async One-Time Share Links**: Upload encrypted blob with key in URL `#hash` so recipients can download when sender is offline.
- **Cross-Browser CI Matrix**: Automated Playwright runs on Firefox and WebKit alongside Chromium.
- **Context Decomposition & Unused Field Cleanup**: Split `QuickSyncContext.tsx` and wire or remove unused `autoDeleteMinutes` / `autoAcceptSmallText` fields.
