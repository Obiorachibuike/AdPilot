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

### Production account bootstrap and demo data safety

`npm run db:seed` creates clearly marked sandbox accounts and local demonstration content. It requires `ALLOW_DEMO_SEED=true`, which must only be set for an isolated local/CI database, and is always blocked when `NODE_ENV=production`. Do not seed demo data into a live tenant database. It no longer inserts fabricated platform metrics or verified attribution events.

Public registration always creates a regular `USER` account and an organization `OWNER`; it never grants global `SUPER_ADMIN`. To establish the first production administrator:

1. Register the intended administrator using the normal sign-up flow.
2. From a trusted operator environment with the production database URL, run the explicit role-change command:

```bash
NODE_ENV=production DATABASE_URL="$PRODUCTION_DATABASE_URL" \
  npm run admin:promote-superadmin -- admin@example.com --confirm-production
```

The command verifies the account exists, writes the role change and an audit-log record in one transaction, and requires `--confirm-production` in every environment to prevent accidental role changes. Do not expose the database URL in shell logs or chat. This operation does not modify other users or organizations.

---

## 2. Deploying Web & API to Vercel

1. Import the GitHub repository (`Obiorachibuike/AdPilot`) in Vercel.
2. Keep the **Next.js** framework preset. `vercel.json` runs `npm run vercel:build`, which applies committed migrations during a Production build, checks migration status, confirms `public."User"` exists through the runtime URL, generates Prisma Client, and then builds Next.js. Migration work happens once in the deployment build—not in each application instance. Prisma's PostgreSQL advisory lock serializes concurrent migration attempts targeting the same database.
3. Configure and verify environment variables in Vercel Project Settings without printing their values:
   - `DATABASE_URL` — the runtime PostgreSQL URL for that Vercel environment; required in Production.
   - `DIRECT_DATABASE_URL` — optional direct migration URL. If omitted, the build uses `PRISMA_DATABASE_URL` (provided by some Vercel PostgreSQL integrations), then falls back to `DATABASE_URL`.
   - `NEXT_PUBLIC_APP_URL` — public HTTPS URL used for billing redirects and public URL construction; live social and paid-ad OAuth callbacks are not implemented in this checkout.
   - `AUTH_SECRET` — minimum 32-byte cryptographic random string (`openssl rand -hex 32`).
   - `ENCRYPTION_KEY` — stable 64-hex-character (32-byte) AES-256-GCM master key (`openssl rand -hex 32`). Preserve it for as long as any encrypted provider or OAuth credentials exist; rotate only with a re-encryption procedure.
   - `ENABLE_SANDBOX_PROVIDERS="false"` — keep `"false"` in Production; sandbox records are disabled there, and live linking remains unavailable until the missing OAuth callback and token-exchange flow is implemented.
   - `STORAGE_DRIVER="cloudinary"` or `"s3"` plus the corresponding credentials from `.env.example`. `local` storage is development-only; uploads never silently fall back to it when a provider is misconfigured.
   - `AGNES_AI_API_KEY` and, if needed, `AGNES_AI_API_URL` (or configure an actually supported provider dynamically in `/admin` after deployment), plus required payment and OAuth credentials.
4. Set Production and Preview database variables to the intended database for each environment. Preview deployments must not share a writable production database. Preview migrations are skipped by default; set `VERCEL_MIGRATE_PREVIEW="true"` only after `DATABASE_URL` and the direct migration URL are configured for an isolated Preview database.
5. Verify `GET https://<your-domain>/api/health` returns a healthy response whose `checks.database` is `"connected"`; review `status`, environment issues, and storage configuration before enabling uploads. Check Vercel build output for successful `migrate deploy` and final `migrate status`. Migration failures stop the deployment and are logged as `DATABASE_MIGRATION_ERROR` with a reference ID. The build also verifies `public."User"`; if the migration ledger says the initial migration is applied but that table is absent, deployment fails closed and requires a reviewed manual recovery—never reset the database.

---

## 3. Deploying the Dedicated Background Worker (Render / Railway / Fly.io)

Because serverless HTTP functions time out on long video encodes and cannot run continuous UTC schedule polling, run `src/worker/index.ts` as a persistent background worker:

- **Build Command**: `npm ci && npm run db:generate`
- **Start Command**: `npm run worker`
- **Environment Variables**: Share the exact same `DATABASE_URL`, `ENCRYPTION_KEY`, `STORAGE_DRIVER`, persistent-storage credentials, OAuth client credentials, and AI keys as the web app.
- **Health Verification**: Within 10 seconds of boot, `/admin` displays the live `worker.heartbeat` timestamp and all 14 active `pg-boss` queues.

---

## 4. Registering Payment Webhooks

Configure your payment provider dashboards to point to AdPilot's signature-verified webhook endpoints:

- **Paystack**: `https://<your-domain>/api/webhooks/paystack` (verifies `x-paystack-signature` HMAC-SHA512)
- **Flutterwave**: `https://<your-domain>/api/webhooks/flutterwave` (verifies `verif-hash` timing-safe digest)
- **Stripe**: `https://<your-domain>/api/webhooks/stripe` (verifies `stripe-signature` timestamped HMAC-SHA256)

---

## 5. Production Launch Checklist

- [ ] `ENCRYPTION_KEY` (64 hex chars) and `AUTH_SECRET` (32+ random characters) generated uniquely for production and stored in a secret manager; the encryption key is backed up and never rotated without re-encrypting stored credentials.
- [ ] `ENABLE_SANDBOX_PROVIDERS` set to `"false"` in production environment variables.
- [ ] PostgreSQL automated daily backups & SSL (`?sslmode=require`) enabled; Production and Preview `DATABASE_URL` targets are verified and isolated.
- [ ] A direct `DIRECT_DATABASE_URL` (or provider `PRISMA_DATABASE_URL`) targets the same database and `public` schema as the matching runtime URL.
- [ ] Production deployment output shows Prisma migrations applied and `migrate status` up to date.
- [ ] `STORAGE_DRIVER` set to `"cloudinary"` or `"s3"` with credentials so uploaded media persists across stateless web & worker instances; Production health checks report local or incomplete storage as a configuration issue.
- [ ] Dedicated worker (`npm run worker`) running with at least 1 replica and verified via `/admin` heartbeat.
- [ ] Primary AI provider (`Agnes AI`) API key set via `/admin` (AES-256-GCM encrypted) and `Test Connection` shows `HEALTHY`.
- [ ] Before enabling live social or paid-ad connections, implement and verify the missing provider-specific OAuth callback, state/PKCE validation, code exchange, and token persistence. This checkout intentionally fails live linking with `OAUTH_CALLBACK_UNAVAILABLE`; do not register the adapter-declared paths as working production callbacks yet.
- [ ] Paystack, Flutterwave, and/or Stripe live webhook secrets configured and tested.
- [ ] Organization spend caps (`maxDailyBudget`, `maxCampaignBudget`) and mandatory approval flags (`requireApprovalForOrganic`, `requireApprovalForPaid`) reviewed in `/dashboard/settings`.
