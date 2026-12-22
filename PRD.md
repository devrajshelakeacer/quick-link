# Product Requirements Document (PRD) — Quick Sync

## 1. Problem Statement
Moving a file, link, or clipboard note from a phone to a laptop (or between two unaffiliated computers) still requires messaging yourself, emailing attachments, plugging in cables, or installing ecosystem-locked native apps.

## 2. Target Users
- Cross-platform users moving photos/documents between Android/iOS phones and Windows/macOS/Linux browsers.
- Guests and temporary collaborators sharing files on borrowed or locked-down workstations where native app installation is restricted.

## 3. Core Functional Requirements
| ID | Requirement | Status |
| --- | --- | --- |
| FR-1 | Temporary room creation with CSPRNG 6-character pairing code & QR pairing ticket | Implemented & Verified |
| FR-2 | Explicit host approval prompt for code-only joins; instant verified secret match for QR scans | Implemented & Verified |
| FR-3 | Direct WebRTC `RTCDataChannel` chunked binary file transfer with backpressure | Implemented & Verified |
| FR-4 | Client-side AES-256-GCM encrypted Cloud Relay fallback when P2P is unavailable or forced | Implemented & Verified |
| FR-5 | Explicit receiver Accept/Decline gate before receiving file bytes | Implemented & Verified |
| FR-6 | End-to-end SHA-256 verification before marking any transfer verified/complete | Implemented & Verified |
| FR-7 | Cancel in-flight/pending transfers from either peer | Implemented & Verified |
| FR-8 | Plain text & validated `http:`/`https:` link transfer with safe external link modal | Implemented & Verified |
| FR-9 | Local metadata-only IndexedDB history, recent devices, and user preferences | Implemented & Verified |
| FR-10 | Installable PWA (Manifest, icons, Service Worker) & responsive mobile/desktop UI | Implemented & Verified |

## 4. Non-Functional Requirements
- **Security**: No hardcoded secrets, CSPRNG room credentials, constant-time token comparison, HMAC-signed upload/download URLs, origin allowlist, rate limiting, strict path confinement.
- **Privacy**: Local history stores metadata only (`fileName`, `sizeBytes`, `status`, `method`, timestamps)—never file payloads, text bodies, or shared URLs.
- **Performance**: Streaming 64 KB binary `QSYN` v1 chunks bounded by `MAX_BUFFERED_AMOUNT` (1 MB) backpressure.
