# AdPilot Cloud Deployment Guide & Launch Checklist

AdPilot uses a clean two-runtime cloud topology backed by a single managed PostgreSQL database (no mandatory Redis, Python, Celery, or RabbitMQ):

1. **Web & API Runtime**: Next.js 15 App Router deployed to **Vercel** (or any Node.js 20+ container host).
2. **Background Worker Runtime**: Long-running Node.js `pg-boss` + `FFmpeg` worker (`npm run worker`) deployed to **Render**, **Railway**, **Fly.io**, or AWS ECS.
3. **Database**: Managed PostgreSQL 15+ (**Neon**, **Supabase**, **AWS RDS**, or **Railway Postgres**).
4. **Media Storage**: **Cloudinary** or **S3-compatible** storage (`Cloudflare R2`, `AWS S3`, `Supabase Storage`).

---

## 1. Managed PostgreSQL Setup

1. Provision a PostgreSQL 15+ instance and enable automated backups before production schema changes.
2. Configure `DATABASE_URL` as the runtime connection string. Set `DIRECT_DATABASE_URL` to a direct, non-pooled PostgreSQL URL for DDL migrations when the provider supplies one. Prisma also recognizes Vercel Postgres's `PRISMA_DATABASE_URL` and uses it for migrations when `DIRECT_DATABASE_URL` is not set; `DATABASE_URL` is the final fallback.
3. The committed Prisma migration history is under `prisma/migrations/`. The initial migration creates the `public."User"` table, its unique email index, and the authentication relationships. It is additive; do not reset a production database or edit `_prisma_migrations` manually.
4. For a controlled/manual deployment, inspect and apply migrations, then verify status and generate the matching client:

```bash
npm run db:migrate:status
npm run db:migrate
npm run db:migrate:status
npm run db:generate
```

`npm run db:migrate` invokes Prisma's `migrate deploy`; it does not issue hand-written SQL, `db push`, or `migrate reset`.

---

## 2. Deploying Web & API to Vercel

1. Import the GitHub repository (`Obiorachibuike/AdPilot`) in Vercel.
2. Keep the **Next.js** framework preset. `vercel.json` runs `npm run vercel:build`, which applies committed migrations during a Production build, checks migration status, confirms `public."User"` exists through the runtime URL, generates Prisma Client, and then builds Next.js. Migration work happens once in the deployment build—not in each application instance. Prisma's PostgreSQL advisory lock serializes concurrent migration attempts targeting the same database.
3. Configure and verify environment variables in Vercel Project Settings without printing their values:
   - `DATABASE_URL` — the runtime PostgreSQL URL for that Vercel environment; required in Production.
   - `DIRECT_DATABASE_URL` — optional direct migration URL. If omitted, the build uses `PRISMA_DATABASE_URL` (provided by some Vercel PostgreSQL integrations), then falls back to `DATABASE_URL`.
   - `APP_URL` — public HTTPS URL.
   - `SESSION_SECRET` — minimum 32-byte cryptographic random string (`openssl rand -hex 32`).
   - `ENCRYPTION_KEY` — 64-hex-character (32-byte) AES-256-GCM master key (`openssl rand -hex 32`).
   - `ENABLE_SANDBOX_PROVIDERS="false"` — keep `"false"` in Production so only live OAuth accounts execute.
   - `STORAGE_PROVIDER="cloudinary"` (or `"s3"`) plus the corresponding storage credentials from `.env.example`.
   - `AGNES_API_KEY` (or configure dynamically in `/admin` after deployment), plus any required payment and OAuth credentials.
4. Set Production and Preview database variables to the intended database for each environment. Preview deployments must not share a writable production database. Preview migrations are skipped by default; set `VERCEL_MIGRATE_PREVIEW="true"` only after `DATABASE_URL` and the direct migration URL are configured for an isolated Preview database.
5. Verify `GET https://<your-domain>/api/health` returns `{"status":"ok","database":"connected"}` and check Vercel build output for a successful `migrate deploy` and final `migrate status`. Migration failures stop the deployment and are logged as `DATABASE_MIGRATION_ERROR` with a reference ID.

---

## 3. Deploying the Dedicated Background Worker (Render / Railway / Fly.io)

Because serverless HTTP functions time out on long video encodes and cannot run continuous UTC schedule polling, run `src/worker/index.ts` as a persistent background worker:

- **Build Command**: `npm ci && npm run db:generate`
- **Start Command**: `npm run worker`
- **Environment Variables**: Share the exact same `DATABASE_URL`, `ENCRYPTION_KEY`, `STORAGE_PROVIDER`, OAuth client credentials, and AI keys as the web app.
- **Health Verification**: Within 10 seconds of boot, `/admin` displays the live `worker.heartbeat` timestamp and all 14 active `pg-boss` queues.

---

## 4. Registering Payment Webhooks

Configure your payment provider dashboards to point to AdPilot's signature-verified webhook endpoints:

- **Paystack**: `https://<your-domain>/api/webhooks/paystack` (verifies `x-paystack-signature` HMAC-SHA512)
- **Flutterwave**: `https://<your-domain>/api/webhooks/flutterwave` (verifies `verif-hash` timing-safe digest)
- **Stripe**: `https://<your-domain>/api/webhooks/stripe` (verifies `stripe-signature` timestamped HMAC-SHA256)

---

## 5. Production Launch Checklist

- [ ] `ENCRYPTION_KEY` (64 hex chars) and `SESSION_SECRET` generated uniquely for production and backed up in a secret manager.
- [ ] `ENABLE_SANDBOX_PROVIDERS` set to `"false"` in production environment variables.
- [ ] PostgreSQL automated daily backups & SSL (`?sslmode=require`) enabled; Production and Preview `DATABASE_URL` targets are verified and isolated.
- [ ] A direct `DIRECT_DATABASE_URL` (or provider `PRISMA_DATABASE_URL`) targets the same database and `public` schema as the matching runtime URL.
- [ ] Production deployment output shows Prisma migrations applied and `migrate status` up to date.
- [ ] `STORAGE_PROVIDER` set to `"cloudinary"` or `"s3"` so uploaded media persists across stateless web & worker instances.
- [ ] Dedicated worker (`npm run worker`) running with at least 1 replica and verified via `/admin` heartbeat.
- [ ] Primary AI provider (`Agnes AI`) API key set via `/admin` (AES-256-GCM encrypted) and `Test Connection` shows `HEALTHY`.
- [ ] OAuth redirect URIs registered in Meta, TikTok, Google/YouTube, LinkedIn, X, Pinterest, and Snapchat developer consoles.
- [ ] Paystack, Flutterwave, and/or Stripe live webhook secrets configured and tested.
- [ ] Organization spend caps (`maxDailyBudget`, `maxCampaignBudget`) and mandatory approval flags (`requireApprovalForOrganic`, `requireApprovalForPaid`) reviewed in `/dashboard/settings`.
