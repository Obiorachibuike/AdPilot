# AdPilot API Reference

All state-changing endpoints enforce **CSRF Origin verification**, **Zod schema validation**, **RBAC role checks**, and **multi-tenant `Organization` scoping** (`x-organization-id` header or active session organization).

Authentication is supported via `HttpOnly` cookie (`adpilot_session`) or `Authorization: Bearer <sessionToken>`.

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
| `POST` | `/api/ai/generate` | `EDITOR` | Generates Zod-validated multi-variation ads, hooks, image banner, and video storyboard via Agnes AI + fallbacks. |
| `POST` / `PATCH` | `/api/ai/adapt` | `EDITOR` | Generates side-by-side platform adaptations and records individual channel acceptance without overwriting original copy. |
| `POST` | `/api/ai/assistant` | `EDITOR` | Context-aware conversational marketing assistant (prepares drafts/actions; never bypasses approval). |
| `GET` / `POST` / `PATCH` | `/api/ai/optimize` | `EDITOR` / `APPROVER` | Generates evidence-backed optimization recommendations; paid changes require approval and never auto-increase budgets. |

## Connected Platforms, Organic Publishing, Scheduling & Approvals

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `DELETE` | `/api/platforms` | `EDITOR` / `ADMIN` | Capability matrices, compatibility checks, explicitly marked development sandbox connections, and token revocation. Live account linking fails closed with `OAUTH_CALLBACK_UNAVAILABLE` until callback and token-exchange handlers exist. |
| `GET` / `POST` / `PATCH` / `PUT` | `/api/posts` | `EDITOR` | Create AI or uploaded existing posts (`aiUsed: false`), non-destructively version edits (invalidating prior approvals), or duplicate posts. |
| `POST` | `/api/posts/[id]/publish` | `EDITOR` | Enforces SHA-256 approval gate; executes per-platform publishing independently, preserving partial successes and skipping already-published channels on retry. |
| `POST` / `PATCH` / `DELETE` | `/api/posts/[id]/schedule` | `EDITOR` | Persists UTC schedule + enqueues `pg-boss` `scheduled-publishing` job; supports reschedule and cancel. |
| `GET` / `POST` / `PATCH` | `/api/approvals` | `EDITOR` / `APPROVER` | Submit immutable SHA-256 content snapshots (`POST`) or approve/reject (`PATCH`). |

## Paid Campaigns, Analytics, Billing, Webhooks & Admin

| Method | Endpoint | Min Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` / `POST` / `PATCH` | `/api/campaigns` | `EDITOR` / `APPROVER` | Create paid campaigns; enforce Step 1 Approval + Step 2 `FINAL_CONFIRM` before `ACTIVATE`; instant `EMERGENCY_PAUSE`. |
| `GET` / `POST` | `/api/analytics` | `CLIENT_VIEWER` | Separated Organic & Paid analytics JSON, `?format=csv`, `?format=pdf`, and `POST` verified attribution ingestion. |
| `GET` / `POST` | `/api/billing` | `ADMIN` (`POST`) | Plans, subscription checkout, AI credit top-ups (`PAYSTACK`, `FLUTTERWAVE`, `STRIPE`), invoices, and usage ledger. |
| `POST` | `/api/webhooks/[provider]` | Signature Verified | Cryptographically verified `paystack`, `flutterwave`, and `stripe` webhooks (`401` on invalid signature). |
| `GET` / `POST` | `/api/admin` | `SUPER_ADMIN` | Platform telemetry, dynamic AI Provider & Model CRUD with AES-256-GCM encrypted keys, connection health tests, queue heartbeat, and audit logs. |
