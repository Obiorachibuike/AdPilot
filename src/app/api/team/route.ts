import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { hashPassword } from "@/server/security/crypto";
import { sanitizePlainText } from "@/server/security/sanitize";
import { recordAuditLog } from "@/server/services/audit";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const members = await prisma.organizationMember.findMany({
      where: { organizationId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            lastLoginAt: true
          }
        }
      },
      orderBy: { createdAt: "asc" }
    });
    return NextResponse.json({ members });
  } catch (err) {
    return handleApiError(err);
  }
}

const InviteMemberSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(100),
  role: z.enum([
    "ADMIN",
    "APPROVER",
    "EDITOR",
    "ANALYST",
    "CLIENT_VIEWER"
  ])
});

export async function POST(req: Request) {
  try {
    const body = InviteMemberSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN"
    );

    const email = body.email.trim().toLowerCase();
    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          fullName: sanitizePlainText(body.fullName, 100),
          passwordHash: hashPassword(`Invite-${Math.random().toString(36).slice(2, 12)}!`)
        }
      });
    }

    const member = await prisma.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId,
          userId: user.id
        }
      },
      update: {
        role: body.role,
        status: "ACTIVE"
      },
      create: {
        organizationId,
        userId: user.id,
        role: body.role,
        invitedEmail: email,
        status: "ACTIVE"
      },
      include: {
        user: { select: { id: true, email: true, fullName: true } }
      }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "TEAM_MEMBER_ADDED",
      entityType: "OrganizationMember",
      entityId: member.id,
      metadata: { email, role: body.role }
    });

    return NextResponse.json({ member }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = z
      .object({
        memberId: z.string(),
        role: z.enum([
          "ADMIN",
          "APPROVER",
          "EDITOR",
          "ANALYST",
          "CLIENT_VIEWER"
        ])
      })
      .parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN"
    );

    const target = await prisma.organizationMember.findFirst({
      where: { id: body.memberId, organizationId }
    });
    if (!target) {
      throw new AppError(404, "MEMBER_NOT_FOUND", "Team member not found");
    }
    if (target.role === "OWNER") {
      throw new AppError(
        400,
        "CANNOT_DEMOTE_OWNER",
        "Organization owner role cannot be reassigned directly"
      );
    }

    const updated = await prisma.organizationMember.update({
      where: { id: target.id },
      data: { role: body.role }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "TEAM_MEMBER_ROLE_UPDATED",
      entityType: "OrganizationMember",
      entityId: updated.id,
      metadata: { role: body.role }
    });

    return NextResponse.json({ member: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
