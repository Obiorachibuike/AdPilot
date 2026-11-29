# AdPilot Cloud Deployment Guide & Launch Checklist

AdPilot uses a clean two-runtime cloud topology backed by a single managed PostgreSQL database (no mandatory Redis, Python, Celery, or RabbitMQ):

1. **Web & API Runtime**: Next.js 15 App Router deployed to **Vercel** (or any Node.js 20+ container host).
2. **Background Worker Runtime**: Long-running Node.js `pg-boss` + `FFmpeg` worker (`npm run worker`) deployed to **Render**, **Railway**, **Fly.io**, or AWS ECS.
3. **Database**: Managed PostgreSQL 15+ (**Neon**, **Supabase**, **AWS RDS**, or **Railway Postgres**).
4. **Media Storage**: **Cloudinary** or **S3-compatible** storage (`Cloudflare R2`, `AWS S3`, `Supabase Storage`).

---

## 1. Managed PostgreSQL Setup

1. Provision a PostgreSQL 15+ instance.
2. Copy the connection string into `DATABASE_URL` (pooled or direct) and `DIRECT_DATABASE_URL` (direct connection for DDL migrations).
3. Run schema migrations against the production database:

```bash
DATABASE_URL="postgresql://..." npm run db:migrate
```

*(Standard Prisma migrations are stored in `prisma/migrations/20261129000000_init/migration.sql` and can also be applied with `npx prisma migrate deploy`.)*

---

## 2. Deploying Web & API to Vercel

1. Import the GitHub repository (`Obiorachibuike/AdPilot`) in Vercel.
2. Framework Preset: **Next.js** (`vercel.json` automatically configures `npm run build`).
3. Configure required Environment Variables in Vercel Project Settings:
   - `DATABASE_URL` — Managed PostgreSQL URL
   - `APP_URL` — Public HTTPS URL (e.g. `https://adpilot.yourdomain.com`)
   - `SESSION_SECRET` — Minimum 32-byte cryptographic random string (`openssl rand -hex 32`)
   - `ENCRYPTION_KEY` — 64-hex-character (32-byte) AES-256-GCM master key (`openssl rand -hex 32`)
   - `ENABLE_SANDBOX_PROVIDERS="false"` — Keep `"false"` in production so only live OAuth accounts execute
   - `STORAGE_PROVIDER="cloudinary"` (or `"s3"`) + corresponding storage credentials from `.env.example`
   - `AGNES_API_KEY` (or configure dynamically in `/admin` after deployment)
   - `PAYSTACK_SECRET_KEY`, `PAYSTACK_WEBHOOK_SECRET`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_HASH`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
4. Deploy and verify `GET https://<your-domain>/api/health` returns `{"status":"ok","database":"connected"}`.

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
- [ ] PostgreSQL automated daily backups & SSL (`?sslmode=require`) enabled.
- [ ] `STORAGE_PROVIDER` set to `"cloudinary"` or `"s3"` so uploaded media persists across stateless web & worker instances.
- [ ] Dedicated worker (`npm run worker`) running with at least 1 replica and verified via `/admin` heartbeat.
- [ ] Primary AI provider (`Agnes AI`) API key set via `/admin` (AES-256-GCM encrypted) and `Test Connection` shows `HEALTHY`.
- [ ] OAuth redirect URIs registered in Meta, TikTok, Google/YouTube, LinkedIn, X, Pinterest, and Snapchat developer consoles.
- [ ] Paystack, Flutterwave, and/or Stripe live webhook secrets configured and tested.
- [ ] Organization spend caps (`maxDailyBudget`, `maxCampaignBudget`) and mandatory approval flags (`requireApprovalForOrganic`, `requireApprovalForPaid`) reviewed in `/dashboard/settings`.
