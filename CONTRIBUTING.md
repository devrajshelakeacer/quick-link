# Contributing to Quick Sync

## Local Development Setup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start development server on port `3000`:
   ```bash
   npm run dev
   ```
3. (Optional) Copy `.env.example` to `.env` if configuring TURN or `ANALYTICS_ADMIN_KEY`. Never commit `.env` or real secrets.

## Verification Checklist Before Opening a PR
Run all checks cleanly from the repository root:
```bash
npm run lint
npm run lint:workers
npm test
npm run build
npm run test:e2e
```

## Coding Standards
- **Strict TypeScript**: Avoid `any` unless interfacing with untyped external callbacks; validate untrusted payloads at module boundaries (`packages/shared/validation.ts`).
- **Zero-Trust Transfers**: Never execute received HTML/SVG/Markdown; sanitize filenames and MIME types; keep external link opening gated behind confirmation.
- **No Unapproved Secrets**: Never hardcode credentials, tokens, or keys in source files or tests.
- **Architecture Separation**: Keep protocol changes synchronized across `packages/shared/`, `server/app.ts`, and `workers/`.
