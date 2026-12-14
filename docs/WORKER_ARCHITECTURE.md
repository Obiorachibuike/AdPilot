# AdPilot Background Worker & Queue Architecture (`pg-boss`)

AdPilot uses **`pg-boss` v12** backed directly by PostgreSQL (`src/server/queue/boss.ts` and `src/worker/index.ts`), eliminating Redis, Celery, or RabbitMQ operational overhead while providing durable jobs, retries, exponential backoff, and dead-letter queues. Application/database idempotency remains authoritative; a `singletonKey` passed to ordinary `send()` is not treated as a deduplication guarantee.

---

## 1. Named Queues (14 Primary + 14 Dead-Letter Queues)

Every queue in `ADPILOT_QUEUES` is provisioned automatically on worker startup alongside a companion `<queue>-dlq` dead-letter queue:

1. `ai-generation` — Asynchronous advertisement package generation. Vercel persists a tenant-scoped `GenerationJob` before enqueueing; the worker records lifecycle/progress, retries idempotently, links generated copy/assets/ads back to the job, and the UI polls the organization-scoped status endpoint.
2. `creative-generation` — Multi-scene FFmpeg storyboard `.mp4` synthesis (`renderStoryboardVideoWithFfmpeg`).
3. `media-processing` — Asynchronous FFmpeg video trimming, scaling, and aspect-ratio reframing (`processVideoWithFfmpeg`).
4. `content-adaptation` — Batch multi-platform copy and creative adaptation jobs.
5. `content-publishing` — Idempotent organic outcome processing. Only explicitly enabled sandbox destinations can execute; live destinations fail closed before an adapter call.
6. `scheduled-publishing` — One-time UTC sandbox-test execution (`startAfter` + periodic `processDueScheduledPosts` sweep). Legacy live schedules are blocked and persist a stable failure code/reference.
7. `campaign-validation` — Local pre-flight paid-campaign capability & budget validation.
8. `campaign-publishing` — Revalidates approval and destination mode; only sandbox campaigns can produce local simulation outcomes, while live activation fails closed.
9. `campaign-monitoring` — Spend cap monitoring & anomaly checks.
10. `analytics-sync` — Platform organic & paid insights ingestion.
11. `optimization` — Automated AI performance diagnostic runs (`generateOptimizationRecommendations`).
12. `billing` — Usage aggregation and subscription renewal checks.
13. `notifications` — Outbound email & optional WhatsApp notification dispatch.
14. `maintenance` — Expired session cleanup and worker heartbeat updates (`SystemSetting: worker.heartbeat`).

---

## 2. Reliability & Safety Guarantees

- **Tenant-scoped generation lifecycle**:
  - `GenerationJob` stores only the generation request, input hash, state, progress, result, and safe error references. Status reads always include the authorized `organizationId`; job input and queue internals are not returned to the browser.
  - A tenant-scoped `Idempotency-Key` reuses the same job only when the normalized request hash matches. Reusing it for different input returns `409 IDEMPOTENCY_KEY_REUSED`.
  - Queue payloads contain the persistent generation-job ID, not the request body. `ai-generation` uses pg-boss `upsert()` to coalesce pending messages by its singleton key; a unique organization/idempotency-key database row and atomic worker claim with attempt-count fencing remain the correctness safeguards. A retried message may reclaim its own `RUNNING` claim; legacy claims without a recorded pg-boss ID are reclaimed only after the 900-second job expiry window approaches. Credit ledger entries, creative-generation records, rendered assets, and saved ads use the job ID to avoid duplicate records and credit charges.
- **Truthful AI provenance**:
  - Remote provider/model attribution is returned only when a remote JSON response passes the ad-package schema. Otherwise the system labels the result `LOCAL_GROUNDED_TEMPLATE`; any provider accounts, commercial terms, or live credentials still require operator verification.
- **Fail-closed delivery & sandbox-only simulation**:
  - API routes, services, the due-schedule processor, and provider adapters reject live social publishing/scheduling and live paid campaign activation until provider-specific flows are implemented and verified. UI gating is only a usability aid. Sandbox simulation is allowed only outside production, even when `ENABLE_SANDBOX_PROVIDERS=true`.
  - Sandbox outcomes use separate `SANDBOX_SIMULATED`, `SANDBOX_PARTIAL`, and `SANDBOX_FAILED` statuses/results, have null external URLs and publication/activation timestamps, and produce sandbox-specific notification/event types. Sandbox schedules are one-time only and never create recurring external delivery.
  - A legacy live schedule that reaches the worker is failed before adapter dispatch, with `lastErrorCode`, a unique `errorReferenceId`, and a structured log. An external campaign pause is not claimed when the provider operation is unverified.
- **Idempotency & No Duplicate Simulation**:
  - `ai-generation` uses pg-boss `upsert()` for pending queue-message coalescing. Other queue calls may use `send()` with a `singletonKey`, but no correctness guarantee is inferred from that option alone. Publishing is protected by database `PublishingJob.idempotencyKey` records and destination references.
  - Before processing a social destination, `executeContentPostPublishing` inspects `PlatformPostReference`. Existing delivered or simulated references are preserved and skipped on retry; new sandbox references retain simulation mode and do not replace external delivery timestamps/URLs.
- **Independent Worker Approval Gate**:
  - The worker never trusts UI state. Right before scheduling or processing an organic post or paid campaign, it recomputes the canonical SHA-256 content hash (`computeContentHash`) and verifies an `APPROVED` `ApprovalRequest` matching that exact hash, then checks account mode again.
- **Retries, Backoff & Dead-Letter Queues**:
  - Queue defaults are configured with `retryLimit: 3`, `retryDelay: 5`, `retryBackoff: true`, and `deadLetter: "<queue>-dlq"` so transient platform rate limits recover automatically while permanent failures are preserved for inspection in `/admin`. AI generation jobs explicitly expire after 900 seconds to bound stale-claim recovery.
- **Graceful Shutdown**:
  - `src/worker/index.ts` traps `SIGINT` and `SIGTERM`, draining active handlers cleanly via `stopQueueBoss()` before exiting.
