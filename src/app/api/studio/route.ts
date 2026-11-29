import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { enqueuePersistentJob } from "@/server/queue/boss";
import {
  renderStudioAdvertisementImage,
  transformImageWithSharp
} from "@/server/services/media";

const StudioRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("RENDER_IMAGE"),
    brandId: z.string().nullable().optional(),
    templateType: z.enum([
      "PRODUCT_SHOWCASE",
      "PROMO_DISCOUNT",
      "SOCIAL_BANNER",
      "LIFESTYLE_CARD",
      "BRAND_AWARENESS"
    ]),
    aspectRatio: z.enum(["1:1", "4:5", "9:16", "16:9"]),
    brandName: z.string().min(1).max(80),
    headline: z.string().min(2).max(120),
    subheadline: z.string().min(2).max(200),
    cta: z.string().min(2).max(40),
    primaryColor: z.string().optional(),
    secondaryColor: z.string().optional(),
    productImageAssetId: z.string().nullable().optional()
  }),
  z.object({
    operation: z.literal("TRANSFORM_IMAGE"),
    sourceAssetId: z.string().min(1),
    aspectRatio: z.enum(["1:1", "4:5", "9:16", "16:9", "2:3"]).optional(),
    headlineOverlay: z.string().max(120).optional(),
    ctaOverlay: z.string().max(40).optional(),
    brandColor: z.string().optional(),
    logoAssetId: z.string().nullable().optional()
  }),
  z.object({
    operation: z.literal("PROCESS_VIDEO"),
    sourceAssetId: z.string().min(1),
    startSeconds: z.number().min(0).max(3600).optional(),
    durationSeconds: z.number().min(1).max(600).optional(),
    aspectRatio: z.enum(["9:16", "1:1", "16:9"]).optional()
  }),
  z.object({
    operation: z.literal("STORYBOARD_VIDEO"),
    brandId: z.string().nullable().optional(),
    brandName: z.string().min(1).max(80),
    primaryColor: z.string().optional(),
    aspectRatio: z.enum(["9:16", "1:1", "16:9"]).default("9:16"),
    scenes: z
      .array(
        z.object({
          headline: z.string().min(2).max(80),
          subtext: z.string().min(2).max(120),
          durationSec: z.number().min(1).max(6).optional()
        })
      )
      .min(1)
      .max(5)
  })
]);

export async function POST(req: Request) {
  try {
    const body = StudioRequestSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    if (body.operation === "RENDER_IMAGE") {
      const asset = await renderStudioAdvertisementImage({
        organizationId,
        userId: auth.user.id,
        ...body
      });
      return NextResponse.json({ status: "READY", asset }, { status: 201 });
    }

    if (body.operation === "TRANSFORM_IMAGE") {
      const asset = await transformImageWithSharp({
        organizationId,
        userId: auth.user.id,
        ...body
      });
      return NextResponse.json({ status: "READY", asset }, { status: 201 });
    }

    if (body.operation === "PROCESS_VIDEO") {
      // Offloaded to dedicated pg-boss worker (never blocking serverless request handlers)
      const jobId = await enqueuePersistentJob({
        queue: "media-processing",
        singletonKey: `video-proc:${body.sourceAssetId}:${body.aspectRatio || "orig"}:${body.startSeconds || 0}:${body.durationSeconds || 0}`,
        payload: {
          kind: "VIDEO_FFMPEG",
          payload: {
            organizationId,
            userId: auth.user.id,
            sourceAssetId: body.sourceAssetId,
            startSeconds: body.startSeconds,
            durationSeconds: body.durationSeconds,
            aspectRatio: body.aspectRatio
          }
        }
      });

      return NextResponse.json(
        {
          status: "QUEUED_IN_WORKER",
          jobId,
          queue: "media-processing",
          message:
            "Video processing queued on dedicated background worker. Original video remains untouched."
        },
        { status: 202 }
      );
    }

    const jobId = await enqueuePersistentJob({
      queue: "creative-generation",
      payload: {
        kind: "STORYBOARD_VIDEO",
        payload: {
          organizationId,
          userId: auth.user.id,
          brandId: body.brandId ?? null,
          brandName: body.brandName,
          primaryColor: body.primaryColor,
          aspectRatio: body.aspectRatio,
          scenes: body.scenes
        }
      }
    });

    return NextResponse.json(
      {
        status: "QUEUED_IN_WORKER",
        jobId,
        queue: "creative-generation",
        message:
          "Storyboard promotional video rendering queued on dedicated background worker."
      },
      { status: 202 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
