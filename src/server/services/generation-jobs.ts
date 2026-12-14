import { randomUUID } from "node:crypto";
import { Prisma, type GenerationJob } from "@prisma/client";
import { ZodError } from "zod";
import { prisma } from "@/server/db/client";
import {
  AppError,
  ErrorCodeRegistry,
  StructuredLogger
} from "@/server/errors";
import { computeContentHash } from "@/server/security/crypto";
import { validateSafeExternalUrl } from "@/server/security/ssrf";
import {
  AI_GENERATION_JOB_EXPIRE_SECONDS,
  enqueuePersistentJob
} from "@/server/queue/boss";
import {
  GenerateAdRequestSchema,
  type GenerateAdRequest
} from "@/server/schemas/ai-generation";
import {
  generateAiAdvertisementPackage,
  type ValidatedAiAdPackage
} from "@/server/services/ai";
import { renderStudioAdvertisementImage } from "@/server/services/media";

type GenerationJobStatus =
  | "QUEUED"
  | "RUNNING"
  | "RETRYING"
  | "SUCCEEDED"
  | "FAILED";

export interface AdvertisementGenerationResult {
  adPackage: ValidatedAiAdPackage;
  generationId: string;
  providerUsed: string;
  providerSlug: string | null;
  modelIdentifier: string | null;
  generationSource: "REMOTE_PROVIDER" | "LOCAL_GROUNDED_TEMPLATE";
  renderedAsset: {
    id: string;
    url: string;
    width: number | null;
    height: number | null;
    mimeType: string;
  } | null;
  savedAdvertisement: { id: string; title: string } | null;
}

function isUniqueConstraintViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && !seen.has(current); depth += 1) {
    seen.add(current);
    if (typeof current !== "object") break;
    const record = current as Record<string, unknown>;
    if (record.code === "P2002" || record.code === "23505") return true;
    current = record.cause;
  }
  return false;
}

function getDefinition(code: string) {
  return ErrorCodeRegistry[code] ?? ErrorCodeRegistry.AI_GENERATION_FAILED;
}

function getFailureCode(error: unknown): string {
  if (error instanceof ZodError) return "VALIDATION_ERROR";
  if (error instanceof AppError && ErrorCodeRegistry[error.code]) {
    return error.code;
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "AI_REQUEST_TIMEOUT";
  }
  return "AI_GENERATION_FAILED";
}

function logJobFailure(params: {
  jobId: string;
  userId: string;
  referenceId: string;
  code: string;
  level: "error" | "warn";
}) {
  const definition = getDefinition(params.code);
  StructuredLogger.logError({
    level: params.level,
    code: definition.code,
    category: definition.category,
    severity: definition.severity,
    referenceId: params.referenceId,
    requestId: params.referenceId,
    correlationId: params.referenceId,
    operation: "ai.generation.job",
    statusCode: definition.status,
    message: definition.message,
    userId: params.userId,
    jobId: params.jobId,
    technical: { attemptReference: params.referenceId }
  });
}

async function findIdempotentJob(
  organizationId: string,
  idempotencyKey: string
): Promise<GenerationJob | null> {
  return prisma.generationJob.findUnique({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey }
    }
  });
}

export function buildGenerationJobClaimWhere(
  generationJobId: string,
  retryCount: number,
  pgBossJobId: string,
  currentAttemptCount: number,
  now = new Date()
): Prisma.GenerationJobWhereInput {
  const claimableStatuses: GenerationJobStatus[] = ["QUEUED", "RETRYING"];
  if (retryCount <= 0) {
    return {
      id: generationJobId,
      status: { in: claimableStatuses }
    };
  }

  // A retry of the same pg-boss job may reclaim RUNNING after its prior handler
  // errored before persisting RETRYING. Legacy claims without a queue ID are
  // reclaimable only near the job's configured expiration window.
  const staleBefore = new Date(
    now.getTime() - (AI_GENERATION_JOB_EXPIRE_SECONDS - 60) * 1000
  );
  return {
    id: generationJobId,
    OR: [
      { status: { in: claimableStatuses } },
      { status: "RUNNING", pgBossJobId, attemptCount: currentAttemptCount },
      {
        status: "RUNNING",
        pgBossJobId: null,
        startedAt: null,
        attemptCount: currentAttemptCount
      },
      {
        status: "RUNNING",
        pgBossJobId: null,
        startedAt: { lt: staleBefore },
        attemptCount: currentAttemptCount
      }
    ]
  };
}

async function updateClaimedGenerationJob(
  generationJobId: string,
  attemptCount: number,
  data: Prisma.GenerationJobUpdateManyMutationInput
): Promise<boolean> {
  const updated = await prisma.generationJob.updateMany({
    where: {
      id: generationJobId,
      status: "RUNNING",
      attemptCount
    },
    data
  });
  return updated.count === 1;
}

export async function createAndEnqueueAdvertisementGeneration(params: {
  organizationId: string;
  userId: string;
  input: GenerateAdRequest;
  idempotencyKey?: string;
}): Promise<GenerationJob> {
  const idempotencyKey = params.idempotencyKey ?? randomUUID();
  const inputHash = computeContentHash(params.input);

  if (params.input.websiteUrl) {
    await validateSafeExternalUrl(params.input.websiteUrl);
  }

  if (params.input.brandId) {
    const brand = await prisma.brand.findFirst({
      where: {
        id: params.input.brandId,
        organizationId: params.organizationId
      },
      select: { id: true }
    });
    if (!brand) {
      throw new AppError(
        404,
        "RESOURCE_NOT_FOUND",
        "The selected brand could not be found in this organization."
      );
    }
  }

  let job = await findIdempotentJob(params.organizationId, idempotencyKey);
  if (job) {
    if (job.inputHash !== inputHash) {
      throw new AppError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "This idempotency key was already used with a different generation request."
      );
    }
  } else {
    try {
      job = await prisma.generationJob.create({
        data: {
          organizationId: params.organizationId,
          createdById: params.userId,
          brandId: params.input.brandId ?? null,
          operation: "AD_CREATION",
          status: "QUEUED",
          progress: 0,
          idempotencyKey,
          inputHash,
          inputPayload: params.input as unknown as Prisma.InputJsonValue
        }
      });
    } catch (error) {
      if (!isUniqueConstraintViolation(error)) throw error;
      job = await findIdempotentJob(params.organizationId, idempotencyKey);
      if (!job) throw error;
      if (job.inputHash !== inputHash) {
        throw new AppError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "This idempotency key was already used with a different generation request."
        );
      }
    }
  }

  if (
    job.status === "SUCCEEDED" ||
    job.status === "RUNNING" ||
    job.status === "RETRYING" ||
    (job.status === "QUEUED" && job.pgBossJobId)
  ) {
    return job;
  }

  if (job.status === "FAILED" && job.errorCode !== "QUEUE_CONNECTION_FAILED") {
    return job;
  }

  if (job.status === "FAILED") {
    job = await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: "QUEUED",
        progress: 0,
        errorCode: null,
        errorReferenceId: null,
        errorMessage: null,
        completedAt: null,
        pgBossJobId: null
      }
    });
  }

  try {
    const pgBossJobId = await enqueuePersistentJob({
      queue: "ai-generation",
      singletonKey: `generation:${job.id}`,
      payload: { generationJobId: job.id }
    });
    if (!pgBossJobId) {
      throw new Error("Queue did not return a persistent job identifier");
    }

    const recordedQueueId = await prisma.generationJob.updateMany({
      where: { id: job.id, status: "QUEUED", pgBossJobId: null },
      data: { pgBossJobId }
    });
    if (recordedQueueId.count === 1) {
      return { ...job, pgBossJobId };
    }

    return (await prisma.generationJob.findUnique({
      where: { id: job.id }
    })) ?? job;
  } catch {
    const referenceId = randomUUID();
    const definition = getDefinition("QUEUE_CONNECTION_FAILED");
    await prisma.generationJob.updateMany({
      where: { id: job.id, status: { in: ["QUEUED", "FAILED"] } },
      data: {
        status: "FAILED",
        errorCode: definition.code,
        errorReferenceId: referenceId,
        errorMessage: definition.message,
        completedAt: new Date()
      }
    });
    logJobFailure({
      jobId: job.id,
      userId: params.userId,
      referenceId,
      code: definition.code,
      level: "error"
    });
    throw new AppError(
      definition.status,
      definition.code,
      definition.message,
      undefined
    );
  }
}

async function getScopedBrand(
  organizationId: string,
  brandId?: string | null
) {
  const brand = brandId
    ? await prisma.brand.findFirst({ where: { id: brandId, organizationId } })
    : await prisma.brand.findFirst({
        where: { organizationId },
        orderBy: { createdAt: "asc" }
      });
  if (brandId && !brand) {
    throw new AppError(
      404,
      "RESOURCE_NOT_FOUND",
      "The selected brand could not be found in this organization."
    );
  }
  return brand;
}

async function saveGeneratedAdvertisement(params: {
  job: GenerationJob;
  input: GenerateAdRequest;
  adPackage: ValidatedAiAdPackage;
  brandId: string | null;
  renderedAsset: AdvertisementGenerationResult["renderedAsset"];
}) {
  let advertisement = await prisma.advertisement.findFirst({
    where: {
      generationJobId: params.job.id,
      organizationId: params.job.organizationId
    },
    select: { id: true, title: true }
  });

  if (!advertisement) {
    const lead = params.adPackage.variations[0];
    const contentHash = computeContentHash({
      headline: lead.headline,
      primaryText: lead.primaryText,
      cta: lead.cta
    });
    advertisement = await prisma.advertisement.create({
      data: {
        organizationId: params.job.organizationId,
        brandId: params.brandId,
        generationJobId: params.job.id,
        createdById: params.job.createdById,
        title: lead.headline.slice(0, 120),
        sourceType: "AI_GENERATED",
        category: params.input.category || "PRODUCT",
        objective: params.input.objective || "SALES",
        status: "DRAFT",
        originalHeadline: lead.headline,
        originalPrimaryText: lead.primaryText,
        originalDescription: lead.description,
        originalCta: lead.cta,
        originalHashtags: lead.hashtags,
        headline: lead.headline,
        primaryText: lead.primaryText,
        description: lead.description,
        cta: lead.cta,
        hashtags: lead.hashtags,
        hooks: params.adPackage.variations.map((variation) => variation.hook),
        landingPageUrl: params.input.websiteUrl ?? null,
        tone: params.input.tone ?? null,
        language: params.input.language || "en",
        targetAudience: params.input.audience ?? null,
        contentHash,
        platformVariations:
          params.adPackage.platformPreviews as unknown as Prisma.InputJsonValue,
        videoScript:
          params.adPackage.videoScript as unknown as Prisma.InputJsonValue,
        storyboard:
          params.adPackage.storyboard as unknown as Prisma.InputJsonValue
      },
      select: { id: true, title: true }
    });
  }

  if (params.renderedAsset) {
    const existingCreative = await prisma.adCreative.findFirst({
      where: {
        generationJobId: params.job.id,
        organizationId: params.job.organizationId
      },
      select: { id: true }
    });
    if (!existingCreative) {
      const lead = params.adPackage.variations[0];
      await prisma.adCreative.create({
        data: {
          organizationId: params.job.organizationId,
          advertisementId: advertisement.id,
          brandId: params.brandId,
          mediaAssetId: params.renderedAsset.id,
          generationJobId: params.job.id,
          name: `${lead.headline.slice(0, 60)} — Square Creative`,
          creativeType: "IMAGE",
          aspectRatio: "1:1",
          width: params.renderedAsset.width,
          height: params.renderedAsset.height,
          headline: lead.headline,
          bodyCopy: lead.primaryText,
          cta: lead.cta
        }
      });
    }
  }

  return advertisement;
}

export async function processAdvertisementGenerationJob(params: {
  generationJobId: string;
  pgBossJobId: string;
  retryCount: number;
  retryLimit: number;
}): Promise<AdvertisementGenerationResult | null> {
  const existingJob = await prisma.generationJob.findUnique({
    where: { id: params.generationJobId }
  });
  if (
    !existingJob ||
    existingJob.status === "SUCCEEDED" ||
    existingJob.status === "FAILED"
  ) {
    return null;
  }

  const claim = await prisma.generationJob.updateMany({
    where: buildGenerationJobClaimWhere(
      existingJob.id,
      params.retryCount,
      params.pgBossJobId,
      existingJob.attemptCount
    ),
    data: {
      status: "RUNNING",
      pgBossJobId: params.pgBossJobId,
      progress: 5,
      attemptCount: { increment: 1 },
      startedAt: new Date(),
      errorCode: null,
      errorReferenceId: null,
      errorMessage: null
    }
  });
  if (claim.count === 0) return null;

  const claimedAttemptCount = existingJob.attemptCount + 1;
  const job = await prisma.generationJob.findFirst({
    where: {
      id: existingJob.id,
      status: "RUNNING",
      pgBossJobId: params.pgBossJobId,
      attemptCount: claimedAttemptCount
    }
  });
  if (!job) return null;

  try {
    const input = GenerateAdRequestSchema.parse(job.inputPayload);
    const brand = await getScopedBrand(job.organizationId, input.brandId);
    const generated = await generateAiAdvertisementPackage({
      ...input,
      organizationId: job.organizationId,
      userId: job.createdById,
      brandId: brand?.id ?? null,
      generationJobId: job.id
    });

    const stillOwnsClaimAt60 = await updateClaimedGenerationJob(
      job.id,
      claimedAttemptCount,
      { progress: 60 }
    );
    if (!stillOwnsClaimAt60) return null;

    let renderedAsset: AdvertisementGenerationResult["renderedAsset"] = null;
    if (input.renderBannerImage !== false) {
      const asset = await renderStudioAdvertisementImage({
        organizationId: job.organizationId,
        userId: job.createdById,
        brandId: brand?.id ?? null,
        generationJobId: job.id,
        templateType: "PRODUCT_SHOWCASE",
        aspectRatio: "1:1",
        brandName: input.businessName || brand?.name || "AdPilot Brand",
        headline: generated.adPackage.variations[0].headline,
        subheadline: generated.adPackage.variations[0].description,
        cta: generated.adPackage.variations[0].cta,
        primaryColor: brand?.primaryColor,
        secondaryColor: brand?.secondaryColor
      });
      renderedAsset = {
        id: asset.id,
        url: asset.url,
        width: asset.width,
        height: asset.height,
        mimeType: asset.mimeType
      };
    }

    const stillOwnsClaimAt82 = await updateClaimedGenerationJob(
      job.id,
      claimedAttemptCount,
      { progress: 82 }
    );
    if (!stillOwnsClaimAt82) return null;

    const savedAdvertisement =
      input.saveAdvertisement === false
        ? null
        : await saveGeneratedAdvertisement({
            job,
            input,
            adPackage: generated.adPackage,
            brandId: brand?.id ?? null,
            renderedAsset
          });

    const result: AdvertisementGenerationResult = {
      ...generated,
      renderedAsset,
      savedAdvertisement
    };
    const completed = await updateClaimedGenerationJob(
      job.id,
      claimedAttemptCount,
      {
        status: "SUCCEEDED",
        progress: 100,
        resultPayload: result as unknown as Prisma.InputJsonValue,
        errorCode: null,
        errorReferenceId: null,
        errorMessage: null,
        completedAt: new Date()
      }
    );
    if (!completed) return null;

    try {
      await prisma.notification.create({
        data: {
          organizationId: job.organizationId,
          userId: job.createdById,
          type: "AI_COMPLETE",
          title: "AI advertisement generation complete",
          message: `Generated ${generated.adPackage.variations.length} variations ready for review.`,
          actionUrl: "/dashboard/create-ad"
        }
      });
    } catch {
      // A notification failure must not turn a completed generation into a retried generation.
    }

    return result;
  } catch (error) {
    const code = getFailureCode(error);
    const definition = getDefinition(code);
    const referenceId = randomUUID();
    const shouldRetry = definition.status >= 500 && params.retryCount < params.retryLimit;

    const recordedFailure = await updateClaimedGenerationJob(
      job.id,
      claimedAttemptCount,
      {
        status: shouldRetry ? "RETRYING" : "FAILED",
        errorCode: definition.code,
        errorReferenceId: referenceId,
        errorMessage: definition.message,
        completedAt: shouldRetry ? null : new Date()
      }
    );
    if (!recordedFailure) return null;
    logJobFailure({
      jobId: job.id,
      userId: job.createdById,
      referenceId,
      code: definition.code,
      level: shouldRetry ? "warn" : "error"
    });

    if (shouldRetry) {
      // Only safe identifiers are sent back to pg-boss; provider response bodies remain private.
      throw new Error(`Generation job ${job.id} will retry (${referenceId}).`);
    }
    return null;
  }
}
