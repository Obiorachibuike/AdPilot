import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import { computeContentHash } from "@/server/security/crypto";
import { recordAuditLog } from "@/server/services/audit";
import { emitOrganizationEvent } from "@/server/services/events";
import { createNotification } from "@/server/services/notifications";
import type { Prisma } from "@prisma/client";

export function buildPostSnapshotPayload(post: {
  title: string;
  caption: string;
  headline?: string | null;
  description?: string | null;
  cta?: string | null;
  hashtags: string[];
  landingPageUrl?: string | null;
  mediaAssetIds: string[];
  socialAccountIds: string[];
}) {
  return {
    title: post.title,
    caption: post.caption,
    headline: post.headline ?? null,
    description: post.description ?? null,
    cta: post.cta ?? null,
    hashtags: [...post.hashtags],
    landingPageUrl: post.landingPageUrl ?? null,
    mediaAssetIds: [...post.mediaAssetIds].sort(),
    socialAccountIds: [...post.socialAccountIds].sort()
  };
}

export function buildCampaignSnapshotPayload(campaign: {
  name: string;
  objective: string;
  currency: string;
  biddingStrategy: string;
  bidAmount?: number | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  budgets: Array<{ budgetType: string; amount: number; currency: string }>;
  platforms: Array<{
    advertisingAccountId: string;
    provider: string;
    placements: string[];
  }>;
}) {
  return {
    name: campaign.name,
    objective: campaign.objective,
    currency: campaign.currency,
    biddingStrategy: campaign.biddingStrategy,
    bidAmount: campaign.bidAmount ?? null,
    startDate: campaign.startDate
      ? new Date(campaign.startDate).toISOString()
      : null,
    endDate: campaign.endDate ? new Date(campaign.endDate).toISOString() : null,
    budgets: campaign.budgets.map((b) => ({
      budgetType: b.budgetType,
      amount: Number(b.amount),
      currency: b.currency
    })),
    platforms: [...campaign.platforms]
      .sort((a, b) =>
        a.advertisingAccountId.localeCompare(b.advertisingAccountId)
      )
      .map((p) => ({
        advertisingAccountId: p.advertisingAccountId,
        provider: p.provider,
        placements: [...p.placements].sort()
      }))
  };
}

export async function submitContentPostForApproval(params: {
  organizationId: string;
  contentPostId: string;
  requestedById: string;
  assignedApproverId?: string | null;
  notes?: string;
}) {
  const post = await prisma.contentPost.findFirst({
    where: { id: params.contentPostId, organizationId: params.organizationId },
    include: { platforms: true }
  });
  if (!post) {
    throw new AppError(404, "POST_NOT_FOUND", "Content post not found");
  }

  const snapshot = buildPostSnapshotPayload({
    title: post.title,
    caption: post.caption,
    headline: post.headline,
    description: post.description,
    cta: post.cta,
    hashtags: post.hashtags,
    landingPageUrl: post.landingPageUrl,
    mediaAssetIds: post.mediaAssetIds,
    socialAccountIds: post.platforms.map((p) => p.socialAccountId)
  });
  const contentHash = computeContentHash(snapshot);

  const request = await prisma.$transaction(async (tx) => {
    await tx.approvalRequest.updateMany({
      where: {
        contentPostId: post.id,
        status: "PENDING"
      },
      data: {
        status: "SUPERSEDED",
        invalidatedAt: new Date(),
        invalidationReason: "NEW_SUBMISSION"
      }
    });

    const created = await tx.approvalRequest.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: post.workspaceId,
        clientId: post.clientId,
        targetType: "CONTENT_POST",
        contentPostId: post.id,
        requestedById: params.requestedById,
        assignedApproverId: params.assignedApproverId ?? null,
        status: "PENDING",
        contentHash,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
        notes: params.notes ?? null
      }
    });

    await tx.approvalEvent.create({
      data: {
        organizationId: params.organizationId,
        approvalRequestId: created.id,
        actorId: params.requestedById,
        action: "SUBMITTED",
        contentHash,
        comment: params.notes ?? "Submitted content post for approval"
      }
    });

    await tx.contentPost.update({
      where: { id: post.id },
      data: {
        status: "PENDING_APPROVAL",
        contentHash
      }
    });

    return created;
  });

  await createNotification({
    organizationId: params.organizationId,
    userId: params.assignedApproverId ?? null,
    type: "APPROVAL_REQUIRED",
    title: `Approval required: ${post.title}`,
    message: `Post "${post.title}" has been submitted for review.`,
    actionUrl: "/dashboard/approvals"
  });

  emitOrganizationEvent(params.organizationId, "approval.updated", {
    approvalRequestId: request.id,
    status: "PENDING"
  });

  return request;
}

export async function submitCampaignForApproval(params: {
  organizationId: string;
  campaignId: string;
  requestedById: string;
  assignedApproverId?: string | null;
  notes?: string;
}) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    include: { budgets: true, platforms: true }
  });
  if (!campaign) {
    throw new AppError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
  }

  const snapshot = buildCampaignSnapshotPayload({
    name: campaign.name,
    objective: campaign.objective,
    currency: campaign.currency,
    biddingStrategy: campaign.biddingStrategy,
    bidAmount: campaign.bidAmount ? Number(campaign.bidAmount) : null,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    budgets: campaign.budgets.map((b) => ({
      budgetType: b.budgetType,
      amount: Number(b.amount),
      currency: b.currency
    })),
    platforms: campaign.platforms.map((p) => ({
      advertisingAccountId: p.advertisingAccountId,
      provider: p.provider,
      placements: p.placements
    }))
  });
  const contentHash = computeContentHash(snapshot);

  const request = await prisma.$transaction(async (tx) => {
    await tx.approvalRequest.updateMany({
      where: { campaignId: campaign.id, status: "PENDING" },
      data: {
        status: "SUPERSEDED",
        invalidatedAt: new Date(),
        invalidationReason: "NEW_SUBMISSION"
      }
    });

    const created = await tx.approvalRequest.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: campaign.workspaceId,
        clientId: campaign.clientId,
        targetType: "CAMPAIGN",
        campaignId: campaign.id,
        requestedById: params.requestedById,
        assignedApproverId: params.assignedApproverId ?? null,
        status: "PENDING",
        contentHash,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
        notes: params.notes ?? null
      }
    });

    await tx.approvalEvent.create({
      data: {
        organizationId: params.organizationId,
        approvalRequestId: created.id,
        actorId: params.requestedById,
        action: "SUBMITTED",
        contentHash,
        comment: params.notes ?? "Submitted paid campaign for approval"
      }
    });

    await tx.campaign.update({
      where: { id: campaign.id },
      data: {
        status: "PENDING_APPROVAL",
        contentHash,
        finalConfirmedAt: null,
        finalConfirmedById: null,
        finalConfirmationHash: null
      }
    });

    return created;
  });

  await createNotification({
    organizationId: params.organizationId,
    userId: params.assignedApproverId ?? null,
    type: "APPROVAL_REQUIRED",
    title: `Paid campaign approval required: ${campaign.name}`,
    message: `Campaign "${campaign.name}" requires approval and final confirmation before activation.`,
    actionUrl: "/dashboard/approvals"
  });

  return request;
}

export async function decideApprovalRequest(params: {
  organizationId: string;
  approvalRequestId: string;
  decidedById: string;
  decision: "APPROVED" | "REJECTED" | "REVISION_REQUESTED";
  comment?: string;
}) {
  const reqRecord = await prisma.approvalRequest.findFirst({
    where: {
      id: params.approvalRequestId,
      organizationId: params.organizationId
    }
  });
  if (!reqRecord) {
    throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found");
  }
  if (reqRecord.status !== "PENDING") {
    throw new AppError(
      400,
      "APPROVAL_NOT_PENDING",
      `Cannot decide an approval request in status ${reqRecord.status}`
    );
  }

  // Verify underlying entity has not changed since submission
  if (reqRecord.contentPostId) {
    const post = await prisma.contentPost.findUnique({
      where: { id: reqRecord.contentPostId },
      include: { platforms: true }
    });
    if (!post) {
      throw new AppError(404, "POST_NOT_FOUND", "Associated post not found");
    }
    const liveHash = computeContentHash(
      buildPostSnapshotPayload({
        title: post.title,
        caption: post.caption,
        headline: post.headline,
        description: post.description,
        cta: post.cta,
        hashtags: post.hashtags,
        landingPageUrl: post.landingPageUrl,
        mediaAssetIds: post.mediaAssetIds,
        socialAccountIds: post.platforms.map((p) => p.socialAccountId)
      })
    );
    if (liveHash !== reqRecord.contentHash) {
      throw new AppError(
        409,
        "APPROVAL_SNAPSHOT_STALE",
        "Content was modified after submission; please submit a fresh approval request."
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const decided = await tx.approvalRequest.update({
      where: { id: reqRecord.id },
      data: {
        status: params.decision,
        decidedById: params.decidedById,
        decidedAt: new Date()
      }
    });

    await tx.approvalEvent.create({
      data: {
        organizationId: params.organizationId,
        approvalRequestId: reqRecord.id,
        actorId: params.decidedById,
        action: params.decision,
        contentHash: reqRecord.contentHash,
        comment: params.comment ?? null
      }
    });

    if (reqRecord.contentPostId) {
      await tx.contentPost.update({
        where: { id: reqRecord.contentPostId },
        data: {
          status:
            params.decision === "APPROVED"
              ? "APPROVED"
              : params.decision === "REJECTED"
                ? "REJECTED"
                : "DRAFT",
          approvedContentHash:
            params.decision === "APPROVED" ? reqRecord.contentHash : null
        }
      });
    }

    if (reqRecord.campaignId) {
      await tx.campaign.update({
        where: { id: reqRecord.campaignId },
        data: {
          status:
            params.decision === "APPROVED"
              ? "APPROVED"
              : params.decision === "REJECTED"
                ? "REJECTED"
                : "DRAFT",
          approvedContentHash:
            params.decision === "APPROVED" ? reqRecord.contentHash : null,
          finalConfirmedAt: null,
          finalConfirmedById: null,
          finalConfirmationHash: null
        }
      });
    }

    if (reqRecord.advertisementId) {
      await tx.advertisement.update({
        where: { id: reqRecord.advertisementId },
        data: {
          status:
            params.decision === "APPROVED"
              ? "APPROVED"
              : params.decision === "REJECTED"
                ? "REJECTED"
                : "DRAFT",
          approvedContentHash:
            params.decision === "APPROVED" ? reqRecord.contentHash : null
        }
      });
    }

    return decided;
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.decidedById,
    action: `APPROVAL_${params.decision}`,
    entityType: reqRecord.targetType,
    entityId:
      reqRecord.contentPostId ??
      reqRecord.campaignId ??
      reqRecord.advertisementId ??
      reqRecord.id,
    metadata: {
      approvalRequestId: reqRecord.id,
      contentHash: reqRecord.contentHash
    }
  });

  if (params.decision === "REJECTED" && reqRecord.campaignId) {
    await createNotification({
      organizationId: params.organizationId,
      userId: reqRecord.requestedById,
      type: "CAMPAIGN_REJECTED",
      title: "Paid campaign approval rejected",
      message: params.comment || "Your paid campaign was rejected during review.",
      actionUrl: "/dashboard/campaigns"
    });
  }

  emitOrganizationEvent(params.organizationId, "approval.updated", {
    approvalRequestId: updated.id,
    status: updated.status
  });

  return updated;
}

export async function invalidatePostApprovalsOnMaterialEdit(params: {
  organizationId: string;
  contentPostId: string;
  actorUserId?: string | null;
  newContentHash: string;
}): Promise<boolean> {
  const activeApprovals = await prisma.approvalRequest.findMany({
    where: {
      organizationId: params.organizationId,
      contentPostId: params.contentPostId,
      status: { in: ["APPROVED", "PENDING"] }
    }
  });

  const stale = activeApprovals.filter(
    (a) => a.contentHash !== params.newContentHash
  );
  if (stale.length === 0) return false;

  await prisma.$transaction(async (tx) => {
    for (const reqItem of stale) {
      await tx.approvalRequest.update({
        where: { id: reqItem.id },
        data: {
          status: "SUPERSEDED",
          invalidatedAt: new Date(),
          invalidationReason: "MATERIAL_CONTENT_MODIFIED_AFTER_APPROVAL"
        }
      });
      await tx.approvalEvent.create({
        data: {
          organizationId: params.organizationId,
          approvalRequestId: reqItem.id,
          actorId: params.actorUserId ?? null,
          action: "INVALIDATED_BY_EDIT",
          contentHash: params.newContentHash,
          comment:
            "Previous approval automatically invalidated due to material edit."
        }
      });
    }

    await tx.contentPost.update({
      where: { id: params.contentPostId },
      data: {
        status: "DRAFT",
        approvedContentHash: null
      }
    });

    await tx.publishingSchedule.updateMany({
      where: {
        contentPostId: params.contentPostId,
        status: "ACTIVE"
      },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date()
      }
    });
  });

  return true;
}

export async function assertContentPostApprovedForPublish(params: {
  organizationId: string;
  contentPostId: string;
}): Promise<{
  post: Awaited<ReturnType<typeof prisma.contentPost.findFirstOrThrow>> & {
    platforms: Array<
      Awaited<ReturnType<typeof prisma.contentPostPlatform.findFirstOrThrow>> & {
        socialAccount: Awaited<
          ReturnType<typeof prisma.socialAccount.findFirstOrThrow>
        > & {
          socialConnection: Awaited<
            ReturnType<typeof prisma.socialConnection.findFirstOrThrow>
          >;
        };
      }
    >;
  };
  liveHash: string;
}> {
  const org = await prisma.organization.findUnique({
    where: { id: params.organizationId }
  });
  if (!org) {
    throw new AppError(404, "ORG_NOT_FOUND", "Organization not found");
  }

  const post = await prisma.contentPost.findFirst({
    where: { id: params.contentPostId, organizationId: params.organizationId },
    include: {
      platforms: {
        include: {
          socialAccount: {
            include: {
              socialConnection: true
            }
          }
        }
      }
    }
  });

  if (!post) {
    throw new AppError(404, "POST_NOT_FOUND", "Content post not found");
  }

  const liveHash = computeContentHash(
    buildPostSnapshotPayload({
      title: post.title,
      caption: post.caption,
      headline: post.headline,
      description: post.description,
      cta: post.cta,
      hashtags: post.hashtags,
      landingPageUrl: post.landingPageUrl,
      mediaAssetIds: post.mediaAssetIds,
      socialAccountIds: post.platforms.map((p) => p.socialAccountId)
    })
  );

  if (org.requireApprovalForOrganic) {
    const validApproval = await prisma.approvalRequest.findFirst({
      where: {
        organizationId: params.organizationId,
        contentPostId: post.id,
        status: "APPROVED",
        invalidatedAt: null
      },
      orderBy: { decidedAt: "desc" }
    });

    if (
      !validApproval ||
      validApproval.contentHash !== liveHash ||
      post.approvedContentHash !== liveHash ||
      post.status === "DRAFT" ||
      post.status === "PENDING_APPROVAL" ||
      post.status === "REJECTED"
    ) {
      throw new AppError(
        403,
        "APPROVAL_REQUIRED_BEFORE_PUBLISH",
        "Publication blocked: content post does not have a valid matching approval snapshot."
      );
    }
  }

  return { post, liveHash };
}
