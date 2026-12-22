# Quick Sync — Project Overview

**Tagline:** *Your devices. One connection. Everything in sync.*

## Purpose & Vision
Quick Sync is a browser-first, cross-device communication and file transfer Progressive Web Application (PWA). It allows people to move files, text snippets, and links between mobile phones, tablets, and desktop computers directly inside a standard web browser—without mandatory account creation, proprietary desktop installers, or subscription barriers.

## Q.U.I.C.K. Design Principles
- **Quick access**: Open any modern browser and begin pairing in seconds.
- **Unified experience**: Consistent Swiss Architectural Utility workspace across desktop and mobile viewports.
- **Instant interaction**: Live WebSocket signalling, automatic WebRTC P2P negotiation, and drag/drop or clipboard paste workflows.
- **Cross-device compatibility**: Responsive layout, installable PWA (`manifest.webmanifest` + Service Worker), and automatic encrypted cloud relay fallback when direct P2P cannot punch through strict NATs.
- **Keep information private**: Zero account walls, end-to-end encrypted relay payloads (AES-256-GCM in browser before upload), SHA-256 integrity checks, and metadata-only local IndexedDB history.

## Repository Structure
| Path | Responsibility |
| --- | --- |
| `src/` | React 19 + TypeScript + Tailwind CSS v4 frontend SPA & PWA |
| `packages/shared/` | Shared `QSYN` v1 framing constants, protocol types, error catalog, and input validators |
| `server/` & `server.ts` | Node.js + Express + `ws` local/container production server and temporary encrypted relay |
| `workers/` | Independent Cloudflare Workers + Durable Objects (`RoomDurableObject`) + R2 relay deployment target |
| `tests/` | Vitest unit tests (`tests/unit/`), HTTP/WS integration + security tests (`tests/integration/`), and Playwright headless Chromium two-browser E2E (`tests/e2e/`) |
