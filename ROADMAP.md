# Roadmap — Quick Sync

## Current Release Candidate (`v1.0.0-rc.1`)
- Browser-first QR & 6-character device pairing with explicit host approval
- WebRTC `RTCDataChannel` chunked binary P2P transfers with flow control
- Client-side AES-256-GCM encrypted Cloud Relay fallback
- Text & validated link sharing with safe external link gate
- Installable PWA with metadata-only local IndexedDB history
- Express + `ws` server and Cloudflare Workers + Durable Objects + R2 target

## Near-Term Enhancements
- **In-browser QR Camera Scanner**: Add optional WebRTC camera QR scanner on `/pair` (`BarcodeDetector` + fallback) alongside existing 6-character code & scanned-URL deep links.
- **Pause / Resume for Large Files**: Offset-based chunk resumption across reconnections using `QSYN` frame indices.
- **Cross-Browser CI Matrix**: Automated Playwright runs on Firefox and WebKit alongside Chromium.
- **Streaming File-System Saves**: Optional File System Access API (`showSaveFilePicker`) streaming directly to disk for multi-hundred-megabyte files on Chromium desktop without buffering in memory.
- **Cloudflare Workers Analytics Engine**: Aggregate edge metrics binding for multi-region Worker deployments.
