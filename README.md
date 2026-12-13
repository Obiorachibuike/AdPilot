# AdPilot

> **"Create ads. Post everywhere. Grow effortlessly."**

AdPilot is an AI-assisted advertising creation, multichannel publishing, and paid campaign management application built with **Next.js 15 App Router**, **React 19**, **TypeScript (strict)**, **Tailwind CSS**, **PostgreSQL**, **Prisma 7**, **pg-boss**, **Sharp**, and **FFmpeg**. Provider and platform adapters require real credentials and account approval before they can operate live.

---

## Core Capabilities

1. **AI Ad Creation Engine (`/dashboard/create-ad`)**
   - Generate grounded, truthful multi-variation ad packages (headlines, primary copy, descriptions, CTAs, opening hooks, hashtags, visual concepts, and multi-scene short-form video storyboards) from a product name, description, SSRF-protected website URL, promotional offer, or plain instruction across 14 advertising categories.
   - Orchestrated through **Agnes AI** as primary provider with dynamic admin-managed fallback routing to **OpenAI**, **Hugging Face**, or any OpenAI-compatible gateway. Never fabricates product claims, testimonials, or pricing.


2. **Existing Ad Upload & Publishing Preparation (`/dashboard/existing-ads`)**
   - Upload finished images (`JPG`, `JPEG`, `PNG`, `WebP`, `GIF`) and videos (`MP4`, `MOV`) verified via binary magic bytes, then prepare and schedule posts without requiring AI generation. Real-world publishing is unavailable until live OAuth account linking is completed; only explicitly marked sandbox outcomes are testable here.
   - Optional non-destructive AI polish creates a separate `CreativeVersion` while keeping original uploaded assets and original copy untouched.

3. **Organic & Paid Provider Adapter Catalog (`/dashboard/platforms`, `/dashboard/published`, `/dashboard/campaigns`)**
   - Code includes organic and paid provider interfaces, capability checks, approval controls, schedules, and sandbox paths. Live social/paid account linking is currently unavailable: the previously declared callback paths have no handlers, and no token-exchange routes exist. Configured live linking fails closed with `OAUTH_CALLBACK_UNAVAILABLE`. Do not treat sandbox activity as live publishing or spend.
   - Paid campaign and social posting workflows have local/sandbox implementations; live provider contracts, account permissions, API approvals, and campaign mutations have not been verified in this environment.

4. **UTC Scheduling & Dedicated Background Worker (`/dashboard/calendar`, `src/worker/index.ts`)**
   - Schedules are persisted in UTC, rendered in the user's configured timezone, and executed by a dedicated Node.js `pg-boss` worker subscribing to 14 named queues with retries, exponential backoff, idempotency keys, and dead-letter queues (`*-dlq`).

5. **Creative Studio & Brand Identity Library (`/dashboard/creative-studio`, `/dashboard/brands`)**
   - High-speed synchronous banner rendering & multi-aspect-ratio image adaptation (`1:1`, `4:5`, `9:16`, `16:9`, `2:3`) powered by **Sharp**.
   - Asynchronous short-form H.264 `.mp4` video processing, reframing, and storyboard rendering powered by **FFmpeg** on the background worker. This is not text-to-video model generation.

6. **Immutable SHA-256 Approval System (`/dashboard/approvals`)**
   - Cryptographic SHA-256 snapshots lock approved content. Any material edit after approval automatically invalidates approval across UI, API, and background worker.

7. **Separated Organic & Paid Analytics + AI Optimization (`/dashboard/analytics`)**
   - Distinct Organic Content Analytics vs. Paid Advertising Analytics, separating platform-reported conversions from verified first-party attribution events, with **CSV** and **PDF** export.

8. **Multi-Tenant Agency Workspaces, Billing & Super-Admin (`/dashboard/clients`, `/dashboard/team`, `/dashboard/billing`, `/admin`)**
   - Strict `Organization` / `Workspace` / `Client` isolation with 8 RBAC roles (`OWNER`, `ADMIN`, `APPROVER`, `CAMPAIGN_MANAGER`, `CONTENT_CREATOR`, `EDITOR`, `ANALYST`, `CLIENT_VIEWER`).
   - Subscription plans (`Free`, `Starter`, `Professional`, `Agency`, `Enterprise`), AI credit metering, and cryptographically verified **Paystack**, **Flutterwave**, and **Stripe** webhooks.
   - Super-Admin console (`/admin`) for dynamic AI provider/model CRUD with AES-256-GCM encrypted API keys (zero hardcoded model names).

---

## Integration Status & Limitations

Code-level adapters are not proof of an operational live integration. External AI, social, paid-ad, payment, and storage services require valid credentials, provider-side account access, and any required platform review. Specifically, this checkout has no server-side social or paid-ad OAuth callback/token-exchange route; the prior adapter-declared paths had no handlers, so live account linking is disabled with `OAUTH_CALLBACK_UNAVAILABLE`. Automated CI exercises local database flows and explicit sandbox adapters; it does not certify live provider contracts or account permissions. Do not treat sandbox posts, demo campaigns, or sample assets as published production results.

This repository is the AdPilot baseline, not the complete AdLoom scope described in the implementation brief. Audio generation, 3D/VFX, long-form video repurposing, a general-purpose provider gateway, full product-reference accuracy checks, and the developer API/SDK remain unimplemented and must be delivered in separately verified phases.

---

## Architecture Overview

```text
┌──────────────────────────────────────────────────────────────────────┐
│                   Next.js 15 App Router (Frontend + API)             │
│  • Dark-first Tailwind + Recharts UI (/dashboard/*, /admin)          │
│  • 30 Zod-validated Route Handlers (/api/*) + SSE (/api/events/*)    │
│  • RBAC, CSRF Origin Check, Sliding-Window Rate Limit, SSRF Guard    │
└───────────────┬──────────────────────────────────────┬───────────────┘
                │ Prisma 7 (@prisma/adapter-pg)        │ pg-boss enqueue
                ▼                                      ▼
┌───────────────────────────────────┐  ┌───────────────────────────────┐
│        PostgreSQL Database        │◄─┤  Dedicated Node.js Worker     │
│  • 48 normalized relational +     │  │  (src/worker/index.ts)        │
│    JSONB tables                   │  │  • 14 named pg-boss queues    │
│  • pg-boss persistent job tables  │  │  • Scheduled UTC publishing   │
│  • AES-256-GCM encrypted secrets  │  │  • FFmpeg video transcoding   │
└───────────────────────────────────┘  └───────────────────────────────┘
```

---

## Quick Start (Local Development)

### 1. Install dependencies

```bash
npm install
cp .env.example .env
```

### 2. Start PostgreSQL, run migrations, and seed demo data

If you already run PostgreSQL locally, set `DATABASE_URL` in `.env`. Otherwise start the included local PostgreSQL server on port `5433`:

```bash
npm run db:dev-server
```

Before seeding, set `ALLOW_DEMO_SEED=true` only for this isolated local database plus unique local-only `SEED_OWNER_KEY` and `SEED_EDITOR_KEY` passphrases in `.env`. The opt-in is disabled by default and production always rejects the seed. In a new terminal, generate Prisma Client, apply migrations, and seed demo data:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 3. Start the Web App and Dedicated Worker

```bash
# Terminal 1 — Web Application (http://localhost:3000)
npm run dev

# Terminal 2 — Dedicated pg-boss Background Worker (14 queues)
npm run worker
```

### Local Development Demo Accounts (from `npm run db:seed`)

Set `ALLOW_DEMO_SEED=true` and distinct `SEED_OWNER_KEY` / `SEED_EDITOR_KEY` values in your ignored local `.env` before seeding. The login screen does not prefill or ship demo passwords. The seed is disabled by default and always refuses `NODE_ENV=production`; sandbox accounts are clearly labelled, sample posts/campaigns remain drafts, and no platform metrics or verified attribution are invented. Do not use fixture accounts or data in a deployed environment.

Public registration creates a normal user, never a global super-admin. For production bootstrap, register the intended account and follow the explicit audited promotion command in [`DEPLOYMENT.md`](./DEPLOYMENT.md#production-account-bootstrap-and-demo-data-safety).

---

## Testing & Verification Commands

```bash
npm run typecheck       # TypeScript strict check (tsc --noEmit)
npm run lint            # ESLint 9 check across src, scripts, prisma
npm run test:unit       # Vitest unit + critical integration tests
npm run test:e2e        # Playwright headless Chromium end-to-end tests
npm run db:migrate:status # Inspect the current migration state
npm run build           # Local Prisma generate + Next.js build
npm run vercel:build    # Vercel deployment build (Production applies migrations)
```

---

## Documentation Index

- [`docs/REPOSITORY_AUDIT.md`](./docs/REPOSITORY_AUDIT.md) — evidence-based repository audit, `public.User` findings, Phase 0 changes, verification status, and phase boundary
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Cloud deployment guide (Vercel + Worker + Managed PostgreSQL + Object Storage + Launch Checklist)
- [`docs/API_REFERENCE.md`](./docs/API_REFERENCE.md) — Authenticated REST & SSE endpoint reference
- [`docs/PLATFORM_OAUTH_SETUP.md`](./docs/PLATFORM_OAUTH_SETUP.md) — provider configuration inventory, integration limitations, and live-verification checklist
- [`docs/WORKER_ARCHITECTURE.md`](./docs/WORKER_ARCHITECTURE.md) — `pg-boss` 14-queue topology, retries, idempotency, and scaling
