-- Additive shared lifecycle for asynchronous creative generation.

ALTER TABLE "UsageRecord"
  ADD COLUMN "idempotencyKey" TEXT;

ALTER TABLE "Advertisement"
  ADD COLUMN "generationJobId" TEXT;

ALTER TABLE "AdCreative"
  ADD COLUMN "generationJobId" TEXT;

ALTER TABLE "CreativeGeneration"
  ADD COLUMN "generationJobId" TEXT,
  ADD COLUMN "generationSource" TEXT NOT NULL DEFAULT 'UNSPECIFIED';

ALTER TABLE "MediaAsset"
  ADD COLUMN "generationJobId" TEXT;

CREATE TABLE "GenerationJob" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "createdById" TEXT NOT NULL,
  "brandId" TEXT,
  "operation" TEXT NOT NULL DEFAULT 'AD_CREATION',
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT,
  "inputHash" TEXT NOT NULL,
  "inputPayload" JSONB NOT NULL,
  "resultPayload" JSONB,
  "errorCode" TEXT,
  "errorReferenceId" TEXT,
  "errorMessage" TEXT,
  "pgBossJobId" TEXT,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GenerationJob_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GenerationJob_status_check"
    CHECK ("status" IN ('QUEUED', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED')),
  CONSTRAINT "GenerationJob_progress_check"
    CHECK ("progress" BETWEEN 0 AND 100),
  CONSTRAINT "GenerationJob_attemptCount_check"
    CHECK ("attemptCount" >= 0)
);

CREATE UNIQUE INDEX "GenerationJob_organizationId_idempotencyKey_key"
  ON "GenerationJob"("organizationId", "idempotencyKey");
CREATE INDEX "GenerationJob_organizationId_status_createdAt_idx"
  ON "GenerationJob"("organizationId", "status", "createdAt");
CREATE INDEX "GenerationJob_createdById_status_idx"
  ON "GenerationJob"("createdById", "status");

CREATE UNIQUE INDEX "UsageRecord_organizationId_idempotencyKey_key"
  ON "UsageRecord"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX "Advertisement_generationJobId_key"
  ON "Advertisement"("generationJobId");
CREATE UNIQUE INDEX "AdCreative_generationJobId_key"
  ON "AdCreative"("generationJobId");
CREATE UNIQUE INDEX "CreativeGeneration_generationJobId_key"
  ON "CreativeGeneration"("generationJobId");
CREATE UNIQUE INDEX "MediaAsset_generationJobId_key"
  ON "MediaAsset"("generationJobId");

ALTER TABLE "GenerationJob"
  ADD CONSTRAINT "GenerationJob_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "GenerationJob_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "GenerationJob_brandId_fkey"
    FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement"
  ADD CONSTRAINT "Advertisement_generationJobId_fkey"
    FOREIGN KEY ("generationJobId") REFERENCES "GenerationJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AdCreative"
  ADD CONSTRAINT "AdCreative_generationJobId_fkey"
    FOREIGN KEY ("generationJobId") REFERENCES "GenerationJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CreativeGeneration"
  ADD CONSTRAINT "CreativeGeneration_generationJobId_fkey"
    FOREIGN KEY ("generationJobId") REFERENCES "GenerationJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_generationJobId_fkey"
    FOREIGN KEY ("generationJobId") REFERENCES "GenerationJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Sandbox simulation outcomes are not real publication or campaign activation timestamps.
ALTER TABLE "PlatformPostReference"
  ALTER COLUMN "publishedAt" DROP NOT NULL;
ALTER TABLE "PlatformCampaignReference"
  ALTER COLUMN "activatedAt" DROP NOT NULL;

-- Persist a stable background failure code/reference for blocked or failed schedules.
ALTER TABLE "PublishingSchedule"
  ADD COLUMN "lastErrorCode" TEXT,
  ADD COLUMN "errorReferenceId" TEXT;
