# Privacy, Analytics, Test Plan & Troubleshooting

## Privacy (`PRIVACY.md`)
- No accounts, emails, phone numbers, or cookies required.
- Transfer history is saved exclusively in the user's browser IndexedDB (metadata only, never file contents or text snippets).
- Encrypted cloud relay stores ciphertext temporarily and deletes objects upon verified delivery or TTL expiry.
- Aggregate analytics (`POST /api/analytics/event`) record only event counters, transport split, failure codes, and completed byte/duration averages—never filenames, URLs, text contents, or IP addresses.

## Analytics Events
`app_opened`, `pairing_started`, `pairing_completed`, `transfer_started`, `transfer_completed`, `transfer_failed`, `transfer_cancelled`, `cloud_fallback_used`, `session_expired`.

## Test Plan
- **Executed Unit & Security Tests (`npm test`)**:
  - `tests/unit/validation.test.ts` — Pairing code normalization, path-traversal filename sanitization, MIME validation, URL scheme blocking (`javascript:`, `data:`), file size limits, formatting helpers.
  - `tests/unit/rooms-security.test.ts` — CSPRNG room creation, constant-time secret verification, unauthorized join rejection, nonce replay protection, explicit receiver approval enforcement, TTL expiry sweep, HMAC token tampering rejection.
  - `tests/unit/framing-crypto.test.ts` — `QSYN` v1 binary chunk encode/decode, corrupt frame rejection, AES-256-GCM encrypt/decrypt roundtrip, tampered ciphertext rejection, SHA-256 verification.
- **Recommended Manual / Cross-Browser Checks**:
  - Open two browser windows (desktop + mobile or normal + incognito), pair via QR or 6-character code, send text, link, and multi-file transfers, reject a transfer, cancel mid-transfer, verify SHA-256 download match.
