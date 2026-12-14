import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GenerationJob } from "@prisma/client";
import { computeContentHash } from "@/server/security/crypto";
import { GenerateAdRequestSchema } from "@/server/schemas/ai-generation";

const mocks = vi.hoisted(() => ({
  prisma: {
    generationJob: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn()
    },
    brand: { findFirst: vi.fn() },
    advertisement: { findFirst: vi.fn(), create: vi.fn() },
    adCreative: { findFirst: vi.fn(), create: vi.fn() }
  },
  enqueuePersistentJob: vi.fn(),
  validateSafeExternalUrl: vi.fn(),
  generateAiAdvertisementPackage: vi.fn()
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/queue/boss", () => ({
  AI_GENERATION_JOB_EXPIRE_SECONDS: 900,
  enqueuePersistentJob: mocks.enqueuePersistentJob
}));
vi.mock("@/server/security/ssrf", () => ({
  validateSafeExternalUrl: mocks.validateSafeExternalUrl
}));
vi.mock("@/server/services/ai", () => ({
  generateAiAdvertisementPackage: mocks.generateAiAdvertisementPackage
}));
vi.mock("@/server/services/media", () => ({
  renderStudioAdvertisementImage: vi.fn()
}));

import {
  buildGenerationJobClaimWhere,
  createAndEnqueueAdvertisementGeneration,
  processAdvertisementGenerationJob
} from "@/server/services/generation-jobs";

function makeJob(overrides: Partial<GenerationJob> = {}): GenerationJob {
  return {
    id: "job-123",
    organizationId: "org-a",
    createdById: "user-a",
    brandId: null,
    operation: "AD_CREATION",
    status: "QUEUED",
    progress: 0,
    idempotencyKey: "request-key-123",
    inputHash: "same-hash",
    inputPayload: {},
    resultPayload: null,
    errorCode: null,
    errorReferenceId: null,
    errorMessage: null,
    pgBossJobId: null,
    attemptCount: 0,
    startedAt: null,
    completedAt: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides
  } as GenerationJob;
}

const input = GenerateAdRequestSchema.parse({ productName: "Grounded product" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validateSafeExternalUrl.mockResolvedValue(new URL("https://example.test"));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("shared advertisement generation jobs", () => {
  it("does not let a fresh RUNNING job be claimed by a duplicate first-attempt queue message", () => {
    expect(
      buildGenerationJobClaimWhere("job-123", 0, "pgboss-duplicate", 0)
    ).toEqual({
      id: "job-123",
      status: { in: ["QUEUED", "RETRYING"] }
    });
  });

  it("allows a retry to reclaim its own RUNNING job and only reclaims legacy claims after expiry", () => {
    const now = new Date("2026-12-13T22:00:00.000Z");
    expect(
      buildGenerationJobClaimWhere("job-123", 1, "pgboss-retry", 2, now)
    ).toEqual({
      id: "job-123",
      OR: [
        { status: { in: ["QUEUED", "RETRYING"] } },
        {
          status: "RUNNING",
          pgBossJobId: "pgboss-retry",
          attemptCount: 2
        },
        {
          status: "RUNNING",
          pgBossJobId: null,
          startedAt: null,
          attemptCount: 2
        },
        {
          status: "RUNNING",
          pgBossJobId: null,
          startedAt: { lt: new Date("2026-12-13T21:46:00.000Z") },
          attemptCount: 2
        }
      ]
    });
  });

  it("stops a stale worker attempt from progressing after its database claim is fenced", async () => {
    const queued = makeJob({ status: "QUEUED", inputPayload: {} });
    const claimed = makeJob({
      status: "RUNNING",
      attemptCount: 1,
      inputPayload: {}
    });
    mocks.prisma.generationJob.findUnique.mockResolvedValueOnce(queued);
    mocks.prisma.generationJob.findFirst.mockResolvedValueOnce(claimed);
    mocks.prisma.generationJob.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    mocks.prisma.brand.findFirst.mockResolvedValue(null);
    mocks.generateAiAdvertisementPackage.mockResolvedValue({} as never);

    const result = await processAdvertisementGenerationJob({
      generationJobId: queued.id,
      pgBossJobId: "pgboss-123",
      retryCount: 0,
      retryLimit: 3
    });

    expect(result).toBeNull();
    expect(mocks.prisma.generationJob.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { id: queued.id, status: { in: ["QUEUED", "RETRYING"] } },
        data: expect.objectContaining({ pgBossJobId: "pgboss-123" })
      })
    );
    expect(mocks.prisma.generationJob.findFirst).toHaveBeenCalledWith({
      where: {
        id: queued.id,
        status: "RUNNING",
        pgBossJobId: "pgboss-123",
        attemptCount: 1
      }
    });
    expect(mocks.prisma.generationJob.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: queued.id, status: "RUNNING", attemptCount: 1 },
        data: { progress: 60 }
      })
    );
    expect(mocks.prisma.advertisement.create).not.toHaveBeenCalled();
  });

  it("does not adopt a later retry claim after its own claim has been superseded", async () => {
    const running = makeJob({
      status: "RUNNING",
      pgBossJobId: "pgboss-retry",
      attemptCount: 4,
      inputPayload: {}
    });
    mocks.prisma.generationJob.findUnique.mockResolvedValueOnce(running);
    mocks.prisma.generationJob.updateMany.mockResolvedValueOnce({ count: 1 });
    mocks.prisma.generationJob.findFirst.mockResolvedValueOnce(null);

    const result = await processAdvertisementGenerationJob({
      generationJobId: running.id,
      pgBossJobId: "pgboss-retry",
      retryCount: 1,
      retryLimit: 3
    });

    expect(result).toBeNull();
    expect(mocks.prisma.generationJob.findFirst).toHaveBeenCalledWith({
      where: {
        id: running.id,
        status: "RUNNING",
        pgBossJobId: "pgboss-retry",
        attemptCount: 5
      }
    });
    expect(mocks.generateAiAdvertisementPackage).not.toHaveBeenCalled();
  });

  it("creates a tenant-owned job and enqueues only the persistent job identifier", async () => {
    const job = makeJob();
    mocks.prisma.generationJob.findUnique.mockResolvedValue(null);
    mocks.prisma.generationJob.create.mockResolvedValue(job);
    mocks.enqueuePersistentJob.mockResolvedValue("pgboss-123");
    mocks.prisma.generationJob.updateMany.mockResolvedValue({ count: 1 });

    const result = await createAndEnqueueAdvertisementGeneration({
      organizationId: "org-a",
      userId: "user-a",
      input,
      idempotencyKey: "request-key-123"
    });

    expect(mocks.prisma.generationJob.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: "org-a",
          createdById: "user-a",
          idempotencyKey: "request-key-123",
          status: "QUEUED",
          inputPayload: input
        })
      })
    );
    expect(mocks.enqueuePersistentJob).toHaveBeenCalledWith({
      queue: "ai-generation",
      singletonKey: "generation:job-123",
      payload: { generationJobId: "job-123" }
    });
    expect(mocks.prisma.generationJob.updateMany).toHaveBeenCalledWith({
      where: { id: "job-123", status: "QUEUED", pgBossJobId: null },
      data: { pgBossJobId: "pgboss-123" }
    });
    expect(result.pgBossJobId).toBe("pgboss-123");
  });

  it("reuses an already enqueued job for an idempotent retry", async () => {
    mocks.prisma.generationJob.findUnique.mockResolvedValue(
      makeJob({
        inputHash: computeContentHash(input),
        pgBossJobId: "pgboss-existing"
      })
    );

    const result = await createAndEnqueueAdvertisementGeneration({
      organizationId: "org-a",
      userId: "user-a",
      input,
      idempotencyKey: "request-key-123"
    });

    expect(result.pgBossJobId).toBe("pgboss-existing");
    expect(mocks.prisma.generationJob.create).not.toHaveBeenCalled();
    expect(mocks.enqueuePersistentJob).not.toHaveBeenCalled();
  });

  it("rejects reuse of an idempotency key with different input", async () => {
    mocks.prisma.generationJob.findUnique.mockResolvedValue(
      makeJob({ inputHash: "different-hash" })
    );

    await expect(
      createAndEnqueueAdvertisementGeneration({
        organizationId: "org-a",
        userId: "user-a",
        input,
        idempotencyKey: "request-key-123"
      })
    ).rejects.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
      statusCode: 409
    });
    expect(mocks.enqueuePersistentJob).not.toHaveBeenCalled();
  });

  it("does not accept a brand from another organization", async () => {
    mocks.prisma.brand.findFirst.mockResolvedValue(null);

    await expect(
      createAndEnqueueAdvertisementGeneration({
        organizationId: "org-a",
        userId: "user-a",
        input: GenerateAdRequestSchema.parse({ brandId: "foreign-brand" }),
        idempotencyKey: "request-key-123"
      })
    ).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND", statusCode: 404 });

    expect(mocks.prisma.brand.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-brand", organizationId: "org-a" },
      select: { id: true }
    });
    expect(mocks.prisma.generationJob.create).not.toHaveBeenCalled();
  });

  it("records queue failure with a stable recovery code and reference", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const job = makeJob();
    mocks.prisma.generationJob.findUnique.mockResolvedValue(null);
    mocks.prisma.generationJob.create.mockResolvedValue(job);
    mocks.enqueuePersistentJob.mockRejectedValue(new Error("database credentials"));
    mocks.prisma.generationJob.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      createAndEnqueueAdvertisementGeneration({
        organizationId: "org-a",
        userId: "user-a",
        input,
        idempotencyKey: "request-key-123"
      })
    ).rejects.toMatchObject({
      code: "QUEUE_CONNECTION_FAILED",
      statusCode: 503
    });

    expect(mocks.prisma.generationJob.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job-123", status: { in: ["QUEUED", "FAILED"] } },
        data: expect.objectContaining({
          status: "FAILED",
          errorCode: "QUEUE_CONNECTION_FAILED",
          errorReferenceId: expect.any(String)
        })
      })
    );
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]?.[0])).not.toContain("database credentials");
  });
});
