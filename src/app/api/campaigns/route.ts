import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import {
  activatePaidCampaign,
  confirmCampaignFinalActivation,
  createPaidCampaign,
  emergencyPauseCampaign,
  updatePaidCampaign
} from "@/server/services/campaigns";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const campaigns = await prisma.campaign.findMany({
      where: { organizationId },
      include: {
        brand: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        budgets: true,
        audiences: true,
        adGroups: true,
        platforms: {
          include: {
            advertisingAccount: {
              select: {
                id: true,
                accountName: true,
                provider: true,
                isSandbox: true
              }
            },
            platformCampaignRef: true
          }
        },
        approvalRequests: {
          orderBy: { createdAt: "desc" },
          take: 3
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return NextResponse.json({
      campaigns: campaigns.map((c) => ({
        ...c,
        bidAmount: c.bidAmount ? Number(c.bidAmount) : null,
        budgets: c.budgets.map((b) => ({
          ...b,
          amount: Number(b.amount),
          spentAmount: Number(b.spentAmount),
          capAmount: b.capAmount ? Number(b.capAmount) : null
        }))
      }))
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const CreateCampaignSchema = z.object({
  brandId: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  name: z.string().min(2).max(160),
  objective: z.enum([
    "AWARENESS",
    "TRAFFIC",
    "ENGAGEMENT",
    "LEADS",
    "SALES",
    "APP_INSTALLS",
    "VIDEO_VIEWS",
    "MESSAGES",
    "CONVERSIONS"
  ]),
  budgetType: z.enum(["DAILY", "LIFETIME"]).default("DAILY"),
  budgetAmount: z.number().positive(),
  currency: z.string().default("USD"),
  biddingStrategy: z.string().default("LOWEST_COST"),
  bidAmount: z.number().positive().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  advertisingAccountIds: z.array(z.string()).min(1),
  placements: z.array(z.string()).default([]),
  audience: z
    .object({
      name: z.string().optional(),
      locations: z.array(z.string()).optional(),
      ageMin: z.number().int().min(13).max(65).optional(),
      ageMax: z.number().int().min(18).max(99).optional(),
      genders: z.array(z.string()).optional(),
      interests: z.array(z.string()).optional()
    })
    .optional(),
  adGroupName: z.string().optional(),
  creativeHeadline: z.string().optional(),
  creativeBody: z.string().optional(),
  creativeCta: z.string().optional(),
  landingUrl: z.string().optional(),
  mediaAssetId: z.string().nullable().optional()
});

export async function POST(req: Request) {
  try {
    const body = CreateCampaignSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const campaign = await createPaidCampaign({
      organizationId,
      createdById: auth.user.id,
      ...body
    });

    return NextResponse.json({ campaign }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const CampaignPatchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("EDIT"),
    campaignId: z.string().min(1),
    name: z.string().min(2).max(160).optional(),
    budgetAmount: z.number().positive().optional(),
    biddingStrategy: z.string().optional()
  }),
  z.object({
    action: z.literal("FINAL_CONFIRM"),
    campaignId: z.string().min(1)
  }),
  z.object({
    action: z.literal("ACTIVATE"),
    campaignId: z.string().min(1)
  }),
  z.object({
    action: z.literal("EMERGENCY_PAUSE"),
    campaignId: z.string().min(1),
    reason: z.string().min(2).max(300).default("Manual emergency pause")
  })
]);

export async function PATCH(req: Request) {
  try {
    const body = CampaignPatchSchema.parse(await req.json());

    if (body.action === "EDIT") {
      const { organizationId, auth } = await resolveAuthorizedOrgRequest(
        req,
        "EDITOR"
      );
      const updated = await updatePaidCampaign({
        organizationId,
        campaignId: body.campaignId,
        actorUserId: auth.user.id,
        name: body.name,
        budgetAmount: body.budgetAmount,
        biddingStrategy: body.biddingStrategy
      });
      return NextResponse.json({ campaign: updated });
    }

    if (body.action === "FINAL_CONFIRM") {
      const { organizationId, auth } = await resolveAuthorizedOrgRequest(
        req,
        "APPROVER"
      );
      const confirmed = await confirmCampaignFinalActivation({
        organizationId,
        campaignId: body.campaignId,
        confirmedById: auth.user.id
      });
      return NextResponse.json({ campaign: confirmed });
    }

    if (body.action === "ACTIVATE") {
      const { organizationId, auth } = await resolveAuthorizedOrgRequest(
        req,
        "APPROVER"
      );
      const activated = await activatePaidCampaign({
        organizationId,
        campaignId: body.campaignId,
        actorUserId: auth.user.id
      });
      return NextResponse.json({ campaign: activated });
    }

    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );
    const paused = await emergencyPauseCampaign({
      organizationId,
      campaignId: body.campaignId,
      actorUserId: auth.user.id,
      reason: body.reason
    });
    return NextResponse.json({ campaign: paused });
  } catch (err) {
    return handleApiError(err);
  }
}
