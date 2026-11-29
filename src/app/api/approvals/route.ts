import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import {
  decideApprovalRequest,
  submitCampaignForApproval,
  submitContentPostForApproval
} from "@/server/services/approvals";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const url = new URL(req.url);
    const status = url.searchParams.get("status");

    const approvals = await prisma.approvalRequest.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {})
      },
      include: {
        contentPost: {
          select: {
            id: true,
            title: true,
            caption: true,
            status: true,
            contentHash: true
          }
        },
        campaign: {
          select: {
            id: true,
            name: true,
            objective: true,
            status: true,
            contentHash: true,
            finalConfirmedAt: true
          }
        },
        requestedBy: { select: { id: true, fullName: true, email: true } },
        decidedBy: { select: { id: true, fullName: true, email: true } },
        events: {
          include: { actor: { select: { fullName: true, email: true } } },
          orderBy: { createdAt: "asc" }
        }
      },
      orderBy: { createdAt: "desc" },
      take: 80
    });

    return NextResponse.json({ approvals });
  } catch (err) {
    return handleApiError(err);
  }
}

const SubmitApprovalSchema = z.object({
  targetType: z.enum(["CONTENT_POST", "CAMPAIGN"]),
  targetId: z.string().min(1),
  assignedApproverId: z.string().nullable().optional(),
  notes: z.string().max(1000).optional()
});

export async function POST(req: Request) {
  try {
    const body = SubmitApprovalSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    if (body.targetType === "CONTENT_POST") {
      const approval = await submitContentPostForApproval({
        organizationId,
        contentPostId: body.targetId,
        requestedById: auth.user.id,
        assignedApproverId: body.assignedApproverId ?? null,
        notes: body.notes
      });
      return NextResponse.json({ approval }, { status: 201 });
    }

    const approval = await submitCampaignForApproval({
      organizationId,
      campaignId: body.targetId,
      requestedById: auth.user.id,
      assignedApproverId: body.assignedApproverId ?? null,
      notes: body.notes
    });
    return NextResponse.json({ approval }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const DecideSchema = z.object({
  approvalRequestId: z.string().min(1),
  decision: z.enum(["APPROVED", "REJECTED", "REVISION_REQUESTED"]),
  comment: z.string().max(1000).optional()
});

export async function PATCH(req: Request) {
  try {
    const body = DecideSchema.parse(await req.json());
    // Enforce authorized approver role (APPROVER, ADMIN, or OWNER)
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "APPROVER"
    );

    if (!body.approvalRequestId) {
      throw new AppError(400, "MISSING_APPROVAL_ID", "Missing approval ID");
    }

    const updated = await decideApprovalRequest({
      organizationId,
      approvalRequestId: body.approvalRequestId,
      decidedById: auth.user.id,
      decision: body.decision,
      comment: body.comment
    });

    return NextResponse.json({ approval: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
