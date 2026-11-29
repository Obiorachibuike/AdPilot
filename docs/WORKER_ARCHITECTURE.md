# AdPilot Background Worker & Queue Architecture (`pg-boss`)

AdPilot uses **`pg-boss` v12** backed directly by PostgreSQL (`src/server/queue/boss.ts` and `src/worker/index.ts`), eliminating Redis, Celery, or RabbitMQ operational overhead while guaranteeing ACID durability, transactional job visibility, retries, exponential backoff, singleton idempotency, and dead-letter queues.

---

## 1. Named Queues (14 Primary + 14 Dead-Letter Queues)

Every queue in `ADPILOT_QUEUES` is provisioned automatically on worker startup alongside a companion `<queue>-dlq` dead-letter queue:

1. `ai-generation` — Asynchronous long-form creative copy & campaign package generation.
2. `creative-generation` — Multi-scene FFmpeg storyboard `.mp4` synthesis (`renderStoryboardVideoWithFfmpeg`).
3. `media-processing` — Asynchronous FFmpeg video trimming, scaling, and aspect-ratio reframing (`processVideoWithFfmpeg`).
4. `content-adaptation` — Batch multi-platform copy and creative adaptation jobs.
5. `content-publishing` — Idempotent multi-platform organic publishing (`executeContentPostPublishing`).
6. `scheduled-publishing` — Delayed UTC scheduled post execution (`startAfter` + periodic `processDueScheduledPosts` sweep).
7. `campaign-validation` — Pre-flight paid campaign capability & budget validation.
8. `campaign-publishing` — Paid campaign provisioning after two-step approval + final confirmation.
9. `campaign-monitoring` — Spend cap monitoring & anomaly checks.
10. `analytics-sync` — Platform organic & paid insights ingestion.
11. `optimization` — Automated AI performance diagnostic runs (`generateOptimizationRecommendations`).
12. `billing` — Usage aggregation and subscription renewal checks.
13. `notifications` — Outbound email & optional WhatsApp notification dispatch.
14. `maintenance` — Expired session cleanup and worker heartbeat updates (`SystemSetting: worker.heartbeat`).

---

## 2. Reliability & Safety Guarantees

- **Idempotency & Zero Duplicate Publishing**:
  - Jobs carry deterministic `singletonKey` / `idempotencyKey` identifiers.
  - Before publishing to any social account, `executeContentPostPublishing` inspects `PlatformPostReference`. Any platform that already succeeded (`PUBLISHED`) is recorded as `SKIPPED_ALREADY_PUBLISHED` so retries only re-attempt failed platforms.
- **Independent Worker Approval Gate**:
  - The worker never trusts UI state. Right before dispatching an organic post or paid campaign, it recomputes the canonical SHA-256 content hash (`computeContentHash`) and verifies an `APPROVED` `ApprovalRequest` matching that exact hash.
- **Retries, Backoff & Dead-Letter Queues**:
  - Configured with `retryLimit: 3`, `retryDelay: 15`, `retryBackoff: true`, and `deadLetter: "<queue>-dlq"` so transient platform rate limits recover automatically while permanent failures are preserved for inspection in `/admin`.
- **Graceful Shutdown**:
  - `src/worker/index.ts` traps `SIGINT` and `SIGTERM`, draining active handlers cleanly via `stopQueueBoss()` before exiting.
