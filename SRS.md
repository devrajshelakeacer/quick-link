# Software Requirements Specification (SRS)
# Quick Sync — Cross-Device File, Text & Link Transfer System

**"Your devices. One connection. Everything in sync."**

| Document Field | Value |
| --- | --- |
| **Project Title** | Quick Sync |
| **Document Type** | Software Requirements Specification (SRS) — IEEE 830 / Academic & Engineering Format |
| **Version** | 1.0 |
| **Date** | 2026-12-22 |
| **Architecture** | Browser-first React PWA + WebRTC DTLS `RTCDataChannel` (`QSYN` v1) + WebSocket Signalling + Optional AES-256-GCM Encrypted Relay |
| **Backend Targets** | Local / Container (`server.ts` — Express + `ws`) and Serverless Edge (`workers/` — Cloudflare Workers + Durable Objects + R2) |
| **Verification Baseline** | `npm run lint` (PASS), `npm run lint:workers` (PASS), `npm test` (27/27 PASS), `npm run build` (PASS) |

---

## TABLE OF CONTENTS

1. **INTRODUCTION**
   - 1.1 Document Purpose
   - 1.2 Intended Audience
   - 1.3 Product Scope
   - 1.4 Document Overview
2. **OVERALL DESCRIPTION**
   - 2.1 Product Perspective
   - 2.2 Product Functions
   - 2.3 User Classes and Characteristics
   - 2.4 Operating Environment
   - 2.5 Design and Implementation Constraints
   - 2.6 Assumptions and Dependencies
3. **SYSTEM PURPOSE**
   - 3.1 Need for the System
   - 3.2 Problems with Manual / Existing Cross-Device Transfer
   - 3.3 Benefits for Senders (Host & Peer Users)
   - 3.4 Benefits for Receivers (Mobile & Cross-Platform Users)
   - 3.5 Benefits for Teams & Operators
   - 3.6 Expected Benefits of Unified Browser-First Architecture
4. **SYSTEM SCOPE**
   - 4.1 In-Scope
   - 4.2 Out-of-Scope
5. **DEFINITIONS, ACRONYMS AND ABBREVIATIONS**
6. **USER CLASSES AND CHARACTERISTICS**
7. **MAJOR SYSTEM FEATURES**
8. **FUNCTIONAL REQUIREMENTS**
   - 8.1 Pairing & Room Creation
   - 8.2 Peer Authentication, Replay Protection & Session Management
   - 8.3 Receiver Approval & Consent Workflow
   - 8.4 Direct WebRTC P2P Connection & `QSYN` v1 Chunk Engine
   - 8.5 Multi-File & Media Transfer
   - 8.6 Plain Text & Safe Link Sharing
   - 8.7 Encrypted Cloud Relay Fallback
   - 8.8 Integrity Verification, Cancel, Reject & Retry
   - 8.9 Notifications & Toast Feedback
   - 8.10 Transfer History, Recent Devices & Aggregate Analytics
   - 8.11 Data Persistence, Settings & Local Privacy Wipe
9. **NON-FUNCTIONAL REQUIREMENTS**
10. **EXTERNAL INTERFACE REQUIREMENTS**
    - 10.1 User Interface
    - 10.2 Hardware Interface
    - 10.3 Software Interface
    - 10.4 Communication Interface
11. **DATA REQUIREMENTS**
    - 11.1 PairingRoom
    - 11.2 RoomPeer
    - 11.3 TransferItem & FileOfferMessage
    - 11.4 Binary ChunkFrame (`QSYN` v1)
    - 11.5 RelayObjectMeta
    - 11.6 HistoryRecord
    - 11.7 RecentDeviceRecord & UserSettings
    - 11.8 Relationships between Entities
12. **ASSUMPTIONS AND DEPENDENCIES**
    - 12.1 Assumptions
    - 12.2 Dependencies
13. **DESIGN AND IMPLEMENTATION CONSTRAINTS**
14. **OPERATING ENVIRONMENT**
15. **SECURITY AND PRIVACY REQUIREMENTS**
    - 15.1 Security Requirements
    - 15.2 Access Control Matrix
16. **SYSTEM WORKFLOW**
17. **ACCEPTANCE CRITERIA**
18. **FUTURE ENHANCEMENTS**
19. **SDLC MODEL**
    - 19.1 Selected SDLC Model
    - 19.2 Justification
    - 19.3 Planned Iterations
20. **UML DIAGRAM REQUIREMENTS**
    - 20.1 Use Case Diagram
    - 20.2 Data Flow Diagrams
    - 20.3 Class Diagram
    - 20.4 Activity Diagram
    - 20.5 Sequence Diagram
    - 20.6 Collaboration Diagram
    - 20.7 Entity-Relationship Diagram
21. **CONCLUSION**

---

## 1. INTRODUCTION

### 1.1 Document Purpose
This Software Requirements Specification (SRS) defines the complete functional, non-functional, interface, data, security, privacy, workflow, SDLC, and UML modeling requirements for **Quick Sync**. It serves as the authoritative engineering baseline grounded directly in the actual repository implementation (`packages/shared/`, `server/`, `src/`, `workers/`, and `tests/`).

### 1.2 Intended Audience
- **Project Developers & Maintainers**: Implement, extend, and refactor frontend, signalling, and relay modules.
- **QA & Security Engineers**: Derive unit, integration, security, and end-to-end verification tests from traceable requirement IDs (`FR-*`, `NFR-*`, `SR-*`).
- **Academic Reviewers / Evaluators**: Review software engineering rigor, requirements traceability, SDLC selection, and UML specifications.
- **DevOps / Cloud Operators**: Deploy the Node.js/Express runtime or Cloudflare Workers/Durable Objects/R2 target safely.

### 1.3 Product Scope
**Quick Sync** is a zero-account, browser-first, cross-device transfer Progressive Web App (PWA) enabling instant, secure exchange of **files, media (images, video, audio), plain text snippets, and validated web links** between desktop, mobile, and tablet devices using:
- Temporary cryptographically random rooms with **6-character pairing codes** and **QR deep-links**.
- Direct **WebRTC DTLS-encrypted peer-to-peer `RTCDataChannel`** transfers using the custom 46-byte **`QSYN` v1** binary framing protocol (64 KB chunks, 1 MB bounded backpressure).
- Client-side **AES-256-GCM encrypted cloud relay fallback** when NATs/firewalls block direct P2P.
- End-to-end **SHA-256 integrity verification** before any received file is marked `completed`.
- Metadata-only local persistence in **IndexedDB** (`quicksync_local_v1`)—never persisting file bytes, text snippets, or URLs.

### 1.4 Document Overview
- **Sections 2–4** describe product perspective, purpose, user benefits, and scope boundaries.
- **Sections 5–7** define terminology, user classes, and major features.
- **Sections 8–11** specify detailed functional requirements, non-functional requirements, external interfaces, and data models.
- **Sections 12–15** document assumptions, dependencies, constraints, operating environment, and security/access control.
- **Sections 16–19** specify workflows, acceptance criteria, future enhancements, and the SDLC methodology.
- **Sections 20–21** present complete UML diagrams (Mermaid) and the concluding engineering summary.

---

## 2. OVERALL DESCRIPTION

### 2.1 Product Perspective
Quick Sync is a standalone, self-contained web system with no dependency on user accounts, email/OAuth logins, or permanent cloud file storage. It operates across three tightly coupled layers:
1. **Client SPA / PWA (`src/`)**: React 19 + TypeScript + Vite + Tailwind CSS + Workbox Service Worker. Handles UI, QR generation, Web Crypto (`AES-256-GCM`, `SHA-256`), `QSYN` v1 framing, WebRTC peer management, and IndexedDB metadata history.
2. **Shared Contract Layer (`packages/shared/`)**: Centralized error codes (`QuickSyncError`), protocol types (`SignalClientMessage`, `SignalServerMessage`, `TransferControlMessage`), framing constants, and input validation/sanitization utilities.
3. **Signalling & Optional Ephemeral Relay Layer (`server/` & `workers/`)**:
   - **Local/Container Runtime (`server.ts`)**: Express HTTP REST + `ws` WebSocket signalling + bounded temp-dir encrypted relay (`os.tmpdir()/quicksync-encrypted-relay`).
   - **Cloudflare Workers Runtime (`workers/`)**: Edge Worker router + `RoomDurableObject` (stateful room & WS signalling) + R2 bucket (`quick-sync-relay`).

### 2.2 Product Functions
- Create and manage temporary pairing rooms with expiring 6-character codes and QR deep-links.
- Join rooms via code entry (requiring explicit host approval) or QR credential (verified server-side in constant time with single-use nonce replay protection).
- Negotiate direct WebRTC `RTCDataChannel` (`quicksync-v1`) with ICE candidate buffering and 12-second fallback detection.
- Transfer multiple files/media items sequentially with live progress, transfer speed, Cancel, Decline, and Retry.
- Transfer plain text (up to 50,000 characters) and validated `http:`/`https:` links with a manual external link confirmation modal.
- Automatically fall back to client-side AES-256-GCM encrypted cloud relay when direct P2P is unavailable (and allowed by user settings).
- Verify SHA-256 digests on both P2P and relayed transfers before completion.
- Track local metadata-only transfer history (max 200), recent devices (max 10), and preferences (theme, device name, transport preference, notifications).
- Provide privacy-preserving aggregate operational analytics behind an admin Bearer key (`ANALYTICS_ADMIN_KEY`).

### 2.3 User Classes and Characteristics
| User Class | Description | Technical Skill | Primary Actions |
| --- | --- | --- | --- |
| **Host Device User** | Creates a pairing room and displays the QR/6-character code. | Non-technical to advanced | Generate room, approve/reject guests, send/receive items, close session |
| **Guest Device User** | Joins an active room via 6-char code or QR deep-link. | Non-technical to advanced | Enter code / scan QR, await approval, send/receive items, disconnect |
| **System Operator / Admin** | Hosts and monitors the Quick Sync server or Worker deployment. | Intermediate to advanced | Configure env secrets, monitor `/api/health`, inspect `/api/analytics/summary` |

### 2.4 Operating Environment
- **Client Browsers**: Modern Chromium (Chrome/Edge), Firefox, and Safari with WebRTC (`RTCPeerConnection`, `RTCDataChannel`), Web Crypto (`crypto.subtle`), IndexedDB, and Service Worker support.
- **Server Runtime**: Node.js 20+ / 22+ / 24+ (ES Modules) running `dist/server.js` or `tsx server.ts`.
- **Edge Runtime (Optional)**: Cloudflare Workers + Durable Objects + R2 (`compatibility_date = "2025-01-15"`).
- **Network**: Same Wi-Fi/LAN, cellular/cross-network internet, or corporate firewall/symmetric NAT (with optional TURN or encrypted relay).

### 2.5 Design and Implementation Constraints
- **No Persistent User Accounts**: All room identities, secrets, and session tokens are ephemeral and expire automatically.
- **No Plaintext Server File Storage**: Relay endpoints accept only client-side AES-256-GCM ciphertext; encryption keys never travel in relay metadata.
- **Token Hygiene**: `sessionToken` and `pairingSecret` are stored strictly in React memory/refs—never in `localStorage`, `sessionStorage`, or IndexedDB.
- **Protocol Framing**: Binary chunks must conform strictly to the 46-byte `QSYN` v1 header (`CHUNK_HEADER_SIZE = 46`).
- **Safe URL & File Handling**: Only `http:`/`https:` URLs (without embedded credentials) are permitted; filenames are stripped of path traversal, control chars, trailing dots/spaces, and Windows reserved device names.

### 2.6 Assumptions and Dependencies
- Users have JavaScript-enabled browsers and active network connectivity during pairing and transfer.
- Direct WebRTC P2P requires at least STUN discovery (built-in Google & Cloudflare STUN servers).
- Strict symmetric NATs require either a TURN server (`TURN_*`) or an active encrypted cloud relay endpoint.
- Clock skew between clients and servers is bounded reasonably for HMAC token expiry validation.

---

## 3. SYSTEM PURPOSE

### 3.1 Need for the System
Modern users constantly move files, screenshots, videos, links, and text snippets between phones, laptops, and tablets. Existing ecosystems lock transfers inside single vendors (AirDrop, Quick Share) or force users to create accounts, upload personal files to permanent third-party drives, or email files to themselves.

### 3.2 Problems with Manual / Existing Cross-Device Transfer
- **Vendor lock-in**: AirDrop works only across Apple devices; OS-native tools fail across mixed Windows/Linux/Android/iOS environments.
- **Friction & Privacy Risk**: Cloud drives require login, consume permanent storage, and retain plaintext/unencrypted copies long after transfer.
- **Chat Apps Compress Media**: Sending photos/videos through messaging apps degrades quality and leaves permanent copies on remote servers.
- **Unverified Transfers**: Interrupted downloads can silently yield corrupted files without cryptographic integrity checks.

### 3.3 Benefits for Senders
- Instant pairing via QR or 6-character code with no signup.
- Multi-file drag-and-drop, file picker, and clipboard paste (`Ctrl/Cmd+V`).
- Original file quality preserved bit-for-bit with live progress, speed, Cancel, and Retry.

### 3.4 Benefits for Receivers
- Explicit consent required on **both** code-only pairing and every incoming file transfer (`Accept` / `Decline`).
- Safe inline preview limited strictly to `image/png`, `image/jpeg`, `image/webp`, `image/gif`, and `text/plain` (never SVG/HTML).
- Manual confirmation dialog before opening received external links.

### 3.5 Benefits for Teams & Operators
- Zero database administration required for the core product (ephemeral rooms + optional R2).
- Dual deployment targets (Node.js/Express or Cloudflare Workers) sharing identical protocol code in `packages/shared/`.
- Privacy-first aggregate metrics (counts, averages, transport split, failure codes) without logging PII or payload bytes.

### 3.6 Expected Benefits of Unified Browser-First Architecture
- Single codebase runs as a web app and installable PWA on desktop, tablet, and mobile.
- Automatic graceful degradation from direct DTLS P2P to client-side encrypted cloud relay.

---

## 4. SYSTEM SCOPE

### 4.1 In-Scope
- Temporary room creation, 6-character pairing code generation, and QR deep-link generation.
- Constant-time QR secret validation and single-use nonce replay protection.
- Explicit host pairing approval and recipient file consent.
- Direct WebRTC DTLS `RTCDataChannel` transfers with `QSYN` v1 framing, 64 KB chunks, and 1 MB bounded backpressure.
- Multi-file & media transfer, plain text transfer (≤ 50,000 chars), and `http:`/`https:` link sharing.
- Client-side AES-256-GCM encrypted cloud relay fallback (upload, download, automatic post-verification delete, TTL sweep).
- SHA-256 integrity verification for files and text.
- Local metadata-only IndexedDB persistence (history, recent devices, settings) with one-click full wipe.
- Installable PWA with offline app shell caching (`navigateFallbackDenylist` for `/api/` and `/ws/`).
- Automated unit, integration, and portable E2E test suites.

### 4.2 Out-of-Scope
- User registration, passwords, OAuth, or persistent cloud user accounts.
- Permanent cloud file storage, public share links, or versioned file syncing.
- Built-in audio/video calling or screen sharing.
- End-to-end out-of-band SAS (Short Authentication String) key verification UI (documented as a residual risk and future enhancement).
- Virus/malware scanning of downloaded executables on the user's OS.

---

## 5. DEFINITIONS, ACRONYMS AND ABBREVIATIONS

| Term | Definition |
| --- | --- |
| **AES-256-GCM** | Advanced Encryption Standard (256-bit key) in Galois/Counter Mode providing authenticated encryption with a 96-bit IV. |
| **CORS** | Cross-Origin Resource Sharing — HTTP access control mechanism enforced against `ALLOWED_ORIGINS`. |
| **CSPRNG** | Cryptographically Secure Pseudo-Random Number Generator (`crypto.randomBytes` / `crypto.getRandomValues`). |
| **DFD** | Data Flow Diagram illustrating system inputs, processes, stores, and outputs. |
| **DO** | Cloudflare Durable Object — strongly consistent stateful coordination actor (`RoomDurableObject`). |
| **DTLS** | Datagram Transport Layer Security — mandatory encryption layer for WebRTC `RTCDataChannel`. |
| **HMAC-SHA256** | Hash-based Message Authentication Code used to sign short-lived relay upload/download tokens. |
| **ICE / STUN / TURN** | Interactive Connectivity Establishment / Session Traversal Utilities for NAT / Traversal Using Relays around NAT. |
| **IndexedDB** | Transactional browser database storing metadata-only history, recent devices, and user settings (`quicksync_local_v1`). |
| **PWA** | Progressive Web App — installable web application with Web App Manifest and Workbox Service Worker. |
| **`QSYN` v1** | Quick Sync's custom 46-byte binary framing header for chunked `RTCDataChannel` file transfers. |
| **R2** | Cloudflare R2 object storage used for temporary AES-256-GCM ciphertext blobs (`quick-sync-relay`). |
| **SHA-256** | Cryptographic hash function used to verify end-to-end payload integrity and hash server-side secrets/tokens. |
| **SRS** | Software Requirements Specification. |
| **TTL** | Time-To-Live — automatic expiration window for rooms (`600s` default) and relay objects (`900s` default). |
| **WebRTC** | Web Real-Time Communication API enabling direct browser-to-browser data channels. |

---

## 6. USER CLASSES AND CHARACTERISTICS

1. **Standard End User (Host / Sender)**: Opens Quick Sync on desktop or mobile, clicks **Pair device** to generate a QR code and 6-character ticket, approves incoming code-only joins, queues files/media/text/links, monitors live progress, and disconnects when finished.
2. **Standard End User (Guest / Receiver)**: Scans the host's QR or enters the 6-character code via `CodeInput`, waits for approval (if code-only), explicitly clicks **Accept** or **Decline** on incoming files, downloads verified payloads, and reviews external links before opening.
3. **Privacy-Conscious / Offline-Capable User**: Installs Quick Sync as a PWA, configures `transferPreference` (`auto`, `p2p-only`, `relay-only`), toggles theme (`light`, `dark`, `system`), and clears history or wipes all local data at any time.
4. **Administrator / Operator**: Manages environment secrets (`.env` or Wrangler secrets), monitors `/api/health`, optionally inspects `/api/analytics/summary`, and manages deployment rollbacks.

---

## 7. MAJOR SYSTEM FEATURES

1. **Frictionless Zero-Account Pairing (`PairPage`, `CodeInput`)**: Instant room generation, QR deep-link (`/pair?room=...&secret=...`), 6-slot OTP code input with paste/keyboard navigation, countdown TTL bar, and manual Cancel session control.
2. **Spatial Connection Stage (`SignalStage`)**: Visual architectural node stage showing local and remote devices, live connection state (`DIRECT WEBRTC` vs `ENCRYPTED RELAY`), and drag-and-drop quick send.
3. **Multi-Mode Transfer Engine (`SendPage`, `ReceivePage`)**: Dedicated tabs for **Files** (multi-file drag/drop/paste), **Text** (character-counted up to 50,000 chars), and **Link** (strict URL validation + safe confirmation dialog).
4. **Hybrid Transport & Automatic Fallback (`WebRtcPeerManager`, `api.ts`)**: Prioritizes direct DTLS P2P with bounded backpressure (`1 MB` high-water mark, `256 KB` low threshold) and falls back cleanly after ICE failure or 12-second timeout.
5. **Client-Side Encrypted Relay (`crypto.ts`, `server/relay.ts`, `r2Relay.ts`)**: Encrypts payloads with a fresh 256-bit AES-GCM key and 96-bit IV prior to upload; immediately deletes blobs upon receiver verification or TTL expiry.
6. **Local Privacy Ledger (`HistoryPage`, `SettingsPage`, `db.ts`)**: Stores metadata only (max 200 history rows, max 10 recent devices), supports light/dark/system themes, and provides one-click local data wipe with Blob URL revocation.
7. **Diagnostics & Help (`DevicePage`, `HelpPage`)**: Live WebRTC RTT, candidate type, byte counters, transport status, and built-in troubleshooting/security guidance.
8. **Installable PWA (`vite.config.ts`, `PWAInstallButton.tsx`)**: Antialiased standard & maskable PNG icons, offline shell caching, iOS Add-to-Home-Screen modal, and offline indicator.

---
## 8. FUNCTIONAL REQUIREMENTS

### 8.1 Pairing & Room Creation
- **FR-8.1.1**: The system shall allow any user to create a temporary pairing room via `POST /api/rooms` returning `{ roomId, pairingCode, pairingSecret, sessionToken, peerId, expiresAt }`.
- **FR-8.1.2**: The system shall generate `roomId` and `peerId` as UUIDv4 values and `pairingCode` as a 6-character code from the unambiguous 32-character alphabet `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (eliminating `0`, `O`, `1`, `I`) using CSPRNG bytes (`256 % 32 == 0`, zero modulo bias).
- **FR-8.1.3**: The system shall render a scannable QR code embedding `/pair?room=<roomId>&secret=<pairingSecret>` alongside the 6-character code and live TTL countdown bar.
- **FR-8.1.4**: The `CodeInput` component shall normalize lowercase/punctuation input, support arrow/backspace keyboard navigation, and handle 6-character clipboard paste.

### 8.2 Peer Authentication, Replay Protection & Session Management
- **FR-8.2.1**: The system shall hash `pairingSecret` and `sessionToken` with SHA-256 before storing them server-side and compare them using constant-time comparison (`crypto.timingSafeEqual` on Node; bitwise XOR loop on Workers).
- **FR-8.2.2**: The system shall support joining via `POST /api/rooms/join` using either `{ pairingCode }` or `{ roomId, pairingSecret, nonce }`.
- **FR-8.2.3**: The system shall enforce single-use nonce replay protection per room (max 128 chars, bounded ring of 64 entries) and record a nonce only *after* credential and capacity checks pass.
- **FR-8.2.4**: The system shall expire inactive rooms after `SESSION_TTL_SECONDS` (default `600s`) and extend active paired sessions to at least 30 minutes upon host approval.
- **FR-8.2.5**: The system shall gracefully replace duplicate WebSocket connections from the same `peerId` with close code `4001` and suppress auto-reconnect on codes `4000`, `4001`, and `4003`.
- **FR-8.2.6**: Clients shall append `?roomId=<uuid>` to `/ws/signal` upgrades for seamless compatibility with both Express and Cloudflare Durable Objects.

### 8.3 Receiver Approval & Consent Workflow
- **FR-8.3.1**: Code-only joins shall enter `awaiting-approval` status; the server shall emit `pairing:request` to the host and block all WebRTC/control relays from unapproved guests (`UNAUTHORIZED`).
- **FR-8.3.2**: Only the authenticated host peer shall be permitted to send `pairing:approve` or `pairing:reject` for a guest peer.
- **FR-8.3.3**: Every incoming file transfer (`transfer:offer`) shall start in `awaiting-approval` status on the receiver and pause until the user explicitly clicks **Accept** or **Decline**.

### 8.4 Direct WebRTC P2P Connection & `QSYN` v1 Chunk Engine
- **FR-8.4.1**: Upon pairing (unless `transferPreference === 'relay-only'`), the host shall initialize `RTCPeerConnection` with ordered `RTCDataChannel` named `quicksync-v1`, binaryType `'arraybuffer'`, and `bufferedAmountLowThreshold = 256 KB`.
- **FR-8.4.2**: ICE candidates arriving before `remoteDescription` is set shall be buffered and flushed immediately after `setRemoteDescription`.
- **FR-8.4.3**: If the data channel fails to open within 12 seconds or ICE/connection state transitions to `failed`, the peer manager shall enter `fallback-ready` state.
- **FR-8.4.4**: Binary chunks shall be sliced at `64 KB` (`CHUNK_SIZE_BYTES`) and framed with the 46-byte `QSYN` v1 header; sending shall pause when `bufferedAmount > 1 MB` and resume on `bufferedamountlow`.
- **FR-8.4.5**: Both `encodeChunkFrame` and `decodeChunkFrame` shall validate UUID format (`isValidUuid`) and non-negative uint32 `chunkIndex`; receivers shall ignore out-of-range or duplicate chunk indices.

### 8.5 Multi-File & Media Transfer
- **FR-8.5.1**: Users shall be able to queue multiple files/media items via drag-and-drop, file picker, or clipboard paste (`Ctrl/Cmd+V`).
- **FR-8.5.2**: The system shall validate file sizes as positive integers bounded by the transport limit (default `100 MB` relay, `500 MB` P2P soft cap) and reject empty (`0 B`) files.
- **FR-8.5.3**: Filenames shall be sanitized to strip POSIX/Windows paths, control characters, reserved chars, leading dots, trailing dots/spaces, and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`).
- **FR-8.5.4**: MIME types shall be sanitized; inline previews shall be restricted strictly to `image/png`, `image/jpeg`, `image/webp`, `image/gif`, and `text/plain`.

### 8.6 Plain Text & Safe Link Sharing
- **FR-8.6.1**: Plain text transfers shall enforce non-empty strings up to `50,000` characters (`MAX_TEXT_LENGTH`), compute UTF-8 byte size and SHA-256 digest, and render purely as escaped text (never `dangerouslySetInnerHTML`).
- **FR-8.6.2**: Link transfers shall validate URLs (≤ 2,048 chars), allow only `http:`/`https:` schemes, reject embedded credentials (`user:pass@`) and malformed hostnames, and normalize valid URLs.
- **FR-8.6.3**: Clicking **Open link** on the receiver shall display an accessible modal (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape/backdrop dismiss) requiring manual confirmation before opening a new tab with `rel="noopener noreferrer"`.

### 8.7 Encrypted Cloud Relay Fallback
- **FR-8.7.1**: When direct P2P is unavailable (or `relay-only` is selected), the sender shall encrypt file bytes client-side using Web Crypto **AES-256-GCM** with a fresh 256-bit key and random 96-bit (12-byte) IV.
- **FR-8.7.2**: The sender shall request a short-lived HMAC-SHA256 upload token via `POST /api/relay/upload-token` and stream ciphertext via `PUT /api/relay/objects/:objectId` (`X-Relay-Token` required).
- **FR-8.7.3**: The ephemeral AES key and IV shall be transmitted solely inside the peer `transfer:offer` control message and never persisted alongside the relay blob.
- **FR-8.7.4**: After downloading and verifying integrity (or upon sender cancellation / host room closure / `RELAY_TTL_SECONDS` expiry), the relay object shall be deleted immediately.

### 8.8 Integrity Verification, Cancel, Reject & Retry
- **FR-8.8.1**: Receivers shall compute SHA-256 over reassembled P2P bytes or decrypted relay bytes and compare both digest and byte length against `transfer:offer` before setting status to `completed`.
- **FR-8.8.2**: Both sender and receiver shall be able to cancel active P2P and in-flight cloud relay transfers via `AbortController` (`cancelTransfer()`).
- **FR-8.8.3**: If a cloud relay download fails on the receiver, the receiver shall emit a failed `transfer:ack` so the sender exits `verifying` state cleanly.
- **FR-8.8.4**: Failed outgoing file transfers shall retain the in-memory `File` reference to support one-click **Retry** (automatically switching to relay if P2P dropped).

### 8.9 Notifications & Toast Feedback
- **FR-8.9.1**: The system shall display accessible live toast notifications (`aria-live="polite"`, `role="status"` / `role="alert"`) for pairing events, incoming items, successes, warnings, and errors with recovery hints.
- **FR-8.9.2**: When browser notifications are enabled and permission is granted while the tab is hidden, Quick Sync shall raise native Web Notifications.

### 8.10 Transfer History, Recent Devices & Aggregate Analytics
- **FR-8.10.1**: Completed and recorded transfers shall persist **metadata only** in IndexedDB `history` (capped at 200 records).
- **FR-8.10.2**: Paired peers shall be recorded in IndexedDB `devices` (capped at 10 recent entries) with last connected timestamp and transport method.
- **FR-8.10.3**: Anonymous aggregate operational events (`app_opened`, `pairing_started`, `pairing_completed`, `transfer_started`, `transfer_completed`, `transfer_failed`, `transfer_cancelled`, `cloud_fallback_used`, `session_expired`) may be posted to `POST /api/analytics/event`.
- **FR-8.10.4**: `GET /api/analytics/summary` shall remain disabled (`403`) unless `ANALYTICS_ADMIN_KEY` is configured and matched via Bearer token in constant time.

### 8.11 Data Persistence, Settings & Local Privacy Wipe
- **FR-8.11.1**: User preferences (`theme`, `deviceName`, `transferPreference`, `autoDeleteMinutes`, `notificationsEnabled`, `autoAcceptSmallText`) shall persist in IndexedDB `settings`.
- **FR-8.11.2**: Users shall be able to clear transfer history independently or wipe all local data (`clearAllLocalData`), revoking all in-memory Blob URLs immediately.

---

## 9. NON-FUNCTIONAL REQUIREMENTS

| ID | Category | Requirement |
| --- | --- | --- |
| **NFR-1** | **Performance** | Vite production bundle shall use route-level code splitting; client build completes in < 2s; WebRTC sends 64 KB chunks with bounded 1 MB buffer to prevent memory spikes. |
| **NFR-2** | **Reliability** | WebSocket client shall auto-reconnect with exponential backoff + jitter (up to 6 attempts) on transient drops; SHA-256 verification guarantees zero silent corruption. |
| **NFR-3** | **Security** | Zero plaintext server file storage; constant-time secret/token comparisons; sliding-window per-IP rate limiting (bounded at 10,000 buckets); strict CORS and CSP/HSTS headers in production. |
| **NFR-4** | **Privacy** | No accounts, no tracking cookies, no PII/content in analytics, and no file/text/URL payloads persisted to IndexedDB or `localStorage`. |
| **NFR-5** | **Usability & Accessibility** | Responsive down to `390px` mobile viewports with zero horizontal overflow; `>= 40–48px` touch targets; keyboard-accessible tabs, `CodeInput`, and dialogs (`Escape`/backdrop dismiss); light/dark/system themes. |
| **NFR-6** | **Maintainability** | Strict TypeScript (`tsc --noEmit`) across app, shared package, server, and Workers; zero import cycles verified via Graphify; modular service boundaries. |
| **NFR-7** | **Portability** | Identical protocol contract runs on Node.js/Express (`server.ts`) and Cloudflare Workers (`workers/`), with PWA support on desktop/Android/iOS browsers. |
| **NFR-8** | **Resource Hygiene** | All IndexedDB handles close immediately after each transaction (`withDb`); all Blob URLs are revoked on item dismissal, wipe, or unmount; incomplete relay uploads are deleted immediately. |

---

## 10. EXTERNAL INTERFACE REQUIREMENTS

### 10.1 User Interface
Eight code-split screens under `Layout.tsx` (3-zone desktop header, 5-tab mobile bottom nav):
- **`/` (`HomePage`)**: Product hero, `SignalStage` spatial drop/pair widget, recent devices.
- **`/pair` (`PairPage`)**: QR session ticket, 6-char code, TTL progress bar, approval doorbell, `CodeInput` join form.
- **`/device` (`DevicePage`)**: Active peer details, live WebRTC RTT, candidate type, byte counters, disconnect button.
- **`/send` (`SendPage`)**: Tabbed Files / Text / Link sender, drag/drop/paste zone, transport selector, outgoing queue with Cancel/Retry.
- **`/receive` (`ReceivePage`)**: Incoming consent cards (`Accept`/`Decline`), safe image previews, download buttons, copy/open link confirmation modal.
- **`/history` (`HistoryPage`)**: Searchable/filterable metadata-only ledger with clear action.
- **`/settings` (`SettingsPage`)**: Device name, theme, transfer preference, notifications, PWA install button, wipe all data.
- **`/help` (`HelpPage`)**: Privacy/security overview and troubleshooting FAQ.

### 10.2 Hardware Interface
- Optional camera access (`Permissions-Policy: camera=(self)`) for QR scanning via OS/browser camera.
- Local filesystem access solely via browser-mediated `<input type="file">`, drag-and-drop, clipboard, and standard file downloads.
- No microphone, geolocation, or payment hardware access.

### 10.3 Software Interface
- **Browser APIs**: `RTCPeerConnection`, `RTCDataChannel`, `WebSocket`, `SubtleCrypto` (AES-GCM, SHA-256), `IndexedDB`, `URL.createObjectURL` / `revokeObjectURL`, `Notification`, `ServiceWorker`.
- **Key Libraries**: React 19, React Router 7, Tailwind CSS 4, Lucide Icons, `qrcode`, Express 4, `ws` 8, `dotenv`, Vite 8, `vite-plugin-pwa`, Vitest 5, `esbuild`, `tsx`.
- **Cloudflare APIs (`workers/`)**: `DurableObjectNamespace`, `DurableObjectStorage` (including `list()` and `setAlarm()`), `R2Bucket`, `WebSocketPair`.

### 10.4 Communication Interface
- **HTTP REST (`/api/*`)**:
  - `GET /api/health`, `GET /api/rtc-config`
  - `POST /api/rooms`, `POST /api/rooms/join`, `GET /api/rooms/:roomId`, `DELETE /api/rooms/:roomId`
  - `POST /api/relay/upload-token`, `PUT /api/relay/objects/:objectId`, `POST /api/relay/download-token`, `GET /api/relay/objects/:objectId/download`, `DELETE /api/relay/objects/:objectId?roomId=...`
  - `POST /api/analytics/event`, `GET /api/analytics/summary`
- **WebSocket (`WS /ws/signal?roomId=<uuid>`)**: JSON messages (`room:join`, `room:joined`, `pairing:request`, `pairing:approve`, `pairing:approved`, `pairing:reject`, `pairing:rejected`, `peer:joined`, `peer:left`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice`, `control:relay`, `room:leave`, `room:expired`, `error`, `ping`, `pong`).
- **WebRTC `RTCDataChannel` (`quicksync-v1`)**: Ordered channel carrying JSON `TransferControlMessage` frames and 46-byte header `QSYN` v1 binary chunk frames over DTLS.

---

## 11. DATA REQUIREMENTS

### 11.1 PairingRoom (Server / Durable Object Ephemeral)
| Field | Type | Description |
| --- | --- | --- |
| `roomId` | `string` (UUIDv4) | Primary room identifier |
| `pairingCode` | `string` (6 chars) | Normalized uppercase non-ambiguous join code |
| `pairingSecretHash` | `string` (SHA-256 hex) | Hashed QR secret |
| `createdAt` / `expiresAt` | `number` (epoch ms) | Creation and expiration timestamps |
| `status` | `'waiting' \| 'awaiting-approval' \| 'paired'` | Lifecycle state |
| `hostPeerId` | `string` (UUIDv4) | Peer ID of room creator |
| `peers` | `Map / Record<peerId, RoomPeer>` | Active/pending peers |
| `usedNonces` | `Set / string[]` (cap 64) | Single-use join nonces |

### 11.2 RoomPeer (Server / Durable Object Ephemeral)
| Field | Type | Description |
| --- | --- | --- |
| `peerId` | `string` (UUIDv4) | Unique peer identifier |
| `deviceName` | `string` (≤ 40 chars) | Sanitized display name |
| `deviceType` | `'desktop' \| 'mobile' \| 'tablet' \| 'unknown'` | Device category |
| `role` | `'host' \| 'guest'` | Authorization role |
| `approved` | `boolean` | Approval flag required before relaying |
| `tokenHash` | `string` (SHA-256 hex) | Hashed Bearer session token |
| `joinedAt` / `lastSeenAt` | `number` (epoch ms) | Audit/activity timestamps |

### 11.3 TransferItem & FileOfferMessage (Client In-Memory)
- Holds UI transfer state (`transferId`, `fileName`, `mimeType`, `sizeBytes`, `direction`, `kind`, `status`, `method`, `progress`, `bytesTransferred`, `speedBps`, `startedAt`, `endedAt`, `peerName`, `integrityVerified`, `error`, `errorCode`).
- Receiver transient data (`downloadUrl` Blob URL, `textContent`, `linkUrl`, `linkTitle`, `offer`) resides strictly in React memory until dismissed or revoked.

### 11.4 Binary ChunkFrame (`QSYN` v1)
| Byte Offset | Length | Field | Value / Type |
| --- | --- | --- | --- |
| `0` | 4 | Magic | ASCII `"QSYN"` |
| `4` | 1 | Version | `uint8 = 1` |
| `5` | 1 | Frame Type | `uint8 = 1` (`CHUNK_FRAME_TYPE_DATA`) |
| `6` | 36 | Transfer ID | ASCII UUIDv4 |
| `42` | 4 | Chunk Index | `uint32` big-endian |
| `46` | N | Payload | Raw file bytes (up to 65,536 bytes) |

### 11.5 RelayObjectMeta (Server Ephemeral / R2 Object)
| Field | Type | Description |
| --- | --- | --- |
| `objectId` | `string` (UUIDv4) | Random object key |
| `roomId` | `string` (UUIDv4) | Owning pairing room |
| `filePath` / R2 Key | `string` | `os.tmpdir()/quicksync-encrypted-relay/<uuid>.enc` or `relay/<roomId>/<uuid>.enc` |
| `sizeBytes` | `number` | Ciphertext byte length |
| `uploaded` | `boolean` | Completion flag |
| `createdAt` / `expiresAt` | `number` (epoch ms) | TTL boundaries |
| `downloadCount` | `number` | Server-side download counter |

### 11.6 HistoryRecord (IndexedDB `history`, max 200)
| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` (UUID) | Primary key (`transferId`) |
| `fileName` | `string` | Sanitized display name or hostname |
| `kind` | `'file' \| 'text' \| 'link'` | Payload category |
| `direction` | `'sent' \| 'received'` | Direction |
| `timestamp` | `number` (indexed) | Completion epoch ms |
| `sizeBytes` | `number` | Payload byte count |
| `mimeType` | `string` | Sanitized MIME type |
| `status` | `TransferStatus` | Terminal status |
| `method` | `'webrtc-p2p' \| 'cloud-relay'` | Transport used |
| `peerName` | `string` | Remote device name |
| `integrityVerified` | `boolean?` | SHA-256 verification outcome |
| `durationMs` | `number?` | Elapsed milliseconds |

### 11.7 RecentDeviceRecord & UserSettings (IndexedDB)
- **`devices` (keyPath: `id`, max 10)**: `{ id, deviceName, deviceType, lastConnectedAt, lastMethod }`.
- **`settings` (keyPath: `key` = `'user_settings'`)**: `{ theme, deviceName, transferPreference, autoDeleteMinutes, notificationsEnabled, autoAcceptSmallText }`.

### 11.8 Relationships between Entities
- One **PairingRoom** contains **1 Host `RoomPeer`** and **0–2 Guest `RoomPeer`s** (bounded capacity).
- One **PairingRoom** owns **0..N `RelayObjectMeta`** ephemeral blobs (all deleted when the room expires or the host leaves).
- One **TransferItem** (file) references **1 `FileOfferMessage`** and transfers **1..N `ChunkFrame`s** (P2P) or **1 `RelayObjectMeta`** (relay).
- One completed **TransferItem** produces **1 `HistoryRecord`** (metadata only).
- One paired remote **RoomPeer** upserts **1 `RecentDeviceRecord`**.

---
## 12. ASSUMPTIONS AND DEPENDENCIES

### 12.1 Assumptions
1. Both sender and receiver keep their Quick Sync browser tab open during active file transfers.
2. Users trust the peer device whose pairing request they explicitly approve.
3. Device clocks are accurate within a few minutes to honor short-lived HMAC token and room expirations.
4. Users exercise judgment before executing OS-level binaries downloaded from any peer.

### 12.2 Dependencies
| Dependency | Purpose | Criticality |
| --- | --- | --- |
| Browser WebRTC (`RTCPeerConnection` / `RTCDataChannel`) | Direct DTLS P2P transfer engine | Critical |
| Browser Web Crypto (`crypto.subtle`) | AES-256-GCM encryption & SHA-256 verification | Critical |
| Browser IndexedDB | Metadata-only history, recent devices, settings | Medium (gracefully degrades) |
| Node.js (`express`, `ws`, `dotenv`) | Local/container signalling & temp-dir relay | High (Node target) |
| Cloudflare Workers / DO / R2 (`workers/`) | Optional edge deployment target | Optional |
| Public STUN (`stun.l.google.com`, `stun.cloudflare.com`) | NAT discovery for WebRTC | High |
| External TURN (`TURN_URLS` / `TURN_USERNAME` / `TURN_CREDENTIAL`) | Symmetric NAT traversal | Optional |
| `qrcode` | Client-side QR code data URL generation | Medium |
| `vite-plugin-pwa` / Workbox | Manifest & offline shell Service Worker | Medium |

---

## 13. DESIGN AND IMPLEMENTATION CONSTRAINTS

1. **Zero Permanent Server Storage**: Files, text snippets, and links must never be written to a database or persisted past TTL/verification.
2. **Protocol Parity**: `packages/shared/` types, error codes, and `QSYN` v1 framing must remain identical across `src/`, `server/`, and `workers/`.
3. **Browser RAM Bound for Blob Assembly**: Receiving files currently buffers chunks in memory prior to creating a `Blob`; very large (> 500 MB) files on mobile devices are constrained by available tab RAM.
4. **Cross-Origin Isolation**: API and WebSocket upgrades must reject unauthorized origins with `403` / close `1008`.
5. **Single-Instance State on `server.ts`**: Express `RoomManager` keeps rooms in process memory; horizontal scaling requires the Durable Objects target (`workers/`) or shared state.
6. **Platform Safety**: Relay disk storage on Node.js must enforce `path.resolve` + `RELAY_DIR + path.sep` confinement inside `os.tmpdir()`.
7. **Service Worker Exclusion**: Workbox `navigateFallbackDenylist` must always exclude `/^\/api\//` and `/^\/ws\//` so API and WebSocket traffic are never intercepted.
8. **Build Tooling**: Project uses `bun.lock` cleanly (`esbuild@^0.25.0` vs `vite@8.4.5` peerOptional notice under strict `npm install`).

---

## 14. OPERATING ENVIRONMENT

| Layer | Supported Environment |
| --- | --- |
| **Desktop Browsers** | Chrome / Edge / Brave (Chromium), Firefox, Safari on Windows 10/11, macOS, Linux |
| **Mobile / Tablet Browsers** | Chrome on Android, Safari on iOS/iPadOS (with standalone PWA Add-to-Home-Screen flow) |
| **Viewport Range** | Responsive from `390px` (mobile) to `1440px+` (desktop) with zero horizontal overflow |
| **Local / Container Server** | Node.js 20+ / 22+ / 24+ (ESM), Windows PowerShell / Linux / macOS, default port `3000` |
| **Edge Deployment (Optional)** | Cloudflare Workers (`compatibility_date = "2025-01-15"`), Durable Objects (`ROOMS`), R2 (`quick-sync-relay`) |
| **Transport Security** | `http://localhost` for local dev; HTTPS / WSS mandatory in production for Web Crypto, PWA, and WebRTC |

---

## 15. SECURITY AND PRIVACY REQUIREMENTS

### 15.1 Security Requirements
- **SR-1 (Cryptographic Identity)**: Room IDs, peer IDs, pairing secrets, session tokens, and relay object IDs must be generated using CSPRNG sources.
- **SR-2 (Secret Hashing & Timing Defense)**: `pairingSecret` and `sessionToken` must be SHA-256 hashed before storage; secrets, tokens, and `ANALYTICS_ADMIN_KEY` must be compared in constant time on both Node.js and Cloudflare Workers.
- **SR-3 (Replay Protection)**: Single-use nonces must prevent replayed QR joins and be capped (`<= 128` chars, max `64` per room) without burning valid nonces on failed auth attempts.
- **SR-4 (Consent Gates)**: Code-only joins require host approval; incoming file transfers require explicit recipient `Accept` / `Decline`.
- **SR-5 (End-to-End Encryption)**: Direct P2P uses WebRTC DTLS; cloud relay encrypts payloads client-side with AES-256-GCM (256-bit key, 96-bit random IV) and never sends keys to relay storage.
- **SR-6 (Relay Authorization & Cleanup)**: Upload/download require short-lived HMAC-SHA256 tokens bound to `{ objectId, roomId, action, exp }`; responses set `Cache-Control: no-store, private` and `X-Content-Type-Options: nosniff`; failed uploads and orphaned objects are deleted immediately.
- **SR-7 (Input & Output Hardening)**: Strict filename sanitization, MIME preview allowlist (excluding HTML/SVG), `http:`/`https:` URL allowlist rejecting embedded credentials, and manual link confirmation modal.
- **SR-8 (HTTP & Abuse Controls)**: Sliding-window per-IP rate limiting (max 10,000 tracked buckets), strict origin validation, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and CSP + HSTS in production.
- **SR-9 (Admin Endpoint Lockdown)**: `GET /api/analytics/summary` returns `403` when `ANALYTICS_ADMIN_KEY` is unset and `401` on invalid Bearer token.
- **SR-10 (Zero-Retention Local Privacy)**: Only transfer metadata is stored in IndexedDB; auth tokens stay strictly in memory; Blob URLs are revoked on dismissal, wipe, or unmount.

### 15.2 Access Control Matrix
| Resource / Action | Unauthenticated | Unapproved Guest | Approved Guest | Host Peer | Admin (`ANALYTICS_ADMIN_KEY`) |
| --- | :---: | :---: | :---: | :---: | :---: |
| `GET /api/health`, `/api/rtc-config` | Allow | Allow | Allow | Allow | Allow |
| `POST /api/rooms`, `/api/rooms/join` | Allow (rate-limited) | — | — | — | — |
| `GET /api/rooms/:roomId` | Deny (`401`) | Own session | Own session | Own session | — |
| `DELETE /api/rooms/:roomId` | Deny (`401`) | Leave self | Leave self | Close room + purge relay | — |
| WS `pairing:approve` / `pairing:reject` | Deny | Deny | Deny | Allow | — |
| WS `webrtc:*` / `control:relay` | Deny | Deny (`UNAUTHORIZED`) | Allow | Allow | — |
| `POST /api/relay/upload-token` / `download-token` | Deny (`401`) | Deny (`401`) | Allow | Allow | — |
| `PUT` / `GET` `/api/relay/objects/*` | Signed HMAC only | Signed HMAC only | Signed HMAC only | Signed HMAC only | — |
| `DELETE /api/relay/objects/:id` | Deny (`401`) | Deny (`401`) | Allow (own room) | Allow (own room) | — |
| `POST /api/analytics/event` | Allow (rate-limited) | Allow | Allow | Allow | Allow |
| `GET /api/analytics/summary` | Deny (`403`/`401`) | Deny | Deny | Deny | Allow (`200`) |

---

## 16. SYSTEM WORKFLOW

1. **Session Initialization (Host)**: Host opens `/pair` → `POST /api/rooms` creates room → WebSocket connects to `/ws/signal?roomId=<roomId>` → QR code and 6-char code display with TTL countdown.
2. **Pairing & Approval (Guest)**:
   - *QR Path*: Guest scans `/pair?room=...&secret=...` → `POST /api/rooms/join` with secret + fresh nonce → immediately `paired`.
   - *Code Path*: Guest enters 6-char code → `POST /api/rooms/join` → `awaiting-approval` → Host receives `pairing:request` doorbell → clicks **Approve** → server broadcasts `pairing:approved`.
3. **Transport Negotiation**: Host initiates `RTCPeerConnection` offer → ICE candidates buffered/exchanged via WS → `quicksync-v1` `RTCDataChannel` opens (`DIRECT WEBRTC`). If ICE fails or 12s elapses, UI switches to `fallback-ready` (`ENCRYPTED RELAY`).
4. **Transfer Execution (Files / Media / Text / Link)**:
   - *P2P File*: Sender computes SHA-256 → sends `transfer:offer` → Receiver clicks **Accept** → Sender streams 64 KB `QSYN` v1 frames with 1 MB backpressure → sends `transfer:complete` → Receiver verifies SHA-256 + byte length → creates Blob URL → sends `transfer:ack(verified: true)` → logs metadata to IndexedDB.
   - *Cloud Relay File*: Sender computes SHA-256 → encrypts with fresh AES-256-GCM key/IV → requests upload token → streams ciphertext via XHR `PUT` → sends `transfer:offer` with `{ objectId, keyB64, ivB64 }` → Receiver accepts → downloads ciphertext → decrypts client-side → verifies SHA-256 → deletes relay object immediately → sends `transfer:ack` → logs metadata to IndexedDB.
   - *Text / Link*: Validated, hashed (text), sent over DataChannel (or WS `control:relay`), rendered safely on receiver; links require manual modal confirmation before opening.
5. **Cancellation / Cleanup / Disconnect**: Users may cancel in-flight P2P or relay transfers at any time; closing the room or TTL expiry closes peer sockets, deletes relay objects, clears in-memory tokens, and revokes Blob URLs.

---

## 17. ACCEPTANCE CRITERIA

| ID | Criterion | Verification Method |
| --- | --- | --- |
| **AC-1** | 6-char pairing codes exclude ambiguous chars (`0`, `O`, `1`, `I`) and normalize punctuation/lowercase. | Unit test (`validation.test.ts`) |
| **AC-2** | Unsafe URLs (`javascript:`, `data:`, `ftp:`, embedded credentials, malformed domains) and invalid filenames (`../`, `CON.txt`, trailing dots) are blocked/sanitized. | Unit test (`validation.test.ts`) |
| **AC-3** | `QSYN` v1 frames reject invalid UUIDs, out-of-range chunk indices, truncated headers, and corrupted magic bytes. | Unit test (`framing-crypto.test.ts`) |
| **AC-4** | AES-256-GCM rejects tampered ciphertext, bad key length, and bad IV length; valid roundtrip matches SHA-256. | Unit test (`framing-crypto.test.ts`) |
| **AC-5** | Wrong pairing secrets and replayed nonces return `UNAUTHORIZED`; failed auth does not burn a valid nonce. | Unit test (`rooms-security.test.ts`) |
| **AC-6** | Unapproved guests cannot relay control/WebRTC messages; host approval unlocks peer signalling. | Integration test (`api-websocket-relay.test.ts`) |
| **AC-7** | Relay enforces HMAC token auth, file size limit (`413`), `no-store` cache header, immediate post-delete `404`, and orphan cleanup on host WS `room:leave`. | Integration test (`api-websocket-relay.test.ts`) |
| **AC-8** | `/api/analytics/summary` returns `403` when unset, `401` on wrong key, and `200` with valid Bearer token. | Integration test (`api-websocket-relay.test.ts`) |
| **AC-9** | Strict TypeScript lint (`lint`, `lint:workers`) and production build (`build`) pass with zero errors/warnings. | CLI build verification |
| **AC-10** | Two-browser E2E flow covers wrong code, pairing, approval, text, link modal, P2P file, relay file, decline, cancel, history, and `390px` mobile overflow. | Portable E2E (`tests/e2e/quick-sync.e2e.mjs`, requires local Playwright install) |

---

## 18. FUTURE ENHANCEMENTS

1. **Zero-Cloudflare Static Vercel Signalling Mode**: Pluggable `SignallingTransport` interface supporting PeerJS or Vercel Serverless HTTP polling (documented in `implementation_plan.md`).
2. **Streaming Disk Writes for Multi-GB Files**: Progressive chunk streaming via the File System Access API (`showSaveFilePicker`) to eliminate RAM Blob limits on desktop Chromium.
3. **Out-of-Band SAS Verification**: Display a 6-digit Short Authentication String derived from peer key fingerprints to defend against compromised signalling servers.
4. **Cloudflare Turnstile / Upstream WAF**: Bot and distributed brute-force protection for public high-traffic deployments.
5. **Cross-Browser Automated E2E Matrix**: Run Playwright across Chromium, Firefox, and WebKit in CI.
6. **Direct Folder / Archive Streaming**: Optional client-side ZIP bundling for multi-file directory drops.

---

## 19. SDLC MODEL

### 19.1 Selected SDLC Model
**Iterative & Incremental Agile Model** (short audit → implement → verify cycles backed by automated unit, integration, and build gates).

### 19.2 Justification
- **Evolving Multi-Target Architecture**: Supporting both browser-to-browser P2P, Node.js/Express, and Cloudflare Workers benefits from incremental vertical slices rather than rigid waterfall specs.
- **Security-First Feedback Loops**: Running static type checks, unit/security tests, and integration tests after every module change immediately catches regressions in framing, crypto, and signalling.
- **Continuous Deliverable Readiness**: Every iteration produces a buildable, testable PWA + server bundle.

### 19.3 Planned Iterations
| Iteration | Focus Area | Key Deliverable |
| --- | --- | --- |
| **Iteration 1** | Shared Protocol & Validation (`packages/shared/`) | Error taxonomy, `QSYN` v1 constants, URL/file/MIME sanitization |
| **Iteration 2** | Client Core Services (`src/services/`) | Web Crypto, binary framing, WebSocket client, WebRTC backpressure, IndexedDB store |
| **Iteration 3** | Signalling & Relay Backend (`server/` & `server.ts`) | RoomManager, nonce protection, rate limiting, streaming temp-dir relay |
| **Iteration 4** | State Orchestrator & UI/PWA (`src/contexts/`, `src/pages/`) | 8 responsive screens, consent modals, PWA manifest/SW, Blob URL hygiene |
| **Iteration 5** | Edge Target & Hardening (`workers/`) | Durable Objects, R2 relay parity, constant-time admin checks, directory cleanup |
| **Iteration 6** | QA, SRS Documentation & Deployment Readiness | Graphify audit, 27/27 automated tests, portable E2E, SRS v1.0, Vercel/Node deployment |

---
## 20. UML DIAGRAM REQUIREMENTS

### 20.1 Use Case Diagram
```mermaid
flowchart LR
    Host["Host User"]
    Guest["Guest User"]
    Admin["Operator / Admin"]

    subgraph QS["Quick Sync System"]
        UC1["Create Pairing Room (QR & Code)"]
        UC2["Join Room via Code / QR"]
        UC3["Approve / Reject Guest"]
        UC4["Negotiate WebRTC P2P"]
        UC5["Send Files / Media / Text / Link"]
        UC6["Accept / Decline Incoming File"]
        UC7["Verify SHA-256 & Download"]
        UC8["Fallback to AES-256-GCM Relay"]
        UC9["Cancel / Retry Transfer"]
        UC10["View History & Settings / Wipe Data"]
        UC11["Inspect Health & Analytics Summary"]
    end

    Host --- UC1
    Host --- UC3
    Host --- UC4
    Host --- UC5
    Host --- UC6
    Host --- UC7
    Host --- UC8
    Host --- UC9
    Host --- UC10

    Guest --- UC2
    Guest --- UC4
    Guest --- UC5
    Guest --- UC6
    Guest --- UC7
    Guest --- UC8
    Guest --- UC9
    Guest --- UC10

    Admin --- UC11
```

### 20.2 Data Flow Diagrams

#### Level 0 — Context Diagram
```mermaid
flowchart LR
    Host["Host Browser"] <-->|"QR/Code, Approval, Control, DTLS Chunks"| QS(("Quick Sync<br/>System"))
    Guest["Guest Browser"] <-->|"Join Credential, Consent, DTLS Chunks"| QS
    QS -->|"Metadata Only"| IDB[("IndexedDB<br/>(quicksync_local_v1)")]
    QS <-->|"Optional Ciphertext Only"| Relay[("Ephemeral Relay<br/>(tmpdir / R2)")]
    Admin["Admin"] -->|"Bearer ANALYTICS_ADMIN_KEY"| QS
```

#### Level 1 — Functional DFD
```mermaid
flowchart TB
    Host["Host User"] --> P1["1.0 Room & Pairing<br/>Management"]
    Guest["Guest User"] --> P1
    P1 <--> D1[("D1: Rooms &<br/>Nonces (Memory/DO)")]

    P1 --> P2["2.0 Signalling &<br/>WebRTC Negotiation"]
    P2 <-->|"SDP / ICE / Approval"| Host
    P2 <-->|"SDP / ICE / Consent"| Guest

    P2 --> P3["3.0 QSYN v1 P2P<br/>Chunk Transfer"]
    P2 --> P4["4.0 AES-256-GCM<br/>Encrypted Relay"]
    P4 <--> D2[("D2: Ciphertext<br/>Blobs (tmpdir/R2)")]

    P3 --> P5["5.0 SHA-256 Verify<br/>& Delivery"]
    P4 --> P5
    P5 --> D3[("D3: IndexedDB<br/>(Metadata Only)")]
    P5 --> D4[("D4: Aggregate<br/>Analytics Store")]
```

### 20.3 Class Diagram
```mermaid
classDiagram
    class RoomManager {
        -rooms: Map~string, PairingRoom~
        -codeToRoomId: Map~string, string~
        +createRoom(deviceName, deviceType) RoomCreateResponse
        +joinRoom(params) Result
        +authenticatePeer(roomId, token) AuthResult
        +approveGuest(room, hostId, guestId) boolean
        +rejectGuest(room, hostId, guestId) RoomPeer
        +removePeer(roomId, peerId) Result
        +sweepExpired() number
    }

    class RelayStorage {
        -objects: Map~string, RelayObjectMeta~
        +reserve(roomId) RelayObjectMeta
        +writeEncryptedStream(id, maxBytes, stream) Promise~number~
        +createReadStream(id) ReadStreamResult
        +delete(id) boolean
        +deleteForRoom(roomId) void
        +sweepExpired() number
    }

    class AggregateAnalyticsStore {
        -metrics: AggregateMetrics
        +record(event, meta) void
        +getSummary() Summary
    }

    class SignallingClient {
        -ws: WebSocket
        -attempts: number
        +connect(payload) void
        +send(msg) boolean
        +disconnect() void
    }

    class WebRtcPeerManager {
        -pc: RTCPeerConnection
        -dc: RTCDataChannel
        -pendingCandidates: RTCIceCandidateInit[]
        +initiateOffer() Promise~void~
        +handleRemoteOffer(sdp) Promise~void~
        +handleRemoteAnswer(sdp) Promise~void~
        +handleRemoteIce(candidate) Promise~void~
        +sendControl(msg) boolean
        +sendChunkWithBackpressure(id, idx, payload, signal) Promise~void~
        +getStats() Promise~ConnectionStats~
        +close() void
    }

    class QuickSyncProvider {
        +startHostingSession() Promise~ActiveSession~
        +joinSession(params) Promise~boolean~
        +approveGuest(guestPeerId) void
        +rejectGuest(guestPeerId) void
        +sendFiles(files, overrideMethod) Promise~void~
        +sendText(text) Promise~boolean~
        +sendLink(url, title) Promise~boolean~
        +acceptIncomingTransfer(transferId) Promise~void~
        +cancelTransfer(transferId) void
        +retryTransfer(transferId) Promise~void~
    }

    QuickSyncProvider --> SignallingClient
    QuickSyncProvider --> WebRtcPeerManager
    RoomManager ..> RelayStorage : expires objects
    RoomManager ..> AggregateAnalyticsStore : records events
```

### 20.4 Activity Diagram
```mermaid
flowchart TD
    Start(["Start"]) --> Create["Host creates room (QR + 6-char code)"]
    Create --> Join{"Guest join method?"}
    Join -->|"QR deep-link"| VerifySecret["Validate pairingSecret & nonce"]
    VerifySecret --> Paired["Status: paired"]
    Join -->|"6-char code"| WaitApprove["Status: awaiting-approval"]
    WaitApprove --> HostDecision{"Host approves?"}
    HostDecision -->|"Decline"| Rejected["Close guest socket (4003)"] --> End(["End"])
    HostDecision -->|"Approve"| Paired

    Paired --> Negotiate["Negotiate WebRTC DataChannel (12s timeout)"]
    Negotiate --> P2PReady{"DataChannel open?"}
    P2PReady -->|"Yes"| OfferP2P["Send transfer:offer (P2P)"]
    P2PReady -->|"No"| EncryptRelay["Encrypt AES-256-GCM & upload ciphertext"] --> OfferRelay["Send transfer:offer (Relay + key/IV)"]

    OfferP2P --> RecvDecision{"Receiver accepts?"}
    OfferRelay --> RecvDecision
    RecvDecision -->|"Decline"| Cleanup["Cancel & delete relay blob if present"] --> End
    RecvDecision -->|"Accept"| Transfer["Transfer chunks (64KB) or download ciphertext"]
    Transfer --> Verify{"SHA-256 & size match?"}
    Verify -->|"No"| FailAck["Send transfer:ack(verified:false)"] --> End
    Verify -->|"Yes"| Deliver["Create Blob download, delete relay, log IDB metadata"] --> End
```

### 20.5 Sequence Diagram
```mermaid
sequenceDiagram
    actor H as Host Browser
    participant S as Signalling Server / DO
    participant R as Encrypted Relay (tmpdir / R2)
    actor G as Guest Browser

    H->>S: POST /api/rooms
    S-->>H: 201 { roomId, pairingCode, pairingSecret, sessionToken }
    H->>S: WS /ws/signal?roomId=... (room:join)
    S-->>H: room:joined (waiting)

    G->>S: POST /api/rooms/join { pairingCode }
    S-->>G: 200 { roomId, sessionToken, status: awaiting-approval }
    G->>S: WS /ws/signal?roomId=... (room:join)
    S-->>H: pairing:request (guest)
    H->>S: pairing:approve (guestPeerId)
    S-->>H: pairing:approved
    S-->>G: pairing:approved

    H->>S: webrtc:offer
    S-->>G: webrtc:offer
    G->>S: webrtc:answer
    S-->>H: webrtc:answer
    H<-->G: Direct DTLS RTCDataChannel (quicksync-v1)

    alt Direct P2P Transfer
        H->>G: transfer:offer (sha256, fileSize, totalChunks)
        G->>H: transfer:accept
        H->>G: 64 KB QSYN v1 binary frames
        H->>G: transfer:complete
        G->>G: Verify SHA-256 & build Blob URL
        G->>H: transfer:ack (verified: true)
    else Encrypted Cloud Relay Fallback
        H->>H: Encrypt file (AES-256-GCM + random 96-bit IV)
        H->>S: POST /api/relay/upload-token
        H->>R: PUT /api/relay/objects/:id (ciphertext)
        H->>G: transfer:offer (relay: objectId, keyB64, ivB64)
        G->>H: transfer:accept
        G->>S: POST /api/relay/download-token
        G->>R: GET /api/relay/objects/:id/download
        G->>G: Decrypt AES-256-GCM & verify SHA-256
        G->>R: DELETE /api/relay/objects/:id
        G->>H: transfer:ack (verified: true)
    end
```

### 20.6 Collaboration Diagram
```mermaid
flowchart LR
    H["Host: QuickSyncContext"] -->|"1: POST /api/rooms<br/>2: WS room:join"| S["Signalling: RoomManager / DO"]
    G["Guest: QuickSyncContext"] -->|"3: POST /api/rooms/join<br/>4: WS room:join"| S
    S -->|"5: pairing:request"| H
    H -->|"6: pairing:approve"| S
    S -->|"7: pairing:approved"| G
    H <-->|"8: SDP/ICE relay"| S
    S <-->|"9: SDP/ICE relay"| G
    H <-->|"10: QSYN v1 chunks + control"| G
    H -->|"11 (fallback): ciphertext PUT"| R["RelayStorage / R2"]
    R -->|"12 (fallback): ciphertext GET & DELETE"| G
    G -->|"13: metadata record"| DB[("IndexedDB")]
```

### 20.7 Entity-Relationship Diagram
```mermaid
erDiagram
    PAIRING_ROOM ||--|{ ROOM_PEER : contains
    PAIRING_ROOM ||--o{ RELAY_OBJECT_META : owns
    ROOM_PEER ||--o{ TRANSFER_ITEM : participates_in
    TRANSFER_ITEM ||--o{ CHUNK_FRAME : streams_p2p
    TRANSFER_ITEM ||--o| RELAY_OBJECT_META : uses_relay
    TRANSFER_ITEM ||--o| HISTORY_RECORD : logs_metadata
    ROOM_PEER ||--o| RECENT_DEVICE_RECORD : remembered_as

    PAIRING_ROOM {
        uuid roomId PK
        string pairingCode
        string pairingSecretHash
        number expiresAt
        string status
        uuid hostPeerId
    }
    ROOM_PEER {
        uuid peerId PK
        uuid roomId FK
        string deviceName
        string deviceType
        string role
        boolean approved
        string tokenHash
    }
    RELAY_OBJECT_META {
        uuid objectId PK
        uuid roomId FK
        number sizeBytes
        boolean uploaded
        number expiresAt
    }
    HISTORY_RECORD {
        uuid id PK
        string fileName
        string kind
        string direction
        number timestamp
        number sizeBytes
        string status
        string method
        boolean integrityVerified
    }
    RECENT_DEVICE_RECORD {
        string id PK
        string deviceName
        string deviceType
        number lastConnectedAt
        string lastMethod
    }
```

---

## 21. CONCLUSION

This Software Requirements Specification establishes a complete, traceable, IEEE-style engineering blueprint for **Quick Sync** derived directly from the verified production codebase. Every major software engineering dimension—from problem framing, scope, and privacy guarantees to exact binary framing offsets (`QSYN` v1), AES-256-GCM relay security, access control matrices, iterative SDLC, and full UML diagrams—is documented and aligned with automated verification (`npm run lint`, `npm run lint:workers`, `npm test` **27/27 passing**, and `npm run build` **clean**).

Quick Sync is engineered so that **direct browser-to-browser WebRTC transfer** remains the primary, zero-storage path, while the optional **encrypted cloud relay** and **Cloudflare Workers/R2** target provide scalable production resilience whenever network topologies demand it.
