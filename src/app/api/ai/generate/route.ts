import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import type { SocialProviderKey } from "@/server/providers/capabilities";
import { computeContentHash } from "@/server/security/crypto";
import { generateAiAdvertisementPackage } from "@/server/services/ai";
import { renderStudioAdvertisementImage } from "@/server/services/media";
import type { Prisma } from "@prisma/client";

const GenerateAdRequestSchema = z.object({
  brandId: z.string().nullable().optional(),
  productName: z.string().max(160).optional(),
  businessName: z.string().max(160).optional(),
  productDescription: z.string().max(2000).optional(),
  websiteUrl: z.string().max(500).optional(),
  promotionalOffer: z.string().max(300).optional(),
  instruction: z.string().max(1500).optional(),
  category: z.string().max(64).optional(),
  objective: z.string().max(64).optional(),
  platforms: z.array(z.string()).optional(),
  audience: z.string().max(300).optional(),
  tone: z.string().max(200).optional(),
  language: z.string().max(16).optional(),
  creativeStyle: z.string().max(100).optional(),
  variationsCount: z.number().int().min(1).max(6).optional(),
  renderBannerImage: z.boolean().optional(),
  saveAdvertisement: z.boolean().optional()
});

export async function POST(req: Request) {
  try {
    const body = GenerateAdRequestSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const generated = await generateAiAdvertisementPackage({
      organizationId,
      userId: auth.user.id,
      brandId: body.brandId ?? null,
      productName: body.productName,
      businessName: body.businessName,
      productDescription: body.productDescription,
      websiteUrl: body.websiteUrl,
      promotionalOffer: body.promotionalOffer,
      instruction: body.instruction,
      category: body.category,
      objective: body.objective,
      platforms: (body.platforms as SocialProviderKey[] | undefined) ?? undefined,
      audience: body.audience,
      tone: body.tone,
      language: body.language,
      creativeStyle: body.creativeStyle,
      variationsCount: body.variationsCount
    });

    const lead = generated.adPackage.variations[0];
    let renderedAsset = null;

    if (body.renderBannerImage !== false) {
      const brand = body.brandId
        ? await prisma.brand.findFirst({
            where: { id: body.brandId, organizationId }
          })
        : await prisma.brand.findFirst({ where: { organizationId } });

      renderedAsset = await renderStudioAdvertisementImage({
        organizationId,
        userId: auth.user.id,
        brandId: brand?.id ?? null,
        templateType: "PRODUCT_SHOWCASE",
        aspectRatio: "1:1",
        brandName: body.businessName || brand?.name || "AdPilot Brand",
        headline: lead.headline,
        subheadline: lead.description,
        cta: lead.cta,
        primaryColor: brand?.primaryColor,
        secondaryColor: brand?.secondaryColor
      });
    }

    let savedAd = null;
    if (body.saveAdvertisement !== false) {
      const hash = computeContentHash({
        headline: lead.headline,
        primaryText: lead.primaryText,
        cta: lead.cta
      });

      savedAd = await prisma.advertisement.create({
        data: {
          organizationId,
          brandId: body.brandId ?? null,
          createdById: auth.user.id,
          title: lead.headline.slice(0, 120),
          sourceType: "AI_GENERATED",
          category: body.category || "PRODUCT",
          objective: body.objective || "SALES",
          status: "DRAFT",
          originalHeadline: lead.headline,
          originalPrimaryText: lead.primaryText,
          originalDescription: lead.description,
          originalCta: lead.cta,
          originalHashtags: lead.hashtags,
          headline: lead.headline,
          primaryText: lead.primaryText,
          description: lead.description,
          cta: lead.cta,
          hashtags: lead.hashtags,
          hooks: generated.adPackage.variations.map((v) => v.hook),
          tone: body.tone ?? null,
          language: body.language || "en",
          targetAudience: body.audience ?? null,
          contentHash: hash,
          platformVariations:
            generated.adPackage
              .platformPreviews as unknown as Prisma.InputJsonValue,
          videoScript:
            generated.adPackage.videoScript as unknown as Prisma.InputJsonValue,
          storyboard:
            generated.adPackage.storyboard as unknown as Prisma.InputJsonValue
        }
      });

      if (renderedAsset) {
        await prisma.adCreative.create({
          data: {
            organizationId,
            advertisementId: savedAd.id,
            brandId: body.brandId ?? null,
            mediaAssetId: renderedAsset.id,
            name: `${lead.headline.slice(0, 60)} — Square Creative`,
            creativeType: "IMAGE",
            aspectRatio: "1:1",
            width: renderedAsset.width,
            height: renderedAsset.height,
            headline: lead.headline,
            bodyCopy: lead.primaryText,
            cta: lead.cta
          }
        });
      }
    }

    return NextResponse.json(
      {
        ...generated,
        renderedAsset,
        savedAdvertisement: savedAd
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
