# AdPilot API Reference

All state-changing endpoints enforce **CSRF Origin verification**, **Zod schema validation**, **RBAC role checks**, and **multi-tenant `Organization` scoping** (`x-organization-id` header or active session organization).

Authentication is supported via `HttpOnly` cookie (`adpilot_session`) or `Authorization: Bearer <sessionToken>`.

Outbound AI-provider requests, provider reachability checks, and website-summary fetches reject private/local DNS results, pin connections to the validated address set, and do not follow redirects.

---

## Health & Real-Time Events

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness, PostgreSQL connectivity, and runtime readiness. Invalid production settings return `503 ENV_CONFIGURATION_ERROR` with a reference ID and safe recovery guidance. |
| `GET` | `/api/events/stream` | `CLIENT_VIEWER` | Organization-scoped Server-Sent Events (`notification.created`, `job.progress`). |
| `GET` | `/api/overview` | `CLIENT_VIEWER` | Workspace KPIs, credit usage, recent posts, and active campaigns. |

## Authentication & Sessions

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Creates a normal `USER`, Organization, Default Workspace, Default Brand, and Free Subscription. Registration never grants global super-admin; production bootstrap uses the audited operator CLI. Rate-limited. |
| `POST` | `/api/auth/login` | Verifies `scrypt` password hash and issues session token + `HttpOnly` cookie. Rate-limited. |
| `POST` | `/api/auth/logout` | Revokes current session token and clears cookie. |
| `GET` / `PATCH` | `/api/auth/me` | Returns active user & memberships; `PATCH` switches active organization. |
| `GET` / `DELETE` | `/api/auth/sessions` | Lists active sessions or revokes specific / all other device sessions. |

## Multi-Tenant Organizations, Clients, Brands & Team

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `PATCH` | `/api/organizations` | `ADMIN` (`PATCH`) | List memberships, create isolated organization, or update approval & spend-cap policies. |
| `GET` / `POST` | `/api/brands` | `EDITOR` (`POST`) | Manage brand profiles (colors, voice, persona, prohibited claims). |
| `GET` / `POST` | `/api/clients` | `CAMPAIGN_MANAGER` | Agency multi-client workspace management. |
| `GET` / `POST` | `/api/team` | `ADMIN` (`POST`) | Invite and assign RBAC roles (`OWNER`, `ADMIN`, `APPROVER`, `CAMPAIGN_MANAGER`, `CONTENT_CREATOR`, `EDITOR`, `ANALYST`, `CLIENT_VIEWER`). |

## Media Upload & Creative Studio

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` | `/api/media` | `EDITOR` (`POST`) | Upload `JPG/JPEG/PNG/WebP/GIF/MP4/MOV` (`multipart/form-data`), verified by magic bytes; preserves original asset. |
| `GET` | `/api/media/[id]/file` | `CLIENT_VIEWER` | Authenticated tenant-isolated binary media stream. |
| `POST` | `/api/studio` | `EDITOR` | `RENDER_IMAGE` & `TRANSFORM_IMAGE` (synchronous Sharp) or `PROCESS_VIDEO` & `STORYBOARD_VIDEO` (offloaded to `pg-boss` + FFmpeg worker). |

## AI Creation, Adaptation, Assistant & Optimization

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/ai/generate` | `EDITOR` | Validates and queues tenant-scoped ad generation; returns `202`, `jobId`, and `statusUrl`. `Idempotency-Key` deduplicates retries. Copy, optional deterministic Studio banner rendering, and optional ad persistence execute on the dedicated worker. |
| `GET` | `/api/ai/generate/[jobId]` | `EDITOR` | Polls a generation job in the active organization; returns progress, the completed result, or a stable failure code/reference/recovery message without exposing the stored input. |
| `POST` / `PATCH` | `/api/ai/adapt` | `EDITOR` | Generates side-by-side platform adaptations and records individual channel acceptance without overwriting original copy. |
| `POST` | `/api/ai/assistant` | `EDITOR` | Rule-based, organization-scoped workspace guidance based on recorded data; does not generate ad copy or execute publishing/campaign actions and does not charge AI credits. |
| `GET` / `POST` / `PATCH` | `/api/ai/optimize` | `EDITOR` / `APPROVER` | Generates evidence-backed optimization recommendations; paid changes require approval and never auto-increase budgets. |

## Connected Platforms, Organic Publishing, Scheduling & Approvals

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `DELETE` | `/api/platforms` | `EDITOR` / `ADMIN` | Capability matrices, compatibility checks, explicitly marked non-production sandbox connections, and local credential revocation. Sandbox simulation is disabled in production even if the local flag is set. Live account linking fails closed with `OAUTH_CALLBACK_UNAVAILABLE` until callback and token-exchange handlers exist. |
| `GET` / `POST` / `PATCH` / `PUT` | `/api/posts` | `EDITOR` | Create AI or uploaded existing posts (`aiUsed: false`), non-destructively version edits (invalidating prior approvals), or duplicate posts. |
| `POST` | `/api/posts/[id]/publish` | `EDITOR` | Enforces SHA-256 approval and sandbox-only destinations before direct execution or queueing; the service and worker repeat the guard. Sandbox outcomes use explicit `SANDBOX_*` statuses, null external URLs/timestamps, and retry-safe simulation references. Live destinations return `503 LIVE_SOCIAL_PUBLISHING_UNAVAILABLE`. |
| `POST` / `PATCH` / `DELETE` | `/api/posts/[id]/schedule` | `EDITOR` | Creates one-time UTC sandbox schedules only. Live destinations are rejected before schedule/job creation, rescheduling rechecks destination mode, recurrence is disabled, and due-worker legacy live records fail closed with an error code/reference. |
| `GET` / `POST` / `PATCH` | `/api/approvals` | `EDITOR` / `APPROVER` | Submit immutable SHA-256 content snapshots (`POST`) or approve/reject (`PATCH`). |

## Paid Campaigns, Analytics, Billing, Webhooks & Admin

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `PATCH` | `/api/campaigns` | `EDITOR` / `APPROVER` | Create paid campaign plans and retain approval/final-confirmation gates. `ACTIVATE` is sandbox-only; live accounts fail with `503 LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE`. `EMERGENCY_PAUSE` does not claim success: sandbox campaigns have no external state, and unverified live pause returns `503 LIVE_AD_CAMPAIGN_PAUSE_UNAVAILABLE`. |
| `GET` / `POST` | `/api/analytics` | `CLIENT_VIEWER` | Separated Organic & Paid analytics JSON, `?format=csv`, `?format=pdf`, and `POST` verified attribution ingestion. |
| `GET` / `POST` | `/api/billing` | `ADMIN` (`POST`) | Plans, subscription checkout, AI credit top-ups (`PAYSTACK`, `FLUTTERWAVE`, `STRIPE`), invoices, and usage ledger. |
| `POST` | `/api/webhooks/[provider]` | Signature Verified | Cryptographically verified `paystack`, `flutterwave`, and `stripe` webhooks (`401` on invalid signature). |
| `GET` / `POST` | `/api/admin` | `SUPER_ADMIN` | Platform telemetry, dynamic AI Provider & Model CRUD with AES-256-GCM encrypted keys, connection health tests, queue heartbeat, and audit logs. |
