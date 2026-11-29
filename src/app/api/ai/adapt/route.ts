import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import type { SocialProviderKey } from "@/server/providers/capabilities";
import { generatePlatformAdaptations } from "@/server/services/ai";

const AdaptSchema = z.object({
  headline: z.string().max(240).nullable().optional(),
  caption: z.string().min(1).max(10000),
  cta: z.string().max(64).nullable().optional(),
  hashtags: z.array(z.string()).optional(),
  platforms: z.array(z.string()).min(1)
});

export async function POST(req: Request) {
  try {
    const body = AdaptSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const adaptations = await generatePlatformAdaptations({
      organizationId,
      userId: auth.user.id,
      headline: body.headline ?? null,
      caption: body.caption,
      cta: body.cta ?? null,
      hashtags: body.hashtags,
      platforms: body.platforms as SocialProviderKey[]
    });

    return NextResponse.json({
      original: {
        headline: body.headline ?? null,
        caption: body.caption,
        cta: body.cta ?? null,
        hashtags: body.hashtags ?? []
      },
      adaptations
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const AcceptAdaptationSchema = z.object({
  contentPostId: z.string().min(1),
  provider: z.string().min(1),
  accepted: z.boolean(),
  adaptedCaption: z.string().max(10000).optional(),
  adaptedHeadline: z.string().max(240).optional(),
  adaptedHashtags: z.array(z.string()).optional()
});

export async function PATCH(req: Request) {
  try {
    const body = AcceptAdaptationSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const post = await prisma.contentPost.findFirst({
      where: { id: body.contentPostId, organizationId },
      include: {
        platforms: true,
        versions: { orderBy: { versionNumber: "desc" }, take: 1 }
      }
    });

    if (!post) {
      throw new AppError(404, "POST_NOT_FOUND", "Content post not found");
    }

    const platformRow = post.platforms.find(
      (p) => p.provider === body.provider
    );
    if (!platformRow) {
      throw new AppError(
        404,
        "PLATFORM_TARGET_NOT_FOUND",
        `Post does not target ${body.provider}`
      );
    }

    if (body.accepted && body.adaptedCaption) {
      await prisma.$transaction([
        prisma.contentPostPlatform.update({
          where: { id: platformRow.id },
          data: {
            adaptedCaption: body.adaptedCaption,
            adaptedHeadline: body.adaptedHeadline ?? platformRow.adaptedHeadline,
            adaptedHashtags: body.adaptedHashtags ?? platformRow.adaptedHashtags
          }
        }),
        prisma.creativeVersion.create({
          data: {
            organizationId,
            contentPostId: post.id,
            versionNumber: (post.versions[0]?.versionNumber ?? 1) + 1,
            versionType: "PLATFORM_ADAPTED",
            platform: body.provider,
            headline: body.adaptedHeadline ?? post.headline,
            caption: body.adaptedCaption,
            hashtags: body.adaptedHashtags ?? post.hashtags,
            accepted: true,
            createdById: auth.user.id,
            snapshot: {
              provider: body.provider,
              adaptedCaption: body.adaptedCaption,
              originalCaptionPreserved: post.originalCaption
            }
          }
        })
      ]);
    }

    return NextResponse.json({
      ok: true,
      accepted: body.accepted,
      originalCaptionPreserved: post.originalCaption
    });
  } catch (err) {
    return handleApiError(err);
  }
}
