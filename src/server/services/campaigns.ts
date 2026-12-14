import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import type { AdsProviderKey } from "@/server/providers/capabilities";
import { getAdvertisingProvider } from "@/server/providers/ads/adapters";
import {
  isSandboxProviderSimulationEnabled,
  liveAdCampaignActivationUnavailable,
  liveAdCampaignPauseUnavailable,
  sandboxProviderSimulationUnavailable
} from "@/server/providers/integration-safety";
import { computeContentHash, decryptSecret } from "@/server/security/crypto";
import { sanitizePlainText } from "@/server/security/sanitize";
import { buildCampaignSnapshotPayload } from "@/server/services/approvals";
import { recordAuditLog } from "@/server/services/audit";
import { emitOrganizationEvent } from "@/server/services/events";
import type { Prisma } from "@prisma/client";

export async function createPaidCampaign(params: {
  organizationId: string;
  createdById: string;
  workspaceId?: string | null;
  clientId?: string | null;
  brandId?: string | null;
  name: string;
  objective:
    | "AWARENESS"
    | "TRAFFIC"
    | "ENGAGEMENT"
    | "LEADS"
    | "SALES"
    | "APP_INSTALLS"
    | "VIDEO_VIEWS"
    | "MESSAGES"
    | "CONVERSIONS";
  budgetType: "DAILY" | "LIFETIME";
  budgetAmount: number;
  currency?: string;
  biddingStrategy?: string;
  bidAmount?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  advertisingAccountIds: string[];
  placements?: string[];
  audience?: {
    name?: string;
    locations?: string[];
    ageMin?: number;
    ageMax?: number;
    genders?: string[];
    interests?: string[];
  };
  adGroupName?: string;
  creativeHeadline?: string;
  creativeBody?: string;
  creativeCta?: string;
  landingUrl?: string;
  mediaAssetId?: string | null;
}) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: params.organizationId }
  });

  if (org.emergencyStopActive) {
    throw new AppError(
      403,
      "EMERGENCY_STOP_ACTIVE",
      "Organization emergency ad-spend stop is active; resolve before creating campaigns."
    );
  }

  if (
    params.budgetType === "DAILY" &&
    params.budgetAmount > Number(org.maxDailyBudget)
  ) {
    throw new AppError(
      400,
      "BUDGET_EXCEEDS_DAILY_LIMIT",
      `Daily budget ($${params.budgetAmount}) exceeds organization safety cap ($${Number(org.maxDailyBudget)}/day).`
    );
  }

  if (params.budgetAmount > Number(org.maxCampaignBudget)) {
    throw new AppError(
      400,
      "BUDGET_EXCEEDS_CAMPAIGN_LIMIT",
      `Budget ($${params.budgetAmount}) exceeds organization max campaign limit ($${Number(org.maxCampaignBudget)}).`
    );
  }

  if (!params.advertisingAccountIds.length) {
    throw new AppError(
      400,
      "NO_AD_ACCOUNTS_SELECTED",
      "Select at least one connected advertising account"
    );
  }

  const adAccounts = await prisma.advertisingAccount.findMany({
    where: {
      id: { in: params.advertisingAccountIds },
      organizationId: params.organizationId
    }
  });

  if (adAccounts.length !== params.advertisingAccountIds.length) {
    throw new AppError(
      400,
      "INVALID_AD_ACCOUNT",
      "One or more advertising accounts do not belong to this organization"
    );
  }

  // Validate against each selected platform's actual capabilities before persisting
  for (const acct of adAccounts) {
    const adapter = getAdvertisingProvider(acct.provider as AdsProviderKey);
    const check = await adapter.validateCampaign({
      campaignId: "draft-check",
      organizationId: params.organizationId,
      accountExternalId: acct.externalAccountId,
      accessToken: "validation-only",
      isSandbox: acct.isSandbox,
      name: params.name,
      objective: params.objective,
      budgetType: params.budgetType,
      budgetAmountUsd: params.budgetAmount,
      biddingStrategy: params.biddingStrategy || "LOWEST_COST",
      placements: params.placements || [],
      adGroups: [{ id: "ag1", name: "Primary Ad Group", optimizationGoal: params.objective }],
      creatives: [
        {
          id: "cr1",
          creativeType: acct.provider === "TIKTOK_ADS" ? "VIDEO" : "IMAGE",
          headline: params.creativeHeadline || params.name,
          bodyCopy: params.creativeBody || params.name,
          cta: params.creativeCta || "Learn More",
          landingUrl: params.landingUrl || "https://example.com"
        }
      ]
    });

    if (!check.valid) {
      throw new AppError(
        400,
        "PLATFORM_CAMPAIGN_INCOMPATIBLE",
        check.errors.join(" "),
        { provider: acct.provider, errors: check.errors }
      );
    }
  }

  const cleanName = sanitizePlainText(params.name, 160);
  const currency = params.currency || org.currency || "USD";
  const biddingStrategy = params.biddingStrategy || "LOWEST_COST";
  const placements = params.placements ?? [];

  const snapshot = buildCampaignSnapshotPayload({
    name: cleanName,
    objective: params.objective,
    currency,
    biddingStrategy,
    bidAmount: params.bidAmount ?? null,
    startDate: params.startDate ?? null,
    endDate: params.endDate ?? null,
    budgets: [
      {
        budgetType: params.budgetType,
        amount: params.budgetAmount,
        currency
      }
    ],
    platforms: adAccounts.map((a) => ({
      advertisingAccountId: a.id,
      provider: a.provider,
      placements
    }))
  });
  const contentHash = computeContentHash(snapshot);

  const created = await prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: {
        organizationId: params.organizationId,
        workspaceId: params.workspaceId ?? null,
        clientId: params.clientId ?? null,
        brandId: params.brandId ?? null,
        createdById: params.createdById,
        name: cleanName,
        objective: params.objective,
        status: "DRAFT",
        currency,
        biddingStrategy,
        bidAmount: params.bidAmount ?? null,
        startDate: params.startDate ? new Date(params.startDate) : null,
        endDate: params.endDate ? new Date(params.endDate) : null,
        contentHash
      }
    });

    await tx.campaignBudget.create({
      data: {
        organizationId: params.organizationId,
        campaignId: campaign.id,
        budgetType: params.budgetType,
        amount: params.budgetAmount,
        currency
      }
    });

    await tx.campaignAudience.create({
      data: {
        organizationId: params.organizationId,
        campaignId: campaign.id,
        name: params.audience?.name || "Core Target Audience",
        locations: (params.audience?.locations ?? ["US", "NG", "GB"]) as Prisma.InputJsonValue,
        ageMin: params.audience?.ageMin ?? 18,
        ageMax: params.audience?.ageMax ?? 55,
        genders: params.audience?.genders ?? ["ALL"],
        languages: ["en"],
        interests: params.audience?.interests ?? []
      }
    });

    for (const acct of adAccounts) {
      const cp = await tx.campaignPlatform.create({
        data: {
          organizationId: params.organizationId,
          campaignId: campaign.id,
          advertisingAccountId: acct.id,
          provider: acct.provider,
          status: "VALIDATED",
          placements
        }
      });

      const adGroup = await tx.adGroup.create({
        data: {
          organizationId: params.organizationId,
          campaignId: campaign.id,
          campaignPlatformId: cp.id,
          name: params.adGroupName || `${cleanName} — Ad Group`,
          optimizationGoal: params.objective,
          placements
        }
      });

      if (params.creativeHeadline || params.creativeBody) {
        const ad = await tx.advertisement.create({
          data: {
            organizationId: params.organizationId,
            brandId: params.brandId ?? null,
            campaignId: campaign.id,
            adGroupId: adGroup.id,
            createdById: params.createdById,
            title: `${cleanName} — Primary Ad`,
            sourceType: "HYBRID",
            objective: params.objective,
            status: "DRAFT",
            headline: sanitizePlainText(params.creativeHeadline || cleanName, 160),
            primaryText: sanitizePlainText(params.creativeBody || cleanName, 1500),
            cta: sanitizePlainText(params.creativeCta || "Learn More", 48),
            landingPageUrl: params.landingUrl ?? null,
            contentHash
          }
        });

        await tx.adCreative.create({
          data: {
            organizationId: params.organizationId,
            advertisementId: ad.id,
            brandId: params.brandId ?? null,
            mediaAssetId: params.mediaAssetId ?? null,
            name: `${cleanName} Creative`,
            creativeType: acct.provider === "TIKTOK_ADS" ? "VIDEO" : "IMAGE",
            headline: ad.headline,
            bodyCopy: ad.primaryText,
            cta: ad.cta,
            landingUrl: params.landingUrl ?? null
          }
        });
      }
    }

    return tx.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
      include: {
        budgets: true,
        audiences: true,
        platforms: { include: { advertisingAccount: true } },
        adGroups: true
      }
    });
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.createdById,
    action: "PAID_CAMPAIGN_CREATED",
    entityType: "Campaign",
    entityId: created.id,
    metadata: {
      objective: created.objective,
      budgetAmount: params.budgetAmount
    }
  });

  return created;
}

export async function updatePaidCampaign(params: {
  organizationId: string;
  campaignId: string;
  actorUserId: string;
  name?: string;
  budgetAmount?: number;
  biddingStrategy?: string;
}) {
  const existing = await prisma.campaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    include: { budgets: true, platforms: true }
  });
  if (!existing) {
    throw new AppError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
  }

  // Never allow automated or unauthorized budget increases without re-approval
  const nextName =
    params.name !== undefined
      ? sanitizePlainText(params.name, 160)
      : existing.name;
  const nextBidding = params.biddingStrategy ?? existing.biddingStrategy;
  const primaryBudget = existing.budgets[0];
  const nextAmount =
    params.budgetAmount !== undefined
      ? params.budgetAmount
      : Number(primaryBudget?.amount ?? 0);

  const snapshot = buildCampaignSnapshotPayload({
    name: nextName,
    objective: existing.objective,
    currency: existing.currency,
    biddingStrategy: nextBidding,
    bidAmount: existing.bidAmount ? Number(existing.bidAmount) : null,
    startDate: existing.startDate,
    endDate: existing.endDate,
    budgets: [
      {
        budgetType: primaryBudget?.budgetType ?? "DAILY",
        amount: nextAmount,
        currency: existing.currency
      }
    ],
    platforms: existing.platforms.map((p) => ({
      advertisingAccountId: p.advertisingAccountId,
      provider: p.provider,
      placements: p.placements
    }))
  });
  const newHash = computeContentHash(snapshot);

  await prisma.$transaction(async (tx) => {
    if (primaryBudget && params.budgetAmount !== undefined) {
      await tx.campaignBudget.update({
        where: { id: primaryBudget.id },
        data: { amount: params.budgetAmount }
      });
    }

    const materialChanged = newHash !== existing.contentHash;
    if (materialChanged) {
      await tx.approvalRequest.updateMany({
        where: {
          campaignId: existing.id,
          status: { in: ["APPROVED", "PENDING"] }
        },
        data: {
          status: "SUPERSEDED",
          invalidatedAt: new Date(),
          invalidationReason: "CAMPAIGN_MODIFIED_AFTER_APPROVAL"
        }
      });
    }

    await tx.campaign.update({
      where: { id: existing.id },
      data: {
        name: nextName,
        biddingStrategy: nextBidding,
        contentHash: newHash,
        ...(materialChanged
          ? {
              status: "DRAFT",
              approvedContentHash: null,
              finalConfirmedAt: null,
              finalConfirmedById: null,
              finalConfirmationHash: null
            }
          : {})
      }
    });
  });

  return prisma.campaign.findUniqueOrThrow({
    where: { id: existing.id },
    include: { budgets: true, platforms: true, approvalRequests: true }
  });
}

/**
 * Step 2 of Paid Campaign Gate: Final Publishing Confirmation after Step 1 Approval.
 */
export async function confirmCampaignFinalActivation(params: {
  organizationId: string;
  campaignId: string;
  confirmedById: string;
}) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    include: { budgets: true, platforms: true }
  });
  if (!campaign) {
    throw new AppError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
  }

  const liveHash = computeContentHash(
    buildCampaignSnapshotPayload({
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
    })
  );

  const validApproval = await prisma.approvalRequest.findFirst({
    where: {
      organizationId: params.organizationId,
      campaignId: campaign.id,
      status: "APPROVED",
      invalidatedAt: null
    },
    orderBy: { decidedAt: "desc" }
  });

  if (
    !validApproval ||
    validApproval.contentHash !== liveHash ||
    campaign.approvedContentHash !== liveHash
  ) {
    throw new AppError(
      403,
      "CAMPAIGN_NOT_APPROVED",
      "Paid campaign must be approved with an intact snapshot before final activation confirmation."
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.approvalEvent.create({
      data: {
        organizationId: params.organizationId,
        approvalRequestId: validApproval.id,
        actorId: params.confirmedById,
        action: "FINAL_CAMPAIGN_CONFIRMED",
        contentHash: liveHash,
        comment: "Authorized final paid campaign activation confirmation"
      }
    });

    return tx.campaign.update({
      where: { id: campaign.id },
      data: {
        finalConfirmedAt: new Date(),
        finalConfirmedById: params.confirmedById,
        finalConfirmationHash: liveHash
      }
    });
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.confirmedById,
    action: "PAID_CAMPAIGN_FINAL_CONFIRMED",
    entityType: "Campaign",
    entityId: campaign.id,
    metadata: { contentHash: liveHash }
  });

  return updated;
}

export async function activatePaidCampaign(params: {
  organizationId: string;
  campaignId: string;
  actorUserId?: string | null;
}) {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: params.organizationId }
  });

  if (org.emergencyStopActive) {
    throw new AppError(
      403,
      "EMERGENCY_STOP_ACTIVE",
      "Cannot activate paid campaigns while organization emergency stop is active."
    );
  }

  const campaign = await prisma.campaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    include: {
      budgets: true,
      adGroups: true,
      advertisements: { include: { creatives: true } },
      platforms: { include: { advertisingAccount: true } }
    }
  });

  if (!campaign) {
    throw new AppError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
  }

  if (campaign.platforms.length === 0) {
    throw new AppError(
      400,
      "NO_AD_ACCOUNTS_SELECTED",
      "Select at least one advertising account before activation."
    );
  }

  const livePlatform = campaign.platforms.find(
    (platform) => platform.advertisingAccount.isSandbox !== true
  );
  if (livePlatform) {
    throw liveAdCampaignActivationUnavailable(livePlatform.provider);
  }
  if (!isSandboxProviderSimulationEnabled()) {
    throw sandboxProviderSimulationUnavailable();
  }

  const unavailableSandboxAccount = campaign.platforms.find(
    (platform) => platform.advertisingAccount.status !== "ACTIVE"
  );
  if (unavailableSandboxAccount) {
    throw new AppError(
      409,
      "AD_ACCOUNT_NOT_READY",
      "One or more sandbox advertising accounts are not active. Reconnect or select an active sandbox account."
    );
  }

  const liveHash = computeContentHash(
    buildCampaignSnapshotPayload({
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
    })
  );

  // Independently enforce BOTH Step 1 (Campaign Approval) AND Step 2 (Final Publishing Confirmation)
  const validApproval = await prisma.approvalRequest.findFirst({
    where: {
      organizationId: params.organizationId,
      campaignId: campaign.id,
      status: "APPROVED",
      invalidatedAt: null
    },
    orderBy: { decidedAt: "desc" }
  });

  if (
    !validApproval ||
    validApproval.contentHash !== liveHash ||
    campaign.approvedContentHash !== liveHash
  ) {
    throw new AppError(
      403,
      "UNAPPROVED_CAMPAIGN_BLOCKED",
      "Activation blocked: paid campaign requires valid approval before activation."
    );
  }

  if (
    !campaign.finalConfirmedAt ||
    campaign.finalConfirmationHash !== liveHash
  ) {
    throw new AppError(
      403,
      "FINAL_CONFIRMATION_REQUIRED",
      "Activation blocked: paid campaign requires explicit final publishing confirmation after approval."
    );
  }

  const primaryBudget = campaign.budgets[0];
  let liveActivatedCount = 0;
  let sandboxSimulatedCount = 0;
  let liveFailureCount = 0;
  let sandboxFailureCount = 0;

  for (const cp of campaign.platforms) {
    const existingRef = await prisma.platformCampaignReference.findUnique({
      where: { campaignPlatformId: cp.id }
    });
    if (
      existingRef &&
      (cp.status === "ACTIVE" || cp.status === "SANDBOX_SIMULATED")
    ) {
      const existingMetadata = existingRef.rawMetadata as
        | { mode?: unknown }
        | null;
      const wasSandbox = Boolean(
        cp.status === "SANDBOX_SIMULATED" ||
          existingRef.platformStatus === "SANDBOX_SIMULATED" ||
          existingMetadata?.mode === "sandbox" ||
          cp.advertisingAccount.isSandbox ||
          existingRef.externalCampaignId.startsWith("sbx_")
      );
      if (wasSandbox) {
        sandboxSimulatedCount += 1;
        await prisma.$transaction([
          prisma.campaignPlatform.update({
            where: { id: cp.id },
            data: { status: "SANDBOX_SIMULATED", publishedAt: null }
          }),
          prisma.platformCampaignReference.update({
            where: { id: existingRef.id },
            data: {
              platformStatus: "SANDBOX_SIMULATED",
              activatedAt: null,
              rawMetadata: { mode: "sandbox" }
            }
          })
        ]);
      } else {
        liveActivatedCount += 1;
      }
      continue;
    }

    const adapter = getAdvertisingProvider(cp.provider as AdsProviderKey);
    const accessToken = decryptSecret(cp.advertisingAccount.encryptedAccessToken);

    const res = await adapter.createCampaign({
      campaignId: campaign.id,
      organizationId: params.organizationId,
      accountExternalId: cp.advertisingAccount.externalAccountId,
      accessToken,
      isSandbox: cp.advertisingAccount.isSandbox,
      name: campaign.name,
      objective: campaign.objective as Parameters<typeof adapter.createCampaign>[0]["objective"],
      budgetType: (primaryBudget?.budgetType as "DAILY" | "LIFETIME") || "DAILY",
      budgetAmountUsd: Number(primaryBudget?.amount ?? 25),
      biddingStrategy: campaign.biddingStrategy,
      placements: cp.placements,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      adGroups: campaign.adGroups.map((ag) => ({
        id: ag.id,
        name: ag.name,
        optimizationGoal: ag.optimizationGoal
      })),
      creatives: campaign.advertisements.flatMap((ad) =>
        ad.creatives.map((c) => ({
          id: c.id,
          creativeType: (c.creativeType as "IMAGE" | "VIDEO" | "CAROUSEL") || "IMAGE",
          headline: c.headline || ad.headline,
          bodyCopy: c.bodyCopy || ad.primaryText,
          cta: c.cta || ad.cta,
          landingUrl: c.landingUrl || ad.landingPageUrl || "https://example.com"
        }))
      )
    });

    if (res.success && res.externalCampaignId) {
      const isSandboxResult = cp.advertisingAccount.isSandbox;
      const campaignPlatformStatus = isSandboxResult
        ? "SANDBOX_SIMULATED"
        : "ACTIVE";
      await prisma.$transaction([
        prisma.campaignPlatform.update({
          where: { id: cp.id },
          data: {
            status: campaignPlatformStatus,
            lastError: null,
            publishedAt: isSandboxResult ? null : new Date()
          }
        }),
        prisma.platformCampaignReference.upsert({
          where: { campaignPlatformId: cp.id },
          update: {
            externalCampaignId: res.externalCampaignId,
            externalAdGroupIds: res.externalAdGroupIds ?? [],
            externalAdIds: res.externalAdIds ?? [],
            platformStatus: campaignPlatformStatus,
            activatedAt: isSandboxResult ? null : new Date(),
            rawMetadata: { mode: isSandboxResult ? "sandbox" : "live" }
          },
          create: {
            organizationId: params.organizationId,
            campaignId: campaign.id,
            campaignPlatformId: cp.id,
            advertisingAccountId: cp.advertisingAccountId,
            provider: cp.provider,
            externalCampaignId: res.externalCampaignId,
            externalAdGroupIds: res.externalAdGroupIds ?? [],
            externalAdIds: res.externalAdIds ?? [],
            platformStatus: campaignPlatformStatus,
            activatedAt: isSandboxResult ? null : new Date(),
            rawMetadata: { mode: isSandboxResult ? "sandbox" : "live" }
          }
        })
      ]);
      if (isSandboxResult) sandboxSimulatedCount += 1;
      else liveActivatedCount += 1;
    } else {
      const isSandbox = cp.advertisingAccount.isSandbox;
      if (isSandbox) sandboxFailureCount += 1;
      else liveFailureCount += 1;
      await prisma.campaignPlatform.update({
        where: { id: cp.id },
        data: {
          status: isSandbox ? "SANDBOX_FAILED" : "FAILED",
          lastError: isSandbox
            ? "Sandbox campaign simulation failed; no campaign or spend was created."
            : res.errorMessage || "Campaign activation failed"
        }
      });
    }
  }

  const failureCount = liveFailureCount + sandboxFailureCount;
  const nextStatus =
    failureCount === 0
      ? sandboxSimulatedCount > 0
        ? liveActivatedCount > 0
          ? "PARTIALLY_ACTIVE"
          : "SANDBOX_SIMULATED"
        : "PUBLISHED"
      : liveActivatedCount > 0
        ? "PARTIALLY_PUBLISHED"
        : sandboxSimulatedCount > 0
          ? "SANDBOX_PARTIAL"
          : liveFailureCount > 0
            ? "FAILED"
            : "SANDBOX_FAILED";

  const updated = await prisma.campaign.update({
    where: { id: campaign.id },
    data: { status: nextStatus },
    include: {
      budgets: true,
      platforms: { include: { platformCampaignRef: true, advertisingAccount: true } }
    }
  });

  emitOrganizationEvent(params.organizationId, "campaign.updated", {
    campaignId: campaign.id,
    status: updated.status
  });

  return updated;
}

export async function emergencyPauseCampaign(params: {
  organizationId: string;
  campaignId: string;
  actorUserId: string;
  reason: string;
}) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: params.campaignId, organizationId: params.organizationId },
    include: {
      platforms: {
        include: { platformCampaignRef: true, advertisingAccount: true }
      }
    }
  });
  if (!campaign) {
    throw new AppError(404, "CAMPAIGN_NOT_FOUND", "Campaign not found");
  }
  const livePlatform = campaign.platforms.find(
    (cp) => cp.advertisingAccount.isSandbox !== true
  );
  if (livePlatform) {
    throw liveAdCampaignPauseUnavailable(livePlatform.provider);
  }

  throw new AppError(
    409,
    "SANDBOX_CAMPAIGN_NOT_ACTIVE",
    "This campaign has no verified external platform campaign to pause. Sandbox outcomes are local simulations only."
  );
}
