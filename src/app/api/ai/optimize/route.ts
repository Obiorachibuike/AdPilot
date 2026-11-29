import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { generateOptimizationRecommendations } from "@/server/services/ai";
import { recordAuditLog } from "@/server/services/audit";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const recommendations = await prisma.optimizationRecommendation.findMany({
      where: { organizationId },
      include: {
        campaign: { select: { id: true, name: true } },
        contentPost: { select: { id: true, title: true } }
      },
      orderBy: [{ status: "asc" }, { impactScore: "desc" }, { createdAt: "desc" }],
      take: 40
    });
    return NextResponse.json({ recommendations });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(req, "EDITOR");
    const generated = await generateOptimizationRecommendations(organizationId);
    return NextResponse.json({ generatedCount: generated.length, recommendations: generated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = z
      .object({
        id: z.string(),
        decision: z.enum(["APPROVED", "DISMISSED"])
      })
      .parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "APPROVER"
    );

    const rec = await prisma.optimizationRecommendation.findFirst({
      where: { id: body.id, organizationId }
    });
    if (!rec) {
      throw new AppError(404, "REC_NOT_FOUND", "Recommendation not found");
    }

    const updated = await prisma.optimizationRecommendation.update({
      where: { id: rec.id },
      data: {
        status: body.decision,
        approvedById: body.decision === "APPROVED" ? auth.user.id : null,
        approvedAt: body.decision === "APPROVED" ? new Date() : null
      }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: `OPTIMIZATION_${body.decision}`,
      entityType: "OptimizationRecommendation",
      entityId: rec.id
    });

    return NextResponse.json({ recommendation: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
