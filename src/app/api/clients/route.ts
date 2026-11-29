import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { sanitizePlainText } from "@/server/security/sanitize";
import { recordAuditLog } from "@/server/services/audit";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const clients = await prisma.client.findMany({
      where: { organizationId },
      include: {
        brands: { select: { id: true, name: true, primaryColor: true } },
        workspaces: { select: { id: true, name: true, slug: true } },
        _count: {
          select: {
            contentPosts: true,
            campaigns: true,
            socialAccounts: true,
            approvalRequests: true
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });
    return NextResponse.json({ clients });
  } catch (err) {
    return handleApiError(err);
  }
}

const CreateClientSchema = z.object({
  organizationId: z.string().optional(),
  name: z.string().min(2).max(120),
  contactName: z.string().max(120).optional(),
  contactEmail: z.string().email().optional().or(z.literal("")),
  website: z.string().max(300).optional(),
  industry: z.string().max(100).optional(),
  notes: z.string().max(1000).optional()
});

export async function POST(req: Request) {
  try {
    const body = CreateClientSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN",
      body.organizationId
    );

    const slug = `${body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32)}-${crypto.randomBytes(2).toString("hex")}`;
    const inviteToken = `cinv_${crypto.randomBytes(16).toString("hex")}`;

    const client = await prisma.$transaction(async (tx) => {
      const created = await tx.client.create({
        data: {
          organizationId,
          name: sanitizePlainText(body.name, 120),
          slug,
          contactName: body.contactName
            ? sanitizePlainText(body.contactName, 120)
            : null,
          contactEmail: body.contactEmail || null,
          website: body.website || null,
          industry: body.industry || null,
          inviteToken,
          status: "ACTIVE",
          notes: body.notes ? sanitizePlainText(body.notes, 1000) : null
        }
      });

      const ws = await tx.workspace.create({
        data: {
          organizationId,
          clientId: created.id,
          name: `${created.name} Workspace`,
          slug: `client-${slug}`
        }
      });

      await tx.brand.create({
        data: {
          organizationId,
          workspaceId: ws.id,
          clientId: created.id,
          name: created.name,
          website: created.website,
          industry: created.industry
        }
      });

      return created;
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "AGENCY_CLIENT_CREATED",
      entityType: "Client",
      entityId: client.id
    });

    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = z
      .object({
        id: z.string(),
        status: z.enum(["ACTIVE", "INVITED", "ARCHIVED"]).optional(),
        notes: z.string().optional()
      })
      .parse(await req.json());
    const { organizationId } = await resolveAuthorizedOrgRequest(req, "ADMIN");

    const existing = await prisma.client.findFirst({
      where: { id: body.id, organizationId }
    });
    if (!existing) {
      throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found");
    }

    const updated = await prisma.client.update({
      where: { id: existing.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {})
      }
    });
    return NextResponse.json({ client: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
