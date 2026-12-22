# Product & Privacy-Conscious Analytics — Quick Sync

Quick Sync collects strictly **non-identifying, aggregate operational metrics**. No user accounts, IP addresses, device fingerprints, filenames, file contents, URLs, or text messages are ever logged or transmitted.

## 1. Tracked Events (`POST /api/analytics/event`)
Allowed enum values enforced in `packages/shared/protocol.ts`:
- `app_opened`: Initial SPA boot.
- `pairing_started`: Host creates a new pairing room.
- `pairing_completed`: Guest joins via valid QR secret or explicit host approval.
- `transfer_started`: File transfer initiated (`method`, bounded `sizeBytes`).
- `transfer_completed`: SHA-256 verified transfer finished (`method`, bounded `sizeBytes`, `durationMs`).
- `transfer_failed`: Transfer failed (`errorCode`).
- `transfer_cancelled`: Transfer aborted by either peer.
- `cloud_fallback_used`: Encrypted cloud relay upload token issued.
- `session_expired`: Pairing room expired via TTL sweep.

## 2. Aggregate Summary Access (`GET /api/analytics/summary`)
- **Disabled by default**: Returns `403 UNAUTHORIZED` when `ANALYTICS_ADMIN_KEY` is unset.
- **Admin-only Bearer auth**: Uses constant-time equality (`crypto.timingSafeEqual`) against `process.env.ANALYTICS_ADMIN_KEY`.
- Returns aggregate counts, pairing/transfer success rates, average file size, average duration, transport split (`webrtcP2P` vs `cloudRelay`), and failure counts by `ErrorCode`.
