# Transfer Protocol — Quick Sync (`QSYN` v1)

## Control Messages (JSON)
Sent over `RTCDataChannel` when open, or relayed via WebSocket `control:relay` wrapped inside an `e2ee:envelope` (encrypted with an ephemeral ECDH P-256 + AES-256-GCM shared key):
- `e2ee:pubkey` — Ephemeral ECDH P-256 JWK public key exchanged upon pairing.
- `e2ee:envelope` — AES-256-GCM encrypted wrapper (`{ iv, ct }`) protecting fallback control messages, relay decryption keys, text, and links from the signalling server.
- `transfer:offer` — File metadata (`transferId`, `fileName`, `fileSize`, `mimeType`, `totalChunks`, `sha256`, `method`). For `cloud-relay`, files are **not** uploaded until accepted.
- `transfer:accept` / `transfer:reject` / `transfer:cancel` — Explicit recipient consent and cancellation.
- `transfer:complete` — Sent after final P2P chunk (or after `cloud-relay` upload completes) with full SHA-256 digest, byte count, and optional `relay` metadata (`objectId`, `keyB64`, `ivB64`, `encryptedSize`).
- `transfer:ack` — Sent by receiver only after SHA-256 digest matches received bytes.
- `text:message` — Plain text snippet with byte size and SHA-256 digest.
- `link:message` — Validated `http:`/`https:` URL with optional title.

## Binary Chunk Frame Layout (46-byte Header)
| Offset | Length | Field | Description |
|---|---|---|---|
| `0` | 4 | Magic | ASCII `"QSYN"` |
| `4` | 1 | Version | `1` |
| `5` | 1 | Frame Type | `1` (file data chunk) |
| `6` | 36 | Transfer ID | ASCII UUIDv4 |
| `42` | 4 | Chunk Index | `uint32` big-endian |
| `46` | N | Payload | Raw file bytes (up to 64 KB) |

## Backpressure & Reliability
- Senders slice files via `File.slice()` in 64 KB chunks.
- Bounded buffering pauses sends when `RTCDataChannel.bufferedAmount > 1 MB` and resumes on `bufferedamountlow` (`256 KB`).
- Receivers never report `completed` until the assembled payload matches both `fileSize` and `sha256`.
