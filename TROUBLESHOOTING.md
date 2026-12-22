# Troubleshooting Guide — Quick Sync

## Pairing Code Not Working / "No active pairing session matches that code"
- Codes exclude `0`, `O`, `1`, and `I` to avoid typos and expire after `SESSION_TTL_SECONDS` (default 10 minutes).
- Click **Refresh** on the host `/pair` screen to issue a fresh room ticket.
- If running multiple backend server replicas behind a load balancer without sticky sessions, use Cloudflare Workers (`RoomDurableObject`) so each room routes consistently by `roomId` / directory.

## WebRTC Stuck in `connecting` or Falling Back to Cloud Relay
- Corporate firewalls, university Wi-Fi, or symmetric NATs frequently block UDP hole-punching when only public STUN servers are available.
- Quick Sync automatically falls back to client-side **AES-256-GCM Encrypted Cloud Relay** after 12 seconds.
- For direct TURN relaying on strict networks, configure `TURN_URLS`, `TURN_USERNAME`, and `TURN_CREDENTIAL` in environment secrets.

## `413 Payload Too Large` on Cloud Relay
- Cloud Relay enforces `MAX_RELAY_FILE_BYTES` (default `104857600` = 100 MB, capped at 500 MB). AES-GCM authentication tags + JSON transport framing add a small overhead (~16 bytes + HTTP framing), so files right at the limit may exceed `maxRelayFileBytes`. Keep direct WebRTC P2P enabled for oversized files when possible.

## Cross-Origin Request Denied (`403 UNAUTHORIZED`)
- If hosting the frontend on a different domain than the backend/Worker API, set `ALLOWED_ORIGINS` (comma-separated exact origins, e.g. `https://app.example.com,https://sync.example.com`).

## PWA Install Prompt Not Appearing
- Chromium requires HTTPS (or `localhost`), a valid `manifest.webmanifest`, PNG icons (`192x192` and `512x512`), and a registered Service Worker (`dist/sw.js` or dev SW). iOS Safari installs via **Share -> Add to Home Screen**.
