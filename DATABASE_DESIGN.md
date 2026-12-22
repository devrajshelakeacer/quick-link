# Database & Storage Design — Quick Sync

Quick Sync follows a **zero-account, transient-state** storage model split between client-side IndexedDB (local device convenience) and ephemeral server memory/temp storage.

## 1. Client-Side Storage: IndexedDB (`quicksync_local_v1`)
Managed in `src/services/db.ts`.

### Object Store: `history` (keyPath: `id`)
Stores **metadata only** (maximum 200 recent records kept):
| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` (UUID) | Transfer identifier |
| `fileName` | `string` | Sanitized display name or link host |
| `kind` | `'file' \| 'text' \| 'link'` | Payload category |
| `direction` | `'sent' \| 'received'` | Transfer direction |
| `timestamp` | `number` | Completion epoch ms |
| `sizeBytes` | `number` | Payload byte length |
| `mimeType` | `string` | Sanitized MIME type |
| `status` | `TransferStatus` | Terminal status (`completed`, `failed`, `rejected`, `cancelled`) |
| `method` | `'webrtc-p2p' \| 'cloud-relay'` | Transport used |
| `peerName` | `string` | Remote device display name |
| `integrityVerified` | `boolean` | Result of SHA-256 comparison |
| `durationMs` | `number?` | Transfer elapsed duration |

> **Privacy Guarantee**: Actual file bytes, text snippets, and link URLs are NEVER written to IndexedDB or `localStorage`. Only session-scoped React memory holds un-downloaded received blobs/text until dismissed or refreshed.

### Object Store: `recent_devices` (keyPath: `id`)
- `id`: normalized `<deviceName>-<deviceType>`
- `deviceName`, `deviceType`, `lastConnectedAt`, `lastMethod` (capped at 10 entries)

### Object Store: `settings` (keyPath: `key`)
- Single key `'user_settings'` containing `{ deviceName, theme, transferPreference, notificationsEnabled }`.

### Auth Token Storage
- Session bearer tokens (`sessionToken`) and `pairingSecret` are stored strictly in **in-memory React state/refs**—never written to `localStorage` or `sessionStorage`.

## 2. Server-Side Ephemeral State
- **Express / `ws` (`server/rooms.ts`)**: `RoomManager` stores active pairing rooms in memory (`rooms`, `codeToRoomId`), hashes `pairingSecret` and `sessionToken` with SHA-256 before storage, tracks `usedNonces`, and purges expired rooms every 30s (`SESSION_TTL_SECONDS`, default `600s`; extended up to `1800s` upon active pairing approval).
- **Temporary Relay (`server/relay.ts`)**: Stores AES-256-GCM ciphertext blobs in `os.tmpdir()/quicksync-encrypted-relay/<uuid>.enc` with strict UUID validation and `path.resolve` confinement. Deleted immediately upon receiver `DELETE /api/relay/objects/:objectId`, host room closure, or `RELAY_TTL_SECONDS` expiry (`900s`).
- **Cloudflare Target (`workers/`)**: `RoomDurableObject` persists room JSON in `DurableObjectStorage` + schedules `alarm()` at `expiresAt`; `RELAY_BUCKET` stores ciphertext under `relay/<roomId>/<objectId>.enc`.
