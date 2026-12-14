import { z } from "zod";

const SocialPlatformSchema = z.enum([
  "FACEBOOK_PAGE",
  "INSTAGRAM",
  "TIKTOK",
  "YOUTUBE",
  "LINKEDIN",
  "X",
  "PINTEREST",
  "SNAPCHAT",
  "WHATSAPP_BUSINESS",
  "MESSENGER"
]);

export const GenerateAdRequestSchema = z
  .object({
    brandId: z.string().min(1).max(128).nullable().optional(),
    productName: z.string().max(160).optional(),
    businessName: z.string().max(160).optional(),
    productDescription: z.string().max(2000).optional(),
    websiteUrl: z.string().url().max(500).optional(),
    promotionalOffer: z.string().max(300).optional(),
    instruction: z.string().max(1500).optional(),
    category: z.string().min(1).max(64).optional(),
    objective: z.string().min(1).max(64).optional(),
    platforms: z.array(SocialPlatformSchema).max(10).optional(),
    audience: z.string().max(300).optional(),
    tone: z.string().max(200).optional(),
    language: z.string().min(2).max(16).optional(),
    creativeStyle: z.string().max(100).optional(),
    variationsCount: z.number().int().min(1).max(6).optional(),
    renderBannerImage: z.boolean().optional(),
    saveAdvertisement: z.boolean().optional()
  })
  .strict();

export type GenerateAdRequest = z.infer<typeof GenerateAdRequestSchema>;
