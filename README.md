# AdPilot

> **"Create ads. Post everywhere. Grow effortlessly."**

AdPilot is a production-grade AI-powered advertising creation, centralized multi-platform organic social publishing, and paid campaign management SaaS platform built with **Next.js 15 App Router**, **React 19**, **TypeScript (strict)**, **Tailwind CSS**, **PostgreSQL**, **Prisma 7**, **pg-boss**, **Sharp**, and **FFmpeg**.

---

## Core Capabilities

1. **AI Ad Creation Engine (`/dashboard/create-ad`)**
   - Generate grounded, truthful multi-variation ad packages (headlines, primary copy, descriptions, CTAs, opening hooks, hashtags, visual concepts, and multi-scene short-form video storyboards) from a product name, description, SSRF-protected website URL, promotional offer, or plain instruction across 14 advertising categories.
   - Orchestrated through **Agnes AI** as primary provider with dynamic admin-managed fallback routing to **OpenAI**, **Hugging Face**, or any OpenAI-compatible gateway. Never fabricates product claims, testimonials, or pricing.


2. **Existing Ad Upload & Direct Publishing (`/dashboard/existing-ads`)**
   - Upload finished images (`JPG`, `JPEG`, `PNG`, `WebP`, `GIF`) and videos (`MP4`, `MOV`) verified via binary magic bytes and publish or schedule **without requiring AI generation**.
   - Optional non-destructive AI polish creates a separate `CreativeVersion` while keeping original uploaded assets and original copy untouched.

3. **Separated Multi-Platform Organic & Paid Engines (`/dashboard/platforms`, `/dashboard/published`, `/dashboard/campaigns`)**
   - **Organic Publishing (`SocialPublishingProvider`)**: Facebook Pages, Instagram Professional, TikTok, YouTube Shorts/Videos, LinkedIn, X, Pinterest, Snapchat, WhatsApp Business, and Messenger. Independent per-platform execution preserves partial successes and prevents duplicate re-publishing on retry.
   - **Paid Advertising (`AdvertisingProvider`)**: Meta Ads, TikTok Ads, Google Ads / YouTube Ads, LinkedIn Ads, X Ads, Pinterest Ads, and Snapchat Ads with full `Campaign → AdGroup → AdCreative → Ad` hierarchy, organization spend caps, mandatory two-step approval + final activation confirmation, and instant emergency campaign pause.

4. **UTC Scheduling & Dedicated Background Worker (`/dashboard/calendar`, `src/worker/index.ts`)**
   - Schedules are persisted in UTC, rendered in the user's configured timezone, and executed by a dedicated Node.js `pg-boss` worker subscribing to 14 named queues with retries, exponential backoff, idempotency keys, and dead-letter queues (`*-dlq`).

5. **Creative Studio & Brand Identity Library (`/dashboard/creative-studio`, `/dashboard/brands`)**
   - High-speed synchronous banner rendering & multi-aspect-ratio image adaptation (`1:1`, `4:5`, `9:16`, `16:9`, `2:3`) powered by **Sharp**.
   - Asynchronous short-form H.264 `.mp4` video synthesis & reframing powered by **FFmpeg** on the background worker (never blocking HTTP request handlers).

6. **Immutable SHA-256 Approval System (`/dashboard/approvals`)**
   - Cryptographic SHA-256 snapshots lock approved content. Any material edit after approval automatically invalidates approval across UI, API, and background worker.

7. **Separated Organic & Paid Analytics + AI Optimization (`/dashboard/analytics`)**
   - Distinct Organic Content Analytics vs. Paid Advertising Analytics, separating platform-reported conversions from verified first-party attribution events, with **CSV** and **PDF** export.

8. **Multi-Tenant Agency Workspaces, Billing & Super-Admin (`/dashboard/clients`, `/dashboard/team`, `/dashboard/billing`, `/admin`)**
   - Strict `Organization` / `Workspace` / `Client` isolation with 8 RBAC roles (`OWNER`, `ADMIN`, `APPROVER`, `CAMPAIGN_MANAGER`, `CONTENT_CREATOR`, `EDITOR`, `ANALYST`, `CLIENT_VIEWER`).
   - Subscription plans (`Free`, `Starter`, `Professional`, `Agency`, `Enterprise`), AI credit metering, and cryptographically verified **Paystack**, **Flutterwave**, and **Stripe** webhooks.
   - Super-Admin console (`/admin`) for dynamic AI provider/model CRUD with AES-256-GCM encrypted API keys (zero hardcoded model names).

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

In a new terminal, generate Prisma Client, apply migrations, and seed demo data:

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

### Demo Workspace Credentials (from `npm run db:seed`)

- **Owner & Super-Admin**: `admin@adpilot.io` / `AdPilotAdmin2026!`
- **Team Editor**: `editor@adpilot.io` / `AdPilotEditor2026!`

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

- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Cloud deployment guide (Vercel + Worker + Managed PostgreSQL + Object Storage + Launch Checklist)
- [`docs/API_REFERENCE.md`](./docs/API_REFERENCE.md) — Authenticated REST & SSE endpoint reference
- [`docs/PLATFORM_OAUTH_SETUP.md`](./docs/PLATFORM_OAUTH_SETUP.md) — Social OAuth 2.0 + PKCE, Paid Ads APIs, Agnes AI, and Payment Gateway setup
- [`docs/WORKER_ARCHITECTURE.md`](./docs/WORKER_ARCHITECTURE.md) — `pg-boss` 14-queue topology, retries, idempotency, and scaling
