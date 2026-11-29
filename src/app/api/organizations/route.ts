import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { ensureDefaultPlans, requireAuth } from "@/server/auth/session";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { sanitizePlainText, verifyCsrfOrigin } from "@/server/security/sanitize";
import { recordAuditLog } from "@/server/services/audit";

export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const memberships = await prisma.organizationMember.findMany({
      where: { userId: auth.user.id, status: "ACTIVE" },
      include: { organization: true },
      orderBy: { createdAt: "asc" }
    });
    return NextResponse.json({
      activeOrganizationId: auth.activeOrganizationId,
      organizations: memberships.map((m) => ({
        ...m.organization,
        maxDailyBudget: Number(m.organization.maxDailyBudget),
        maxCampaignBudget: Number(m.organization.maxCampaignBudget),
        role: m.role
      }))
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const CreateOrgSchema = z.object({
  name: z.string().min(2).max(100),
  timezone: z.string().default("UTC"),
  currency: z.string().default("USD")
});

export async function POST(req: Request) {
  try {
    verifyCsrfOrigin(req);
    const auth = await requireAuth(req);
    const body = CreateOrgSchema.parse(await req.json());
    await ensureDefaultPlans();
    const freePlan = await prisma.plan.findUniqueOrThrow({
      where: { code: "FREE" }
    });

    const slugBase = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36);
    const slug = `${slugBase || "org"}-${Math.random().toString(36).slice(2, 7)}`;

    const org = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: sanitizePlainText(body.name, 100),
          slug,
          timezone: body.timezone,
          currency: body.currency
        }
      });

      await tx.organizationMember.create({
        data: {
          organizationId: created.id,
          userId: auth.user.id,
          role: "OWNER",
          status: "ACTIVE"
        }
      });

      const ws = await tx.workspace.create({
        data: {
          organizationId: created.id,
          name: "Main Workspace",
          slug: "main",
          timezone: body.timezone,
          isDefault: true
        }
      });

      await tx.brand.create({
        data: {
          organizationId: created.id,
          workspaceId: ws.id,
          name: sanitizePlainText(body.name, 100)
        }
      });

      await tx.subscription.create({
        data: {
          organizationId: created.id,
          planId: freePlan.id,
          aiCreditsBalance: freePlan.aiCreditsMonthly,
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        }
      });

      return created;
    });

    await recordAuditLog({
      organizationId: org.id,
      actorUserId: auth.user.id,
      action: "ORGANIZATION_CREATED",
      entityType: "Organization",
      entityId: org.id
    });

    return NextResponse.json({ organization: org }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const UpdateOrgSchema = z.object({
  organizationId: z.string().optional(),
  name: z.string().min(2).max(100).optional(),
  timezone: z.string().max(64).optional(),
  currency: z.string().max(8).optional(),
  requireApprovalForOrganic: z.boolean().optional(),
  requireApprovalForPaid: z.boolean().optional(),
  maxDailyBudget: z.number().min(1).max(1_000_000).optional(),
  maxCampaignBudget: z.number().min(1).max(10_000_000).optional(),
  emergencyStopActive: z.boolean().optional()
});

export async function PATCH(req: Request) {
  try {
    const body = UpdateOrgSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN",
      body.organizationId
    );

    const updated = await prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...(body.name ? { name: sanitizePlainText(body.name, 100) } : {}),
        ...(body.timezone ? { timezone: body.timezone } : {}),
        ...(body.currency ? { currency: body.currency } : {}),
        ...(body.requireApprovalForOrganic !== undefined
          ? { requireApprovalForOrganic: body.requireApprovalForOrganic }
          : {}),
        ...(body.requireApprovalForPaid !== undefined
          ? { requireApprovalForPaid: body.requireApprovalForPaid }
          : {}),
        ...(body.maxDailyBudget !== undefined
          ? { maxDailyBudget: body.maxDailyBudget }
          : {}),
        ...(body.maxCampaignBudget !== undefined
          ? { maxCampaignBudget: body.maxCampaignBudget }
          : {}),
        ...(body.emergencyStopActive !== undefined
          ? { emergencyStopActive: body.emergencyStopActive }
          : {})
      }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "ORGANIZATION_SETTINGS_UPDATED",
      entityType: "Organization",
      entityId: organizationId,
      severity: body.emergencyStopActive ? "CRITICAL" : "INFO"
    });

    return NextResponse.json({
      organization: {
        ...updated,
        maxDailyBudget: Number(updated.maxDailyBudget),
        maxCampaignBudget: Number(updated.maxCampaignBudget)
      }
    });
  } catch (err) {
    return handleApiError(err);
  }
}
