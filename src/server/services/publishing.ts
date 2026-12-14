import { randomUUID } from "node:crypto";
import { prisma } from "@/server/db/client";
import {
  AppError,
  ErrorCodeRegistry,
  StructuredLogger
} from "@/server/errors";
import {
  SOCIAL_CAPABILITY_REGISTRY,
  type SocialProviderKey
} from "@/server/providers/capabilities";
import { getSocialPublishingProvider } from "@/server/providers/social/adapters";
import {
  isSandboxProviderSimulationEnabled,
  liveSocialPublishingUnavailable,
  sandboxProviderSimulationUnavailable
} from "@/server/providers/integration-safety";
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
        ...(existing.status.startsWith("SANDBOX_") ? { status: "DRAFT" } : {}),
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
            adaptedHeadline: nextHeadline,
            ...(p.status.startsWith("SANDBOX_") ? { status: "PENDING" } : {})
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

export async function assertOrganicPostSandboxPublishingAllowed(params: {
  organizationId: string;
  contentPostId: string;
}) {
  const approvedPost = await assertContentPostApprovedForPublish(params);
  const { post } = approvedPost;

  if (post.platforms.length === 0) {
    throw new AppError(
      400,
      "NO_PLATFORMS_SELECTED",
      "Select at least one destination before publishing or scheduling this post."
    );
  }

  const hasCrossTenantDestination = post.platforms.some(
    (target) =>
      target.organizationId !== params.organizationId ||
      target.socialAccount.organizationId !== params.organizationId ||
      target.socialAccount.socialConnection.organizationId !==
        params.organizationId
  );
  if (hasCrossTenantDestination) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "One or more selected destinations are not available in this organization."
    );
  }

  const connectionNotReady = post.platforms.some(
    (target) => target.socialAccount.socialConnection.status !== "CONNECTED"
  );
  if (connectionNotReady) {
    throw new AppError(
      409,
      "SOCIAL_CONNECTION_NOT_READY",
      "Reconnect the selected destination before publishing or scheduling."
    );
  }

  const hasLiveDestination = post.platforms.some(
    (target) => target.socialAccount.socialConnection.isSandbox !== true
  );
  if (hasLiveDestination) {
    throw liveSocialPublishingUnavailable();
  }
  if (!isSandboxProviderSimulationEnabled()) {
    throw sandboxProviderSimulationUnavailable();
  }

  return approvedPost;
}

export async function executeContentPostPublishing(params: {
  organizationId: string;
  contentPostId: string;
  idempotencyKey?: string;
  actorUserId?: string | null;
}) {
  // Independent server/worker verification of approval and destination mode.
  // Live adapters stay unreachable until their provider-specific flows are verified.
  const { post, liveHash } = await assertOrganicPostSandboxPublishingAllowed({
    organizationId: params.organizationId,
    contentPostId: params.contentPostId
  });

  const resolvedIdempotencyKey =
    params.idempotencyKey || `publish:${post.id}:${liveHash}`;

  const existingJob = await prisma.publishingJob.findUnique({
    where: { idempotencyKey: resolvedIdempotencyKey },
    include: { results: true }
  });

  if (
    existingJob &&
    ["COMPLETED", "SANDBOX_SIMULATED"].includes(existingJob.status)
  ) {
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
  let liveSuccessCount = 0;
  let sandboxSuccessCount = 0;
  let failureCount = 0;
  let liveFailureCount = 0;
  let sandboxFailureCount = 0;

  for (let idx = 0; idx < post.platforms.length; idx++) {
    const target = post.platforms[idx];
    const conn = target.socialAccount.socialConnection;

    // Do not rerun destinations already delivered or sandbox-simulated.
    const existingRef = await prisma.platformPostReference.findUnique({
      where: { contentPostPlatformId: target.id }
    });
    const existingMetadata = existingRef?.rawMetadata as
      | { mode?: unknown }
      | null;
    const existingWasSandbox = Boolean(
      existingRef &&
        (conn.isSandbox ||
          target.status === "SANDBOX_SIMULATED" ||
          existingRef.platformStatus === "SANDBOX_SIMULATED" ||
          existingMetadata?.mode === "sandbox" ||
          existingRef.externalPostId.startsWith("sbx_")
        )
    );

    if (existingRef) {
      successCount += 1;
      if (existingWasSandbox) sandboxSuccessCount += 1;
      else liveSuccessCount += 1;
      await prisma.$transaction([
        prisma.contentPostPlatform.update({
          where: { id: target.id },
          data: {
            status: existingWasSandbox ? "SANDBOX_SIMULATED" : "PUBLISHED",
            ...(existingWasSandbox ? { publishedAt: null } : {})
          }
        }),
        prisma.platformPostReference.update({
          where: { id: existingRef.id },
          data: {
            platformStatus: existingWasSandbox
              ? "SANDBOX_SIMULATED"
              : "PUBLISHED",
            ...(existingWasSandbox
              ? { externalUrl: null, publishedAt: null }
              : {})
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
            status: existingWasSandbox
              ? "SKIPPED_ALREADY_SIMULATED"
              : "SKIPPED_ALREADY_PUBLISHED",
            externalId: existingRef.externalPostId,
            externalUrl: existingWasSandbox ? null : existingRef.externalUrl
          }
        })
      ]);
      continue;
    }

    try {
      const adapter = getSocialPublishingProvider(
        target.provider as SocialProviderKey
      );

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
        // Destination mode comes only from the tenant-owned connection record;
        // provider response metadata must never relabel a live destination.
        const isSandboxResult = conn.isSandbox;
        const successfulStatus = isSandboxResult
          ? "SANDBOX_SIMULATED"
          : "PUBLISHED";
        const publicationTime = isSandboxResult
          ? null
          : result.publishedAt ?? new Date();
        await prisma.$transaction([
          prisma.contentPostPlatform.update({
            where: { id: target.id },
            data: {
              status: successfulStatus,
              errorMessage: null,
              publishedAt: publicationTime
            }
          }),
          prisma.platformPostReference.upsert({
            where: { contentPostPlatformId: target.id },
            update: {
              externalPostId: result.externalPostId,
              externalUrl: isSandboxResult ? null : result.externalUrl ?? null,
              platformStatus: successfulStatus,
              publishedAt: publicationTime,
              rawMetadata: (result.rawResponse ?? undefined) as
                | Prisma.InputJsonValue
                | undefined
            },
            create: {
              organizationId: params.organizationId,
              contentPostId: post.id,
              contentPostPlatformId: target.id,
              socialAccountId: target.socialAccountId,
              provider: target.provider,
              externalPostId: result.externalPostId,
              externalUrl: isSandboxResult ? null : result.externalUrl ?? null,
              platformStatus: successfulStatus,
              publishedAt: publicationTime,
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
              status: isSandboxResult ? "SANDBOX_SIMULATED" : "SUCCESS",
              externalId: result.externalPostId,
              externalUrl: isSandboxResult ? null : result.externalUrl ?? null,
              responseSnapshot: (result.rawResponse ?? undefined) as
                | Prisma.InputJsonValue
                | undefined
            }
          })
        ]);
        successCount += 1;
        if (isSandboxResult) sandboxSuccessCount += 1;
        else liveSuccessCount += 1;
      } else {
        failureCount += 1;
        if (conn.isSandbox) sandboxFailureCount += 1;
        else liveFailureCount += 1;
        const errMsg =
          result.errorMessage || `Publishing failed on ${target.provider}`;
        const failureStatus = conn.isSandbox ? "SANDBOX_FAILED" : "FAILED";
        await prisma.$transaction([
          prisma.contentPostPlatform.update({
            where: { id: target.id },
            data: {
              status: failureStatus,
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
              status: failureStatus,
              errorCode: conn.isSandbox
                ? "SANDBOX_SIMULATION_FAILED"
                : result.errorCode ?? "PUBLISH_FAILED",
              errorMessage: errMsg
            }
          })
        ]);
      }
    } catch (err) {
      failureCount += 1;
      if (conn.isSandbox) sandboxFailureCount += 1;
      else liveFailureCount += 1;
      const failureStatus = conn.isSandbox ? "SANDBOX_FAILED" : "FAILED";
      const errMsg = conn.isSandbox
        ? "Sandbox simulation failed; no external platform delivery occurred."
        : err instanceof Error
          ? err.message
          : "Unexpected provider error";
      await prisma.$transaction([
        prisma.contentPostPlatform.update({
          where: { id: target.id },
          data: {
            status: failureStatus,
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
            status: failureStatus,
            errorCode: conn.isSandbox
              ? "SANDBOX_SIMULATION_FAILED"
              : "ADAPTER_EXCEPTION",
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
      ? sandboxSuccessCount > 0
        ? liveSuccessCount > 0
          ? "PARTIALLY_PUBLISHED"
          : "SANDBOX_SIMULATED"
        : "PUBLISHED"
      : successCount > 0
        ? liveSuccessCount > 0
          ? "PARTIALLY_PUBLISHED"
          : "SANDBOX_PARTIAL"
        : liveFailureCount > 0
          ? "FAILED"
          : "SANDBOX_FAILED";

  const finalJobStatus =
    failureCount === 0
      ? sandboxSuccessCount > 0 && liveSuccessCount === 0
        ? "SANDBOX_SIMULATED"
        : "COMPLETED"
      : successCount > 0
        ? liveSuccessCount === 0 && liveFailureCount === 0
          ? "SANDBOX_PARTIAL"
          : "PARTIAL_FAILURE"
        : liveFailureCount > 0
          ? "FAILED"
          : "SANDBOX_FAILED";

  const [updatedJob, updatedPost] = await prisma.$transaction([
    prisma.publishingJob.update({
      where: { id: job.id },
      data: {
        status: finalJobStatus,
        progress: 100,
        completedAt: new Date(),
        resultSummary: {
          successCount,
          liveSuccessCount,
          sandboxSuccessCount,
          failureCount,
          liveFailureCount,
          sandboxFailureCount,
          finalPostStatus
        }
      },
      include: { results: true }
    }),
    prisma.contentPost.update({
      where: { id: post.id },
      data: {
        status: finalPostStatus,
        publishedAt: liveSuccessCount > 0 ? new Date() : post.publishedAt
      },
      include: {
        platforms: { include: { platformPostRef: true, socialAccount: true } }
      }
    })
  ]);

  const sandboxOnlyRun =
    liveSuccessCount === 0 &&
    liveFailureCount === 0 &&
    sandboxSuccessCount + sandboxFailureCount > 0;
  const notificationTitle =
    finalPostStatus === "SANDBOX_SIMULATED"
      ? `Sandbox simulation completed for "${post.title}"`
      : finalPostStatus === "SANDBOX_PARTIAL"
        ? `Sandbox test partially completed for "${post.title}"`
        : finalPostStatus === "SANDBOX_FAILED"
          ? `Sandbox test failed for "${post.title}"`
          : finalPostStatus === "PUBLISHED"
            ? `Published "${post.title}" across ${liveSuccessCount} platform(s)`
            : finalPostStatus === "PARTIALLY_PUBLISHED"
              ? `Partial delivery result for "${post.title}"`
              : `Failed to publish "${post.title}"`;
  const notificationMessage = sandboxOnlyRun
    ? `${sandboxSuccessCount} sandbox destination(s) were simulated and ${sandboxFailureCount} sandbox simulation(s) failed. No content was sent to an external platform.`
    : sandboxSuccessCount > 0
      ? `${liveSuccessCount} live destination(s) delivered, ${sandboxSuccessCount} sandbox destination(s) simulated without external delivery, and ${failureCount} destination(s) failed.`
      : failureCount > 0
        ? `${liveSuccessCount} live destination(s) succeeded and were preserved; ${failureCount} destination(s) reported errors.`
        : `${liveSuccessCount} destination(s) were delivered to connected platforms.`;
  const notificationType =
    finalPostStatus === "SANDBOX_SIMULATED"
      ? "POST_SANDBOX_SIMULATED"
      : finalPostStatus === "SANDBOX_PARTIAL"
        ? "POST_SANDBOX_PARTIAL"
        : finalPostStatus === "SANDBOX_FAILED"
          ? "POST_SANDBOX_FAILED"
          : failureCount > 0
            ? "POST_FAILED"
            : "POST_PUBLISHED";

  await createNotification({
    organizationId: params.organizationId,
    userId: params.actorUserId ?? post.createdById,
    type: notificationType,
    title: notificationTitle,
    message: notificationMessage,
    actionUrl: "/dashboard/published"
  });

  const postEvent =
    finalPostStatus === "SANDBOX_SIMULATED"
      ? "post.sandbox_simulated"
      : finalPostStatus === "SANDBOX_PARTIAL"
        ? "post.sandbox_partial"
        : finalPostStatus === "SANDBOX_FAILED"
          ? "post.sandbox_failed"
          : "post.published";
  emitOrganizationEvent(
    params.organizationId,
    postEvent,
    {
      contentPostId: post.id,
      status: finalPostStatus,
      successCount,
      liveSuccessCount,
      sandboxSuccessCount,
      failureCount
    }
  );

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
  // Verify approval and enforce sandbox-only delivery before an active
  // background schedule or pg-boss job can be created.
  await assertOrganicPostSandboxPublishingAllowed({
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

  if (params.recurrenceRule) {
    throw new AppError(
      409,
      "SANDBOX_RECURRENCE_UNAVAILABLE",
      "Recurring live schedules are disabled; sandbox simulations are one-time only."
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

      const postStatus = outcome.post.status;
      const delivered =
        postStatus === "PUBLISHED" || postStatus === "PARTIALLY_PUBLISHED";
      const scheduleStatus =
        postStatus === "SANDBOX_SIMULATED"
          ? "SANDBOX_SIMULATED"
          : postStatus === "SANDBOX_PARTIAL"
            ? "SANDBOX_PARTIAL"
            : postStatus === "SANDBOX_FAILED"
              ? "SANDBOX_FAILED"
              : postStatus === "PARTIALLY_PUBLISHED"
                ? "PARTIALLY_PUBLISHED"
                : postStatus === "PUBLISHED"
                  ? "COMPLETED"
                  : "FAILED";
      const completed =
        scheduleStatus === "COMPLETED" ||
        scheduleStatus === "SANDBOX_SIMULATED";
      const hasScheduleFailure = !completed;
      const rawFailureCode = hasScheduleFailure
        ? outcome.job.results.find((result) => result.errorCode)?.errorCode
        : null;
      const failureCode = rawFailureCode && ErrorCodeRegistry[rawFailureCode]
        ? rawFailureCode
        : hasScheduleFailure
          ? "SCHEDULED_PUBLISH_FAILED"
          : null;
      const failureReferenceId = hasScheduleFailure ? randomUUID() : null;

      if (hasScheduleFailure && failureCode && failureReferenceId) {
        const definition = ErrorCodeRegistry[failureCode];
        StructuredLogger.logError({
          level: "error",
          code: failureCode,
          category: definition.category,
          severity: definition.severity,
          referenceId: failureReferenceId,
          requestId: failureReferenceId,
          correlationId: failureReferenceId,
          operation: "scheduled-publishing.process",
          statusCode: definition.status,
          message: definition.message,
          jobId: sched.id
        });
      }

      await prisma.publishingSchedule.update({
        where: { id: sched.id },
        data: {
          status: scheduleStatus,
          executedAt: new Date(),
          lastErrorCode: failureCode,
          errorReferenceId: failureReferenceId
        }
      });

      // Only real delivery creates a recurring slot; sandbox runs are isolated tests.
      if (delivered && sched.recurrenceRule === "WEEKLY") {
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

      if (completed) succeeded += 1;
      else failed += 1;
    } catch (error) {
      failed += 1;
      const referenceId = randomUUID();
      const appError = error instanceof AppError ? error : null;
      const registeredCode =
        appError && ErrorCodeRegistry[appError.code]
          ? appError.code
          : "SCHEDULED_PUBLISH_FAILED";
      const definition = ErrorCodeRegistry[registeredCode];

      StructuredLogger.logError({
        level: "error",
        code: registeredCode,
        category: appError?.category ?? definition.category,
        severity: appError?.severity ?? definition.severity,
        referenceId,
        requestId: referenceId,
        correlationId: referenceId,
        operation: "scheduled-publishing.process",
        statusCode: appError?.statusCode ?? definition.status,
        message: definition.message,
        jobId: sched.id,
        ...(appError?.provider ? { provider: appError.provider } : {}),
        technical: {
          errorType: error instanceof Error ? error.name : "UnknownError"
        }
      });

      await prisma.publishingSchedule.update({
        where: { id: sched.id },
        data: {
          status: "FAILED",
          executedAt: new Date(),
          lastErrorCode: registeredCode,
          errorReferenceId: referenceId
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
