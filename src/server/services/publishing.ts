import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import {
  SOCIAL_CAPABILITY_REGISTRY,
  type SocialProviderKey
} from "@/server/providers/capabilities";
import { getSocialPublishingProvider } from "@/server/providers/social/adapters";
import { computeContentHash, decryptSecret } from "@/server/security/crypto";
import { sanitizePlainText } from "@/server/security/sanitize";
import {
  assertContentPostApprovedForPublish,
  buildPostSnapshotPayload,
  invalidatePostApprovalsOnMaterialEdit
} from "@/server/services/approvals";
import { recordAuditLog } from "@/server/services/audit";
import { emitOrganizationEvent } from "@/server/services/events";
import { createNotification } from "@/server/services/notifications";
import type { Prisma } from "@prisma/client";

export async function createOrganicContentPost(params: {
  organizationId: string;
  createdById: string;
  workspaceId?: string | null;
  clientId?: string | null;
  brandId?: string | null;
  advertisementId?: string | null;
  title: string;
  sourceType?: "UPLOADED_EXISTING" | "AI_GENERATED" | "STUDIO_CREATED";
  caption: string;
  headline?: string | null;
  description?: string | null;
  cta?: string | null;
  hashtags?: string[];
  landingPageUrl?: string | null;
  mediaAssetIds?: string[];
  socialAccountIds: string[];
  aiUsed?: boolean;
}) {
  if (!params.socialAccountIds.length) {
    throw new AppError(
      400,
      "NO_PLATFORMS_SELECTED",
      "Select at least one connected social account destination"
    );
  }

  const accounts = await prisma.socialAccount.findMany({
    where: {
      id: { in: params.socialAccountIds },
      organizationId: params.organizationId
    },
    include: { socialConnection: true }
  });

  if (accounts.length !== params.socialAccountIds.length) {
    throw new AppError(
      400,
      "INVALID_SOCIAL_ACCOUNT",
      "One or more selected social accounts do not belong to this organization"
    );
  }

  const mediaIds = params.mediaAssetIds ?? [];
  const mediaAssets = mediaIds.length
    ? await prisma.mediaAsset.findMany({
        where: { id: { in: mediaIds }, organizationId: params.organizationId }
      })
    : [];

  if (mediaAssets.length !== mediaIds.length) {
    throw new AppError(
      400,
      "INVALID_MEDIA_ASSET",
      "One or more media assets were not found in this organization"
    );
  }

  const cleanTitle = sanitizePlainText(params.title, 160);
  const cleanCaption = sanitizePlainText(params.caption, 10000);
  const cleanHeadline = params.headline
    ? sanitizePlainText(params.headline, 240)
    : null;
  const cleanDescription = params.description
    ? sanitizePlainText(params.description, 1000)
    : null;
  const cleanCta = params.cta ? sanitizePlainText(params.cta, 64) : null;
  const cleanTags = (params.hashtags || [])
    .map((h) => sanitizePlainText(h.replace(/^#/, ""), 60))
    .filter(Boolean);

  const snapshot = buildPostSnapshotPayload({
    title: cleanTitle,
    caption: cleanCaption,
    headline: cleanHeadline,
    description: cleanDescription,
    cta: cleanCta,
    hashtags: cleanTags,
    landingPageUrl: params.landingPageUrl ?? null,
    mediaAssetIds: mediaIds,
    socialAccountIds: accounts.map((a) => a.id)
  });
  const contentHash = computeContentHash(snapshot);

  const hasVideo = mediaAssets.some((m) => m.mediaType === "VIDEO");

  const post = await prisma.$transaction(async (tx) => {
    const createdPost = await tx.contentPost.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: params.workspaceId ?? null,
        clientId: params.clientId ?? null,
        brandId: params.brandId ?? null,
        advertisementId: params.advertisementId ?? null,
        createdById: params.createdById,
        title: cleanTitle,
        sourceType: params.sourceType ?? "UPLOADED_EXISTING",
        status: "DRAFT",
        originalCaption: cleanCaption,
        originalHeadline: cleanHeadline,
        caption: cleanCaption,
        headline: cleanHeadline,
        description: cleanDescription,
        cta: cleanCta,
        hashtags: cleanTags,
        landingPageUrl: params.landingPageUrl ?? null,
        mediaAssetIds: mediaIds,
        contentHash,
        aiUsed: params.aiUsed ?? false
      }
    });

    // Preserve immutable version #1 ORIGINAL
    await tx.creativeVersion.create({
      data: {
        organizationId: params.organizationId,
        contentPostId: createdPost.id,
        versionNumber: 1,
        versionType: "ORIGINAL",
        headline: cleanHeadline,
        caption: cleanCaption,
        description: cleanDescription,
        cta: cleanCta,
        hashtags: cleanTags,
        mediaAssetId: mediaIds[0] ?? null,
        accepted: true,
        createdById: params.createdById,
        snapshot: snapshot as unknown as Prisma.InputJsonValue
      }
    });

    for (const account of accounts) {
      const cap =
        SOCIAL_CAPABILITY_REGISTRY[account.provider as SocialProviderKey];
      const maxLen = cap?.maxCaptionLength ?? 2200;
      const adaptedCaption =
        cleanCaption.length > maxLen
          ? `${cleanCaption.slice(0, maxLen - 1)}…`
          : cleanCaption;
      const adaptedTags =
        cap && cap.maxHashtags > 0
          ? cleanTags.slice(0, cap.maxHashtags)
          : [];
      const defaultFormat = hasVideo
        ? cap?.supportedFormats.find(
            (f) => f.includes("REEL") || f.includes("VIDEO") || f.includes("SHORT")
          ) ||
          cap?.supportedFormats[0] ||
          "FEED_VIDEO"
        : cap?.supportedFormats[0] || "FEED_POST";

      await tx.contentPostPlatform.create({
        data: {
          organizationId: params.organizationId,
          contentPostId: createdPost.id,
          socialAccountId: account.id,
          provider: account.provider,
          format: defaultFormat,
          adaptedCaption,
          adaptedHeadline: cleanHeadline,
          adaptedHashtags: adaptedTags,
          aspectRatio: cap?.recommendedAspectRatios[0] ?? "1:1",
          status: "PENDING"
        }
      });
    }

    return tx.contentPost.findUniqueOrThrow({
      where: { id: createdPost.id },
      include: {
        platforms: { include: { socialAccount: true } },
        versions: { orderBy: { versionNumber: "asc" } }
      }
    });
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.createdById,
    action: "CONTENT_POST_CREATED",
    entityType: "ContentPost",
    entityId: post.id,
    metadata: {
      sourceType: post.sourceType,
      aiUsed: post.aiUsed,
      platformsCount: post.platforms.length
    }
  });

  return post;
}

export async function updateOrganicContentPost(params: {
  organizationId: string;
  contentPostId: string;
  actorUserId: string;
  title?: string;
  caption?: string;
  headline?: string | null;
  description?: string | null;
  cta?: string | null;
  hashtags?: string[];
  landingPageUrl?: string | null;
  mediaAssetIds?: string[];
  versionType?: "MANUAL_EDIT" | "AI_ENHANCED";
}) {
  const existing = await prisma.contentPost.findFirst({
    where: { id: params.contentPostId, organizationId: params.organizationId },
    include: { platforms: true, versions: { orderBy: { versionNumber: "desc" }, take: 1 } }
  });
  if (!existing) {
    throw new AppError(404, "POST_NOT_FOUND", "Content post not found");
  }

  const nextTitle =
    params.title !== undefined
      ? sanitizePlainText(params.title, 160)
      : existing.title;
  const nextCaption =
    params.caption !== undefined
      ? sanitizePlainText(params.caption, 10000)
      : existing.caption;
  const nextHeadline =
    params.headline !== undefined
      ? params.headline
        ? sanitizePlainText(params.headline, 240)
        : null
      : existing.headline;
  const nextDescription =
    params.description !== undefined
      ? params.description
        ? sanitizePlainText(params.description, 1000)
        : null
      : existing.description;
  const nextCta =
    params.cta !== undefined
      ? params.cta
        ? sanitizePlainText(params.cta, 64)
        : null
      : existing.cta;
  const nextHashtags =
    params.hashtags !== undefined ? params.hashtags : existing.hashtags;
  const nextLandingUrl =
    params.landingPageUrl !== undefined
      ? params.landingPageUrl
      : existing.landingPageUrl;
  const nextMediaIds =
    params.mediaAssetIds !== undefined
      ? params.mediaAssetIds
      : existing.mediaAssetIds;

  const snapshot = buildPostSnapshotPayload({
    title: nextTitle,
    caption: nextCaption,
    headline: nextHeadline,
    description: nextDescription,
    cta: nextCta,
    hashtags: nextHashtags,
    landingPageUrl: nextLandingUrl,
    mediaAssetIds: nextMediaIds,
    socialAccountIds: existing.platforms.map((p) => p.socialAccountId)
  });
  const newHash = computeContentHash(snapshot);
  const nextVersionNumber = (existing.versions[0]?.versionNumber ?? 1) + 1;

  // Notice: originalCaption & originalHeadline are NEVER overwritten!
  await prisma.$transaction(async (tx) => {
    await tx.contentPost.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        caption: nextCaption,
        headline: nextHeadline,
        description: nextDescription,
        cta: nextCta,
        hashtags: nextHashtags,
        landingPageUrl: nextLandingUrl,
        mediaAssetIds: nextMediaIds,
        contentHash: newHash,
        aiUsed:
          existing.aiUsed || params.versionType === "AI_ENHANCED"
      }
    });

    for (const p of existing.platforms) {
      if (p.status !== "PUBLISHED") {
        const cap =
          SOCIAL_CAPABILITY_REGISTRY[p.provider as SocialProviderKey];
        const maxLen = cap?.maxCaptionLength ?? 2200;
        await tx.contentPostPlatform.update({
          where: { id: p.id },
          data: {
            adaptedCaption:
              nextCaption.length > maxLen
                ? `${nextCaption.slice(0, maxLen - 1)}…`
                : nextCaption,
            adaptedHeadline: nextHeadline
          }
        });
      }
    }

    await tx.creativeVersion.create({
      data: {
        organizationId: params.organizationId,
        contentPostId: existing.id,
        versionNumber: nextVersionNumber,
        versionType: params.versionType ?? "MANUAL_EDIT",
        headline: nextHeadline,
        caption: nextCaption,
        description: nextDescription,
        cta: nextCta,
        hashtags: nextHashtags,
        mediaAssetId: nextMediaIds[0] ?? null,
        accepted: true,
        createdById: params.actorUserId,
        snapshot: snapshot as unknown as Prisma.InputJsonValue
      }
    });
  });

  if (newHash !== existing.contentHash) {
    await invalidatePostApprovalsOnMaterialEdit({
      organizationId: params.organizationId,
      contentPostId: existing.id,
      actorUserId: params.actorUserId,
      newContentHash: newHash
    });
  }

  return prisma.contentPost.findUniqueOrThrow({
    where: { id: existing.id },
    include: {
      platforms: { include: { socialAccount: true } },
      versions: { orderBy: { versionNumber: "asc" } },
      approvalRequests: { orderBy: { createdAt: "desc" }, take: 5 }
    }
  });
}

export async function executeContentPostPublishing(params: {
  organizationId: string;
  contentPostId: string;
  idempotencyKey?: string;
  actorUserId?: string | null;
}) {
  // Independent server/worker verification of approval snapshot
  const { post, liveHash } = await assertContentPostApprovedForPublish({
    organizationId: params.organizationId,
    contentPostId: params.contentPostId
  });

  const resolvedIdempotencyKey =
    params.idempotencyKey || `publish:${post.id}:${liveHash}`;

  const existingJob = await prisma.publishingJob.findUnique({
    where: { idempotencyKey: resolvedIdempotencyKey },
    include: { results: true }
  });

  if (existingJob && existingJob.status === "COMPLETED") {
    // Duplicate job guard: return cached completed result without re-executing
    const freshPost = await prisma.contentPost.findUniqueOrThrow({
      where: { id: post.id },
      include: {
        platforms: { include: { platformPostRef: true, socialAccount: true } }
      }
    });
    return {
      deduplicated: true,
      job: existingJob,
      post: freshPost
    };
  }

  const job = existingJob
    ? await prisma.publishingJob.update({
        where: { id: existingJob.id },
        data: {
          status: "RUNNING",
          attempts: { increment: 1 },
          startedAt: new Date()
        }
      })
    : await prisma.publishingJob.create({
        data: {
          organizationId: params.organizationId,
          contentPostId: post.id,
          queueName: "content-publishing",
          idempotencyKey: resolvedIdempotencyKey,
          status: "RUNNING",
          attempts: 1,
          startedAt: new Date(),
          payload: {
            contentPostId: post.id,
            contentHash: liveHash
          }
        }
      });

  await prisma.contentPost.update({
    where: { id: post.id },
    data: { status: "PUBLISHING" }
  });

  const mediaAssets = post.mediaAssetIds.length
    ? await prisma.mediaAsset.findMany({
        where: {
          id: { in: post.mediaAssetIds },
          organizationId: params.organizationId
        }
      })
    : [];

  let successCount = 0;
  let failureCount = 0;

  for (let idx = 0; idx < post.platforms.length; idx++) {
    const target = post.platforms[idx];

    // Check if this platform ALREADY succeeded previously (never repeat successful publish!)
    const existingRef = await prisma.platformPostReference.findUnique({
      where: { contentPostPlatformId: target.id }
    });

    if (existingRef && target.status === "PUBLISHED") {
      successCount += 1;
      await prisma.publishingResult.create({
        data: {
          organizationId: params.organizationId,
          publishingJobId: job.id,
          contentPostId: post.id,
          contentPostPlatformId: target.id,
          provider: target.provider,
          accountId: target.socialAccountId,
          status: "SKIPPED_ALREADY_PUBLISHED",
          externalId: existingRef.externalPostId,
          externalUrl: existingRef.externalUrl
        }
      });
      continue;
    }

    try {
      const adapter = getSocialPublishingProvider(
        target.provider as SocialProviderKey
      );
      const conn = target.socialAccount.socialConnection;

      if (conn.status === "REVOKED") {
        throw new Error(
          `${target.provider} connection was revoked; reconnect account before publishing.`
        );
      }

      const accessToken = decryptSecret(conn.encryptedAccessToken);
      const acctMeta = (target.socialAccount.metadata ?? {}) as {
        simulateFailure?: boolean;
      };

      const targetAssets = target.adaptedMediaAssetId
        ? await prisma.mediaAsset.findMany({
            where: {
              id: target.adaptedMediaAssetId,
              organizationId: params.organizationId
            }
          })
        : mediaAssets;

      const result = await adapter.publishPost({
        postId: post.id,
        organizationId: params.organizationId,
        accountExternalId: target.socialAccount.externalAccountId,
        accessToken,
        isSandbox: conn.isSandbox,
        caption: target.adaptedCaption || post.caption,
        headline: target.adaptedHeadline ?? post.headline,
        hashtags: target.adaptedHashtags,
        landingPageUrl: post.landingPageUrl,
        format: target.format,
        mediaAssets: targetAssets.map((m) => ({
          id: m.id,
          mediaType: m.mediaType as "IMAGE" | "VIDEO",
          extension: m.extension,
          mimeType: m.mimeType,
          sizeBytes: m.sizeBytes,
          width: m.width,
          height: m.height,
          durationSeconds: m.durationSeconds,
          url: m.url
        })),
        simulateFailure: Boolean(acctMeta.simulateFailure)
      });

      if (result.success && result.externalPostId) {
        successCount += 1;
        await prisma.$transaction([
          prisma.contentPostPlatform.update({
            where: { id: target.id },
            data: {
              status: "PUBLISHED",
              errorMessage: null,
              publishedAt: result.publishedAt ?? new Date()
            }
          }),
          prisma.platformPostReference.upsert({
            where: { contentPostPlatformId: target.id },
            update: {
              externalPostId: result.externalPostId,
              externalUrl: result.externalUrl ?? null,
              platformStatus: "PUBLISHED"
            },
            create: {
              organizationId: params.organizationId,
              contentPostId: post.id,
              contentPostPlatformId: target.id,
              socialAccountId: target.socialAccountId,
              provider: target.provider,
              externalPostId: result.externalPostId,
              externalUrl: result.externalUrl ?? null,
              platformStatus: "PUBLISHED",
              rawMetadata: (result.rawResponse ?? undefined) as
                | Prisma.InputJsonValue
                | undefined
            }
          }),
          prisma.publishingResult.create({
            data: {
              organizationId: params.organizationId,
              publishingJobId: job.id,
              contentPostId: post.id,
              contentPostPlatformId: target.id,
              provider: target.provider,
              accountId: target.socialAccountId,
              status: "SUCCESS",
              externalId: result.externalPostId,
              externalUrl: result.externalUrl ?? null,
              responseSnapshot: (result.rawResponse ?? undefined) as
                | Prisma.InputJsonValue
                | undefined
            }
          })
        ]);
      } else {
        failureCount += 1;
        const errMsg =
          result.errorMessage || `Publishing failed on ${target.provider}`;
        await prisma.$transaction([
          prisma.contentPostPlatform.update({
            where: { id: target.id },
            data: {
              status: "FAILED",
              errorMessage: errMsg
            }
          }),
          prisma.publishingResult.create({
            data: {
              organizationId: params.organizationId,
              publishingJobId: job.id,
              contentPostId: post.id,
              contentPostPlatformId: target.id,
              provider: target.provider,
              accountId: target.socialAccountId,
              status: "FAILED",
              errorCode: result.errorCode ?? "PUBLISH_FAILED",
              errorMessage: errMsg
            }
          })
        ]);
      }
    } catch (err) {
      failureCount += 1;
      const errMsg =
        err instanceof Error ? err.message : "Unexpected provider error";
      await prisma.$transaction([
        prisma.contentPostPlatform.update({
          where: { id: target.id },
          data: {
            status: "FAILED",
            errorMessage: errMsg
          }
        }),
        prisma.publishingResult.create({
          data: {
            organizationId: params.organizationId,
            publishingJobId: job.id,
            contentPostId: post.id,
            contentPostPlatformId: target.id,
            provider: target.provider,
            accountId: target.socialAccountId,
            status: "FAILED",
            errorCode: "ADAPTER_EXCEPTION",
            errorMessage: errMsg
          }
        })
      ]);
    }

    const progress = Math.round(((idx + 1) / post.platforms.length) * 100);
    await prisma.publishingJob.update({
      where: { id: job.id },
      data: { progress }
    });
    emitOrganizationEvent(params.organizationId, "job.progress", {
      jobId: job.id,
      contentPostId: post.id,
      progress
    });
  }

  const finalPostStatus =
    failureCount === 0
      ? "PUBLISHED"
      : successCount > 0
        ? "PARTIALLY_PUBLISHED"
        : "FAILED";

  const finalJobStatus =
    failureCount === 0
      ? "COMPLETED"
      : successCount > 0
        ? "PARTIAL_FAILURE"
        : "FAILED";

  const [updatedJob, updatedPost] = await prisma.$transaction([
    prisma.publishingJob.update({
      where: { id: job.id },
      data: {
        status: finalJobStatus,
        progress: 100,
        completedAt: new Date(),
        resultSummary: {
          successCount,
          failureCount,
          finalPostStatus
        }
      },
      include: { results: true }
    }),
    prisma.contentPost.update({
      where: { id: post.id },
      data: {
        status: finalPostStatus,
        publishedAt: successCount > 0 ? new Date() : post.publishedAt
      },
      include: {
        platforms: { include: { platformPostRef: true, socialAccount: true } }
      }
    })
  ]);

  await createNotification({
    organizationId: params.organizationId,
    userId: params.actorUserId ?? post.createdById,
    type: failureCount > 0 ? "POST_FAILED" : "POST_PUBLISHED",
    title:
      finalPostStatus === "PUBLISHED"
        ? `Published "${post.title}" across ${successCount} platform(s)`
        : finalPostStatus === "PARTIALLY_PUBLISHED"
          ? `Partially published "${post.title}" (${successCount} succeeded, ${failureCount} failed)`
          : `Failed to publish "${post.title}"`,
    message:
      failureCount > 0
        ? `${successCount} destination(s) succeeded and were preserved; ${failureCount} destination(s) reported errors.`
        : `All ${successCount} destination(s) published cleanly.`,
    actionUrl: "/dashboard/published"
  });

  emitOrganizationEvent(params.organizationId, "post.published", {
    contentPostId: post.id,
    status: finalPostStatus,
    successCount,
    failureCount
  });

  return {
    deduplicated: false,
    job: updatedJob,
    post: updatedPost
  };
}

export async function scheduleOrganicContentPost(params: {
  organizationId: string;
  contentPostId: string;
  scheduledById: string;
  scheduledAtIso: string;
  timezone?: string;
  recurrenceRule?: string | null;
}) {
  // Verify approval BEFORE allowing post onto active publishing schedule
  await assertContentPostApprovedForPublish({
    organizationId: params.organizationId,
    contentPostId: params.contentPostId
  });

  const scheduledDateUtc = new Date(params.scheduledAtIso);
  if (Number.isNaN(scheduledDateUtc.getTime())) {
    throw new AppError(
      400,
      "INVALID_SCHEDULE_TIMESTAMP",
      "Invalid ISO 8601 scheduling timestamp"
    );
  }

  const schedule = await prisma.$transaction(async (tx) => {
    const created = await tx.publishingSchedule.create({
      data: {
        organizationId: params.organizationId,
        contentPostId: params.contentPostId,
        scheduledById: params.scheduledById,
        scheduledAt: scheduledDateUtc, // Stored strictly in UTC
        timezone: params.timezone || "UTC",
        recurrenceRule: params.recurrenceRule ?? null,
        status: "ACTIVE"
      }
    });

    await tx.contentPost.update({
      where: { id: params.contentPostId },
      data: { status: "SCHEDULED" }
    });

    await tx.contentPostPlatform.updateMany({
      where: {
        contentPostId: params.contentPostId,
        status: { in: ["PENDING", "VALIDATED"] }
      },
      data: { status: "SCHEDULED" }
    });

    return created;
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.scheduledById,
    action: "CONTENT_POST_SCHEDULED",
    entityType: "PublishingSchedule",
    entityId: schedule.id,
    metadata: {
      scheduledAtUtc: schedule.scheduledAt.toISOString(),
      timezone: schedule.timezone
    }
  });

  return schedule;
}

/**
 * Executed persistently by the dedicated Node.js background worker without any open browser.
 */
export async function processDueScheduledPosts(now = new Date()): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  const dueSchedules = await prisma.publishingSchedule.findMany({
    where: {
      status: "ACTIVE",
      scheduledAt: { lte: now }
    },
    orderBy: { scheduledAt: "asc" },
    take: 25
  });

  let succeeded = 0;
  let failed = 0;

  for (const sched of dueSchedules) {
    // Atomic claim so multiple workers cannot double-run the same schedule
    const claimed = await prisma.publishingSchedule.updateMany({
      where: { id: sched.id, status: "ACTIVE" },
      data: { status: "EXECUTING" }
    });
    if (claimed.count === 0) continue;

    try {
      const outcome = await executeContentPostPublishing({
        organizationId: sched.organizationId,
        contentPostId: sched.contentPostId,
        idempotencyKey: `schedule:${sched.id}`,
        actorUserId: sched.scheduledById
      });

      const ok =
        outcome.post.status === "PUBLISHED" ||
        outcome.post.status === "PARTIALLY_PUBLISHED";

      await prisma.publishingSchedule.update({
        where: { id: sched.id },
        data: {
          status: ok ? "COMPLETED" : "FAILED",
          executedAt: new Date()
        }
      });

      // If recurring weekly, enqueue next slot
      if (ok && sched.recurrenceRule === "WEEKLY") {
        const nextUtc = new Date(
          sched.scheduledAt.getTime() + 7 * 24 * 60 * 60 * 1000
        );
        await prisma.publishingSchedule.create({
          data: {
            organizationId: sched.organizationId,
            contentPostId: sched.contentPostId,
            scheduledById: sched.scheduledById,
            scheduledAt: nextUtc,
            timezone: sched.timezone,
            recurrenceRule: sched.recurrenceRule,
            status: "ACTIVE"
          }
        });
      }

      if (ok) succeeded += 1;
      else failed += 1;
    } catch {
      failed += 1;
      await prisma.publishingSchedule.update({
        where: { id: sched.id },
        data: {
          status: "FAILED",
          executedAt: new Date()
        }
      });
    }
  }

  return {
    processed: dueSchedules.length,
    succeeded,
    failed
  };
}
