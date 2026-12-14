import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import {
  createOrganicContentPost,
  updateOrganicContentPost
} from "@/server/services/publishing";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const clientId = url.searchParams.get("clientId");

    const posts = await prisma.contentPost.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
        ...(clientId ? { clientId } : {})
      },
      include: {
        brand: { select: { id: true, name: true, primaryColor: true } },
        client: { select: { id: true, name: true } },
        platforms: {
          include: {
            socialAccount: {
              select: {
                id: true,
                accountName: true,
                provider: true,
                handle: true,
                socialConnection: {
                  select: { isSandbox: true, status: true }
                }
              }
            },
            platformPostRef: true
          }
        },
        schedules: {
          orderBy: { scheduledAt: "asc" }
        },
        versions: {
          orderBy: { versionNumber: "asc" }
        },
        approvalRequests: {
          orderBy: { createdAt: "desc" },
          take: 3
        }
      },
      orderBy: { createdAt: "desc" },
      take: 100
    });

    return NextResponse.json({ posts });
  } catch (err) {
    return handleApiError(err);
  }
}

const CreatePostSchema = z.object({
  organizationId: z.string().optional(),
  clientId: z.string().nullable().optional(),
  brandId: z.string().nullable().optional(),
  advertisementId: z.string().nullable().optional(),
  title: z.string().min(2).max(160),
  sourceType: z
    .enum(["UPLOADED_EXISTING", "AI_GENERATED", "STUDIO_CREATED"])
    .default("UPLOADED_EXISTING"),
  caption: z.string().min(1).max(10000),
  headline: z.string().max(240).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  cta: z.string().max(64).nullable().optional(),
  hashtags: z.array(z.string()).default([]),
  landingPageUrl: z.string().max(500).nullable().optional(),
  mediaAssetIds: z.array(z.string()).default([]),
  socialAccountIds: z.array(z.string()).min(1),
  aiUsed: z.boolean().default(false)
});

export async function POST(req: Request) {
  try {
    const body = CreatePostSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR",
      body.organizationId
    );

    const post = await createOrganicContentPost({
      organizationId,
      createdById: auth.user.id,
      clientId: body.clientId ?? null,
      brandId: body.brandId ?? null,
      advertisementId: body.advertisementId ?? null,
      title: body.title,
      sourceType: body.sourceType,
      caption: body.caption,
      headline: body.headline ?? null,
      description: body.description ?? null,
      cta: body.cta ?? null,
      hashtags: body.hashtags,
      landingPageUrl: body.landingPageUrl ?? null,
      mediaAssetIds: body.mediaAssetIds,
      socialAccountIds: body.socialAccountIds,
      aiUsed: body.aiUsed
    });

    return NextResponse.json({ post }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

const UpdatePostSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(2).max(160).optional(),
  caption: z.string().min(1).max(10000).optional(),
  headline: z.string().max(240).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  cta: z.string().max(64).nullable().optional(),
  hashtags: z.array(z.string()).optional(),
  landingPageUrl: z.string().max(500).nullable().optional(),
  mediaAssetIds: z.array(z.string()).optional(),
  versionType: z.enum(["MANUAL_EDIT", "AI_ENHANCED"]).optional()
});

export async function PATCH(req: Request) {
  try {
    const body = UpdatePostSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const updated = await updateOrganicContentPost({
      organizationId,
      contentPostId: body.id,
      actorUserId: auth.user.id,
      title: body.title,
      caption: body.caption,
      headline: body.headline,
      description: body.description,
      cta: body.cta,
      hashtags: body.hashtags,
      landingPageUrl: body.landingPageUrl,
      mediaAssetIds: body.mediaAssetIds,
      versionType: body.versionType
    });

    return NextResponse.json({ post: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    const body = z
      .object({
        action: z.enum(["DUPLICATE"]),
        contentPostId: z.string().min(1)
      })
      .parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const source = await prisma.contentPost.findFirst({
      where: { id: body.contentPostId, organizationId },
      include: { platforms: true }
    });
    if (!source) {
      throw new AppError(404, "POST_NOT_FOUND", "Post not found");
    }

    const duplicated = await createOrganicContentPost({
      organizationId,
      createdById: auth.user.id,
      clientId: source.clientId,
      brandId: source.brandId,
      title: `${source.title} (Copy)`,
      sourceType: source.sourceType as
        | "UPLOADED_EXISTING"
        | "AI_GENERATED"
        | "STUDIO_CREATED",
      caption: source.caption,
      headline: source.headline,
      description: source.description,
      cta: source.cta,
      hashtags: source.hashtags,
      landingPageUrl: source.landingPageUrl,
      mediaAssetIds: source.mediaAssetIds,
      socialAccountIds: source.platforms.map((p) => p.socialAccountId),
      aiUsed: source.aiUsed
    });

    return NextResponse.json({ post: duplicated }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
