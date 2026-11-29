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
    const url = new URL(req.url);
    const clientId = url.searchParams.get("clientId");

    const brands = await prisma.brand.findMany({
      where: {
        organizationId,
        ...(clientId ? { clientId } : {})
      },
      include: {
        client: { select: { id: true, name: true } },
        assets: true
      },
      orderBy: { createdAt: "desc" }
    });
    return NextResponse.json({ brands });
  } catch (err) {
    return handleApiError(err);
  }
}

const BrandSchema = z.object({
  organizationId: z.string().optional(),
  clientId: z.string().nullable().optional(),
  name: z.string().min(1).max(120),
  website: z.string().max(300).optional(),
  description: z.string().max(1500).optional(),
  industry: z.string().max(100).optional(),
  logoUrl: z.string().max(500).optional(),
  primaryColor: z.string().max(20).optional(),
  secondaryColor: z.string().max(20).optional(),
  accentColor: z.string().max(20).optional(),
  guidelines: z.string().max(3000).optional(),
  writingTone: z.string().max(300).optional(),
  targetAudience: z.string().max(500).optional(),
  contactEmail: z.string().max(120).optional(),
  contactPhone: z.string().max(40).optional()
});

export async function POST(req: Request) {
  try {
    const body = BrandSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR",
      body.organizationId
    );

    if (body.clientId) {
      const client = await prisma.client.findFirst({
        where: { id: body.clientId, organizationId }
      });
      if (!client) {
        throw new AppError(404, "CLIENT_NOT_FOUND", "Client not found in organization");
      }
    }

    const brand = await prisma.brand.create({
      data: {
        organizationId,
        clientId: body.clientId ?? null,
        name: sanitizePlainText(body.name, 120),
        website: body.website ? sanitizePlainText(body.website, 300) : null,
        description: body.description
          ? sanitizePlainText(body.description, 1500)
          : null,
        industry: body.industry ? sanitizePlainText(body.industry, 100) : null,
        logoUrl: body.logoUrl ?? null,
        primaryColor: body.primaryColor || "#10B981",
        secondaryColor: body.secondaryColor || "#0F172A",
        accentColor: body.accentColor || "#34D399",
        guidelines: body.guidelines
          ? sanitizePlainText(body.guidelines, 3000)
          : null,
        writingTone:
          body.writingTone || "Clear, trustworthy, customer-focused",
        targetAudience: body.targetAudience
          ? sanitizePlainText(body.targetAudience, 500)
          : null,
        contactEmail: body.contactEmail ?? null,
        contactPhone: body.contactPhone ?? null
      }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "BRAND_CREATED",
      entityType: "Brand",
      entityId: brand.id
    });

    return NextResponse.json({ brand }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = BrandSchema.extend({ id: z.string() })
      .partial({ name: true })
      .parse(await req.json());
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR",
      body.organizationId
    );

    const existing = await prisma.brand.findFirst({
      where: { id: body.id, organizationId }
    });
    if (!existing) {
      throw new AppError(404, "BRAND_NOT_FOUND", "Brand profile not found");
    }

    const updated = await prisma.brand.update({
      where: { id: existing.id },
      data: {
        ...(body.name ? { name: sanitizePlainText(body.name, 120) } : {}),
        ...(body.website !== undefined ? { website: body.website } : {}),
        ...(body.description !== undefined
          ? { description: body.description }
          : {}),
        ...(body.primaryColor ? { primaryColor: body.primaryColor } : {}),
        ...(body.secondaryColor ? { secondaryColor: body.secondaryColor } : {}),
        ...(body.guidelines !== undefined
          ? { guidelines: body.guidelines }
          : {}),
        ...(body.writingTone ? { writingTone: body.writingTone } : {}),
        ...(body.targetAudience !== undefined
          ? { targetAudience: body.targetAudience }
          : {})
      }
    });

    return NextResponse.json({ brand: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
