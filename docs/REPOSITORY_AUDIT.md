# AdPilot → AdLoom repository audit and Phase 0 record

**Audit date:** 2026-12-13 (UTC)
**Repository:** `Obiorachibuike/AdPilot`
**Base inspected:** `eb76b7bbc988307744d659df8277e5c1c234ba23`
**Working branch:** `arena/506ab21e-adpilot` (Arena-assigned; the branch is fixed for this session)

## Executive summary

The checkout is a substantial AdPilot advertising and publishing application, not yet the AdLoom creative operating system described in the product brief. It has a Next.js 15 / React 19 application, TypeScript, Prisma 7, PostgreSQL, a persistent `pg-boss` worker, 48 Prisma models, account/organization authorization, text-ad generation, social/paid-ad adapter code, media utilities, billing code, and automated tests.

The source tree does **not** establish that a production database is reachable or that any external provider account is approved/configured. No production credentials were supplied or used. Live AI, OAuth, publishing, advertising, billing, storage, model licensing, and provider pricing were therefore not certified during this audit.

The requested `public."User"` production failure cannot be confirmed from source code alone. The committed initial migration creates that table, and the production Vercel build already applies migrations and checks the runtime database for `public."User"`; neither check is a substitute for inspecting the actual production database and migration ledger.

## Repository evidence

### Existing foundation to preserve

- **Authentication and tenancy:** database-backed opaque sessions, scrypt password hashes, cookie/Bearer auth, organizations, workspaces, clients, brands, membership roles, and request-scoped organization authorization. Registration provisions an organization/workspace/brand/subscription transactionally.
- **Database:** `prisma/schema.prisma` contains 48 models and the checked-in initial migration creates 48 corresponding tables. `User`, `Organization`, `OrganizationMember`, `Workspace`, `Brand`, `Campaign`, `ContentPost`, `MediaAsset`, billing, provider, and audit models are present.
- **AI text/ad work:** dynamic AI provider/model records and an admin console exist. The implemented generation workflow is ad copy, hooks, scripts/storyboards, adaptation, and optimization—not a general image/video/audio/3D model gateway.
- **Media:** Sharp-based image composition/transformation and FFmpeg-based video processing/storyboard rendering exist. The storyboard renderer creates branded still-frame sequences; it is not text-to-video model generation.
- **Publishing and advertising:** separate organic and paid provider abstractions, per-platform outcomes, scheduling, approval snapshots, budget controls, emergency pause, connection records, and sandbox paths exist in code. Sandbox execution is not live platform publishing. No server-side social or paid OAuth callback/token-exchange routes exist, so live account linking is not operational.
- **Worker:** 14 named pg-boss queues are registered. Some handlers are operational code paths; others are stubs or do not yet synchronize the external service they describe. Specifically, campaign validation is a no-op, analytics sync currently sends a notification rather than fetching platform metrics, and billing processing is a placeholder.
- **Billing and analytics:** plan/subscription, payment transaction/webhook, usage, performance metric, and export models/services exist. Their presence is not proof of a live payment or reporting integration.
- **Deployment:** `vercel.json` uses `npm run vercel:build`; the app and dedicated worker share PostgreSQL; the architecture does not require Redis.

### Gaps against the AdLoom brief

There is no complete, shared generation-job/provider gateway, and no implemented ComfyUI integration, AI image/video/audio generation, audio editing, 3D/VFX rendering, long-form-to-short-form repurposing pipeline, product-reference accuracy system, MCP/API-key developer platform, or complete creative-agent orchestration. Social and paid-ad OAuth callback/token-exchange routes are also missing; the API now fails closed for live account linking instead of returning a dead-end authorization URL. Several modules in the requested navigation do not yet exist as distinct studios. Existing plan seed prices also differ from the proposed launch prices; those values should be addressed in the billing phase rather than represented as already configured.

Fuobe, Vork, WhisperX, PySceneDetect, Auto-Editor, Remotion, and other candidate projects were not adopted in this phase. Their current architecture, maintenance, model/resource licensing, and commercial-hosting terms must be checked before any implementation or redistribution claim.

## `public.User` / migration investigation

- `prisma/migrations/20261129000000_init/migration.sql` starts with `CREATE TABLE "User"` and includes the associated primary key and unique email index. With Prisma's PostgreSQL default schema, this is the `public` table checked by the Vercel build preflight.
- `scripts/vercel-build.mjs` runs `prisma migrate deploy`, checks `prisma migrate status`, then queries PostgreSQL's catalog for `public."User"` through the runtime `DATABASE_URL`. A missing table stops the build; the script does not reset the database or attempt a destructive repair.
- If `_prisma_migrations` incorrectly records the initial migration as applied while the table is absent, `migrate deploy` will not recreate it. This needs an explicit, reviewed recovery migration after backup and inspection; do not reset production or manually edit migration history.
- **Production verification is outstanding:** no production `DATABASE_URL` or direct URL was provided. Do not infer that the production table exists just because the migration file contains `CREATE TABLE`.
- In this sandbox, Prisma 7.10.1 could not download its schema-engine binary from `binaries.prisma.sh` (the host is not available to this environment). Consequently `npm run db:migrate`, `npm run db:migrate:status`, and `prisma validate` could not be run here. To validate the SQL without touching production, the committed migration SQL was applied to a disposable local PostgreSQL instance: it created 48 tables, including `public."User"`. That is a local SQL smoke test, **not** proof of production migration state or a successful Prisma migration-engine run.
- `npm run vercel:build` was not run against any production target. Production and Preview databases must remain isolated.

### Safe production check

From an authorized read-only production connection, verify the runtime and direct migration URLs refer to the same database/schema, then inspect:

```sql
SELECT current_database(), current_schema(), to_regclass('public."User"') AS user_table;
```

Also inspect Prisma migration status using the configured production URL. If the table is absent, stop deployment, take/verify a backup, inspect the migration ledger and existing relations, and prepare an additive repair migration. Never run `migrate reset` or manually rewrite `_prisma_migrations` to make the check pass.

## Phase 0 changes made

1. **Closed public super-admin escalation:** public sign-ups now always receive `systemRole="USER"`. First-user status no longer grants global administrator access. A new `npm run admin:promote-superadmin -- <email> --confirm-production` command performs an explicit, audited role change for an existing account; the confirmation flag is required in every environment.
2. **Removed unsafe demo behaviors:** the demo seed is disabled by default, requires `ALLOW_DEMO_SEED=true` plus local-only `SEED_OWNER_KEY` / `SEED_EDITOR_KEY` values, and is rejected in production. The login page no longer includes buttons or bundled default passwords. Seeded campaign data is draft with zero spend; the seed no longer inserts fabricated platform analytics, verified attribution, or a successful published campaign/post.
3. **Made credential encryption fail closed:** `ENCRYPTION_KEY` is required and length-checked in production. The known development fallback cannot encrypt credentials when `NODE_ENV=production`. Environment diagnostics identify missing/invalid auth and encryption configuration without returning secret values.
4. **Made media-storage selection explicit:** unsupported drivers, incomplete Cloudinary/S3 configuration, local storage in production, invalid production S3 URLs, and provider failures return stable errors. Cloud/S3 uploads have bounded timeouts and do not silently fall back to local disk.
5. **Reconciled configuration names and validation:** deployment docs and CI now use the names actually read by this code (`AUTH_SECRET`, `STORAGE_DRIVER`, `AGNES_AI_API_KEY`, `AGNES_AI_API_URL`, `NEXT_PUBLIC_APP_URL`). Production requires a public HTTPS app URL, stable encryption, and persistent media storage; configured S3 endpoints/public bases are checked for safe HTTPS URLs. The health endpoint returns a degraded status (HTTP 503 in production) with `ENV_CONFIGURATION_ERROR`, a reference ID, recovery guidance, and safe structured logs when runtime configuration is invalid; it reports issue/warning counts without exposing secret values. The CI integration server uses development mode because the test storage backend is intentionally local.
6. **Disabled incomplete live OAuth linking:** social and paid adapters no longer return dead-end authorization URLs, and social responses no longer expose a PKCE verifier. When provider credentials are present but no callback/token exchange exists, the API returns `OAUTH_CALLBACK_UNAVAILABLE`; the UI no longer shows a dead-end live OAuth control, gates sandbox controls on the server flag, and verifies sandbox responses before claiming success.
7. **Added this audit record** and updated setup guidance to distinguish local sandbox fixtures from real production outcomes.

No schema change was required for Phase 0, so no Prisma migration was added.

## Verification record

After the Phase 0 changes:

- `npm ci --no-audit --no-fund` — passed.
- `npm run db:generate` — passed (Prisma Client 7.10.1 generated).
- `npm run typecheck` — passed.
- `npm run lint` — passed.
- `npx vitest run tests/unit` — passed: 40 tests across 8 files, including health readiness, runtime configuration, storage fail-closed behavior, OAuth-availability fail-closed behavior, encryption, and demo-seed policy.
- `npm test` — passed: 50 tests across 10 files, including registration, tenant/publishing/campaign workflows, and the unit coverage above.
- `npm run test:e2e` — passed: 2 browser journeys after removing credential-prefill controls and asserting truthful platform availability.
- `npm run build` — passed with production-configured build output.
- `git diff --check` — passed after final review.

- Prisma migration engine/status and live third-party integrations — not verified in this sandbox for the reasons above.

## Phase boundary

This record and the code changes complete repository audit and targeted Phase 0 hardening only. They do not represent a completed AdLoom platform, an operational live provider, or a production database fix. Continue with the additive shared-job/data foundation and provider gateway as separately reviewable phases, retaining existing auth, tenancy, publishing, billing, storage, and worker behavior.
