# Deployment & Secrets Setup Guide — Quick Sync

## 1. Which Secrets Are Actually Needed?

Quick Sync works **right out of the box** in AI Studio with built-in defaults and automatic in-memory key generation. You only need to fill external secrets when connecting third-party services or deploying to production.

| Variable | Recommended Value / Action | Required? |
|---|---|---|
| `ALLOWED_ORIGINS` | `https://ais-pre-ckdoku62em6eo6l2r3byc7-573364876408.asia-northeast1.run.app` (or leave blank — same-origin & `APP_URL` are auto-allowed) | Optional |
| `RELAY_SIGNING_SECRET` | Fresh 64-char hex secret (`openssl rand -hex 32`) — keeps relay tokens valid across server restarts | Recommended for production |
| `ANALYTICS_ADMIN_KEY` | Fresh 64-char hex secret — unlocks `GET /api/analytics/summary` (`Authorization: Bearer <key>`) | Optional |
| `MAX_RELAY_FILE_BYTES` | `104857600` (100 MB) — use `52428800` (50 MB) for stricter free-tier limits | Built-in default |
| `MAX_TOTAL_RELAY_BYTES` | `536870912` (512 MB) — global relay disk cap | Built-in default |
| `MAX_RELAY_OBJECTS_PER_ROOM` | `3` — active relay objects allowed per room | Built-in default |
| `RELAY_MAX_DOWNLOADS` | `1` — one-time download auto-delete threshold | Built-in default |
| `MAX_ACTIVE_ROOMS` | `500` — server room capacity cap (`503` when full) | Built-in default |
| `SESSION_TTL_SECONDS` | `600` (10 minutes) | Built-in default |
| `RELAY_TTL_SECONDS` | `900` (15 minutes) | Built-in default |
| `TURN_URLS` | From Cloudflare Calls TURN or Metered.ca (e.g. `turn:global.relay.metered.ca:80,turns:global.relay.metered.ca:443?transport=tcp`) | Optional (strict NATs) |
| `TURN_USERNAME` | Username provided by your TURN provider | Optional |
| `TURN_CREDENTIAL` | Password/credential provided by your TURN provider | Optional |
| `CLOUDFLARE_ACCOUNT_ID` | 32-char Account ID from Cloudflare Dashboard URL/sidebar | Cloudflare deploy only |
| `R2_BUCKET_NAME` | `quick-sync-relay` | Cloudflare deploy only |

## 2. Node.js / Container Deployment (`server.ts`)
1. Copy `.env.example` to `.env` and set `RELAY_SIGNING_SECRET` and (optionally) `ANALYTICS_ADMIN_KEY` and `TURN_*`.
2. Build frontend and server bundle:
   ```bash
   npm run build
   ```
3. Start production server behind HTTPS:
   ```bash
   NODE_ENV=production npm start
   ```

## 3. Cloudflare Free-Tier Deployment (`workers/`)
1. Sign up / log in at `https://dash.cloudflare.com`.
2. Create an R2 bucket named `quick-sync-relay`:
   ```bash
   npx wrangler r2 bucket create quick-sync-relay
   ```
3. Set Worker secrets:
   ```bash
   npx wrangler secret put RELAY_SIGNING_SECRET -c workers/wrangler.toml
   npx wrangler secret put ANALYTICS_ADMIN_KEY -c workers/wrangler.toml
   ```
   (Optionally also `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL`, and `ALLOWED_ORIGINS`.)
4. Deploy Worker (Durable Objects + R2):
   ```bash
   npx wrangler deploy -c workers/wrangler.toml
   ```
5. Deploy frontend static assets (`dist/`) to Cloudflare Pages or Workers Static Assets and route `/api/*` and `/ws/*` to the Worker.

## 4. Rollback
Keep the previous build artifact or Worker version tag (`npx wrangler deployments list`) and promote the prior stable deployment if a release check fails.
