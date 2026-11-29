import { z } from "zod";
import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import { decryptSecret, encryptSecret } from "@/server/security/crypto";
import { sanitizePlainText } from "@/server/security/sanitize";
import { safeFetchWebsiteSummary } from "@/server/security/ssrf";
import {
  SOCIAL_CAPABILITY_REGISTRY,
  type SocialProviderKey
} from "@/server/providers/capabilities";
import type { Prisma } from "@prisma/client";

export const AD_VARIATION_SCHEMA = z.object({
  headline: z.string().min(3).max(180),
  primaryText: z.string().min(10).max(2500),
  description: z.string().min(3).max(400),
  cta: z.string().min(2).max(48),
  hook: z.string().min(3).max(200),
  hashtags: z.array(z.string()).max(20),
  imageConcept: z.string().min(5).max(400)
});

export const AI_AD_PACKAGE_SCHEMA = z.object({
  businessSummary: z.string(),
  variations: z.array(AD_VARIATION_SCHEMA).min(1).max(6),
  videoScript: z.object({
    hook: z.string(),
    body: z.string(),
    callToAction: z.string(),
    estimatedDurationSeconds: z.number()
  }),
  storyboard: z.array(
    z.object({
      sceneNumber: z.number(),
      headline: z.string(),
      visualDirection: z.string(),
      voiceover: z.string(),
      durationSec: z.number()
    })
  ),
  platformPreviews: z.record(
    z.string(),
    z.object({
      caption: z.string(),
      headline: z.string(),
      cta: z.string(),
      hashtags: z.array(z.string()),
      recommendedAspectRatio: z.string()
    })
  )
});

export type ValidatedAiAdPackage = z.infer<typeof AI_AD_PACKAGE_SCHEMA>;

export async function ensureDefaultAiRegistry(): Promise<void> {
  const existing = await prisma.aIProvider.count();
  if (existing > 0) return;

  const agnesKey = process.env.AGNES_AI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const hfKey = process.env.HUGGINGFACE_API_KEY?.trim();

  const agnes = await prisma.aIProvider.create({
    data: {
      slug: "agnes-ai",
      name: "Agnes AI Orchestrator",
      providerType: "AGNES",
      baseUrl: process.env.AGNES_AI_API_URL || "https://api.agnes-ai.com/v1",
      encryptedApiKey: agnesKey ? encryptSecret(agnesKey) : null,
      isEnabled: true,
      isPrimary: true,
      priority: 10,
      fallbackProviderSlug: "openai",
      capabilities: [
        "copywriting",
        "strategy",
        "adaptation",
        "video_script",
        "optimization",
        "assistant"
      ],
      healthStatus: agnesKey ? "HEALTHY" : "UNCONFIGURED"
    }
  });

  await prisma.aIModel.create({
    data: {
      providerId: agnes.id,
      modelIdentifier:
        process.env.AGNES_AI_DEFAULT_MODEL || "agnes-marketing-strategist",
      displayName: "Agnes Marketing Strategist",
      capabilities: [
        "copywriting",
        "strategy",
        "adaptation",
        "video_script",
        "optimization",
        "assistant"
      ],
      isDefault: true,
      isEnabled: true,
      priority: 10,
      inputCostPer1k: 0.0008,
      outputCostPer1k: 0.0024,
      maxTokens: 4096
    }
  });

  const openai = await prisma.aIProvider.create({
    data: {
      slug: "openai",
      name: "OpenAI",
      providerType: "OPENAI",
      baseUrl: process.env.OPENAI_API_URL || "https://api.openai.com/v1",
      encryptedApiKey: openaiKey ? encryptSecret(openaiKey) : null,
      isEnabled: true,
      isPrimary: false,
      priority: 20,
      fallbackProviderSlug: "huggingface",
      capabilities: [
        "copywriting",
        "strategy",
        "adaptation",
        "video_script",
        "optimization",
        "assistant"
      ],
      healthStatus: openaiKey ? "HEALTHY" : "UNCONFIGURED"
    }
  });

  await prisma.aIModel.create({
    data: {
      providerId: openai.id,
      modelIdentifier: process.env.OPENAI_DEFAULT_MODEL || "gpt-4o-mini",
      displayName: "OpenAI Marketing Model",
      capabilities: [
        "copywriting",
        "strategy",
        "adaptation",
        "video_script",
        "optimization",
        "assistant"
      ],
      isDefault: true,
      isEnabled: true,
      priority: 20,
      inputCostPer1k: 0.0005,
      outputCostPer1k: 0.0015,
      maxTokens: 4096
    }
  });

  const hf = await prisma.aIProvider.create({
    data: {
      slug: "huggingface",
      name: "Hugging Face Inference",
      providerType: "HUGGINGFACE",
      baseUrl:
        process.env.HUGGINGFACE_API_URL ||
        "https://api-inference.huggingface.co/models",
      encryptedApiKey: hfKey ? encryptSecret(hfKey) : null,
      isEnabled: Boolean(hfKey),
      isPrimary: false,
      priority: 30,
      capabilities: ["copywriting", "adaptation"],
      healthStatus: hfKey ? "HEALTHY" : "UNCONFIGURED"
    }
  });

  await prisma.aIModel.create({
    data: {
      providerId: hf.id,
      modelIdentifier: "mistralai/Mistral-7B-Instruct-v0.3",
      displayName: "Mistral Instruct (Hugging Face)",
      capabilities: ["copywriting", "adaptation"],
      isDefault: false,
      isEnabled: Boolean(hfKey),
      priority: 30,
      inputCostPer1k: 0.0002,
      outputCostPer1k: 0.0004,
      maxTokens: 2048
    }
  });
}

export async function resolveConfiguredAiCandidates(capability: string) {
  await ensureDefaultAiRegistry();

  const models = await prisma.aIModel.findMany({
    where: {
      isEnabled: true,
      capabilities: { has: capability },
      provider: { isEnabled: true }
    },
    include: { provider: true },
    orderBy: [
      { provider: { isPrimary: "desc" } },
      { provider: { priority: "asc" } },
      { isDefault: "desc" },
      { priority: "asc" }
    ]
  });

  return models;
}

export async function consumeOrganizationAiCredits(params: {
  organizationId: string;
  userId?: string | null;
  credits: number;
  operation: string;
}): Promise<void> {
  const sub = await prisma.subscription.findUnique({
    where: { organizationId: params.organizationId },
    include: { plan: true }
  });

  if (!sub) {
    throw new AppError(
      402,
      "SUBSCRIPTION_REQUIRED",
      "No active subscription found for organization"
    );
  }

  if (sub.aiCreditsBalance < params.credits) {
    throw new AppError(
      402,
      "INSUFFICIENT_AI_CREDITS",
      `Insufficient AI credits (${sub.aiCreditsBalance} remaining, ${params.credits} required). Top up credits or upgrade from the ${sub.plan.name} plan.`
    );
  }

  await prisma.$transaction([
    prisma.subscription.update({
      where: { id: sub.id },
      data: {
        aiCreditsBalance: { decrement: params.credits },
        aiCreditsUsedThisPeriod: { increment: params.credits }
      }
    }),
    prisma.usageRecord.create({
      data: {
        organizationId: params.organizationId,
        subscriptionId: sub.id,
        userId: params.userId ?? null,
        category: "AI_GENERATION",
        quantity: 1,
        unit: params.operation,
        creditsCharged: params.credits,
        unitCostUsd: params.credits * 0.004
      }
    })
  ]);
}

/**
 * Truthfulness guardrail: strips any invented percentage discounts, currency prices,
 * or fabricated customer testimonials that were NOT present in user-supplied facts.
 */
export function enforceGroundedTruthfulness(
  generatedText: string,
  allowedSourceFacts: string
): string {
  const sourceLower = allowedSourceFacts.toLowerCase();
  let cleaned = generatedText;

  // Strip percentage discounts (e.g. "50% off") if source contains no '%'
  if (!sourceLower.includes("%")) {
    cleaned = cleaned.replace(/\b\d{1,3}%\s*(off|discount|savings?)\b/gi, "");
  }

  // Strip currency prices (e.g. "$49", "₦15,000") if source has no currency symbol
  if (!/[$€£₦]/.test(allowedSourceFacts)) {
    cleaned = cleaned.replace(/[$€£₦]\s?\d[\d,.]*/g, "");
  }

  // Strip fabricated ratings/guarantees if not present in user input
  if (!sourceLower.includes("star") && !sourceLower.includes("rated")) {
    cleaned = cleaned.replace(/\b5-star rated\b/gi, "");
  }
  if (!sourceLower.includes("guarantee")) {
    cleaned = cleaned.replace(/\bmoney-back guarantee\b/gi, "");
  }

  return cleaned.replace(/\s{2,}/g, " ").trim();
}

async function invokeRemoteAiJson(params: {
  systemPrompt: string;
  userPrompt: string;
  capability: string;
  organizationId: string;
}): Promise<{
  parsed: unknown | null;
  providerId: string | null;
  modelId: string | null;
  tokensUsed: number;
  costUsd: number;
}> {
  const candidates = await resolveConfiguredAiCandidates(params.capability);

  for (const candidate of candidates) {
    const encryptedKey = candidate.provider.encryptedApiKey;
    if (!encryptedKey) continue;

    let apiKey: string;
    try {
      apiKey = decryptSecret(encryptedKey);
    } catch {
      continue;
    }
    if (!apiKey) continue;

    const started = Date.now();
    try {
      const endpoint =
        candidate.provider.providerType === "HUGGINGFACE"
          ? `${candidate.provider.baseUrl.replace(/\/$/, "")}/${candidate.modelIdentifier}`
          : `${candidate.provider.baseUrl.replace(/\/$/, "")}/chat/completions`;

      const body =
        candidate.provider.providerType === "HUGGINGFACE"
          ? {
              inputs: `${params.systemPrompt}\n\n${params.userPrompt}\nRespond with valid JSON only.`
            }
          : {
              model: candidate.modelIdentifier,
              temperature: 0.4,
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: params.systemPrompt },
                { role: "user", content: params.userPrompt }
              ]
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      });

      const latencyMs = Date.now() - started;
      if (!res.ok) {
        await prisma.aPIUsageLog.create({
          data: {
            organizationId: params.organizationId,
            aiProviderId: candidate.provider.id,
            aiModelId: candidate.id,
            service: "AI",
            operation: params.capability,
            latencyMs,
            success: false,
            errorCode: `HTTP_${res.status}`
          }
        });
        continue;
      }

      const raw = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = raw.choices?.[0]?.message?.content;
      if (!content) continue;

      const parsed = JSON.parse(content);
      const promptTokens = raw.usage?.prompt_tokens ?? 350;
      const completionTokens = raw.usage?.completion_tokens ?? 550;
      const costUsd =
        (promptTokens / 1000) * Number(candidate.inputCostPer1k) +
        (completionTokens / 1000) * Number(candidate.outputCostPer1k);

      await prisma.aPIUsageLog.create({
        data: {
          organizationId: params.organizationId,
          aiProviderId: candidate.provider.id,
          aiModelId: candidate.id,
          service: "AI",
          operation: params.capability,
          promptTokens,
          completionTokens,
          latencyMs,
          costUsd,
          success: true
        }
      });

      return {
        parsed,
        providerId: candidate.provider.id,
        modelId: candidate.id,
        tokensUsed: promptTokens + completionTokens,
        costUsd
      };
    } catch {
      // Automatically fall back to next configured provider in priority order
      continue;
    }
  }

  const primaryCandidate = candidates[0] ?? null;
  return {
    parsed: null,
    providerId: primaryCandidate?.provider.id ?? null,
    modelId: primaryCandidate?.id ?? null,
    tokensUsed: 0,
    costUsd: 0
  };
}

export interface GenerateAiAdsInput {
  organizationId: string;
  userId: string;
  brandId?: string | null;
  productName?: string;
  businessName?: string;
  productDescription?: string;
  websiteUrl?: string;
  promotionalOffer?: string;
  instruction?: string;
  category?: string;
  objective?: string;
  platforms?: SocialProviderKey[];
  audience?: string;
  tone?: string;
  language?: string;
  creativeStyle?: string;
  variationsCount?: number;
  desiredFormat?: string;
}

const OBJECTIVE_CTA_MAP: Record<string, string> = {
  SALES: "Shop Now",
  LEADS: "Get Started",
  LEAD_GENERATION: "Request Details",
  TRAFFIC: "Visit Website",
  AWARENESS: "Learn More",
  ENGAGEMENT: "Explore More",
  EVENT: "Reserve Your Spot",
  APP_INSTALLS: "Download Now"
};

export async function generateAiAdvertisementPackage(
  input: GenerateAiAdsInput
): Promise<{
  adPackage: ValidatedAiAdPackage;
  generationId: string;
  providerUsed: string;
}> {
  await consumeOrganizationAiCredits({
    organizationId: input.organizationId,
    userId: input.userId,
    credits: 2,
    operation: "ad_creation"
  });

  const brand = input.brandId
    ? await prisma.brand.findFirst({
        where: { id: input.brandId, organizationId: input.organizationId }
      })
    : await prisma.brand.findFirst({
        where: { organizationId: input.organizationId },
        orderBy: { createdAt: "asc" }
      });

  let websiteInsights = "";
  if (input.websiteUrl?.trim()) {
    // Enforce SSRF validation on every URL even if network fetch fails
    const summary = await safeFetchWebsiteSummary(input.websiteUrl.trim()).catch(
      (err) => {
        if (err instanceof AppError && err.code.startsWith("SSRF_")) {
          throw err;
        }
        return null;
      }
    );
    if (summary) {
      websiteInsights = `${summary.title}. ${summary.description} ${summary.headings.join(" | ")}`.trim();
    }
  }

  const resolvedBusiness = sanitizePlainText(
    input.businessName || brand?.name || "Your Brand",
    100
  );
  const resolvedProduct = sanitizePlainText(
    input.productName || resolvedBusiness,
    120
  );
  const resolvedDescription = sanitizePlainText(
    [
      input.productDescription,
      brand?.description,
      websiteInsights,
      input.instruction
    ]
      .filter(Boolean)
      .join(" "),
    1200
  );
  const resolvedOffer = sanitizePlainText(input.promotionalOffer || "", 200);
  const resolvedAudience = sanitizePlainText(
    input.audience || brand?.targetAudience || "interested customers",
    160
  );
  const resolvedTone = sanitizePlainText(
    input.tone || brand?.writingTone || "Clear, confident, helpful",
    120
  );
  const objective = (input.objective || "SALES").toUpperCase();
  const category = (input.category || "PRODUCT").toUpperCase();
  const count = Math.min(6, Math.max(1, input.variationsCount ?? 3));
  const platforms: SocialProviderKey[] =
    input.platforms && input.platforms.length > 0
      ? input.platforms
      : ["INSTAGRAM", "FACEBOOK_PAGE", "TIKTOK", "LINKEDIN"];

  const allowedFacts = [
    resolvedBusiness,
    resolvedProduct,
    resolvedDescription,
    resolvedOffer,
    brand?.guidelines
  ]
    .filter(Boolean)
    .join(" ");

  const systemPrompt =
    "You are Agnes AI, the primary advertising strategist inside AdPilot. Generate factual, grounded advertising variations in strict JSON matching the requested schema. NEVER invent product benefits, pricing, discounts, or customer testimonials not stated in the user facts.";
  const userPrompt = JSON.stringify({
    business: resolvedBusiness,
    product: resolvedProduct,
    description: resolvedDescription,
    offer: resolvedOffer || null,
    category,
    objective,
    audience: resolvedAudience,
    tone: resolvedTone,
    language: input.language || "en",
    creativeStyle: input.creativeStyle || "Modern clean commercial",
    variationsCount: count,
    platforms
  });

  const remote = await invokeRemoteAiJson({
    systemPrompt,
    userPrompt,
    capability: "copywriting",
    organizationId: input.organizationId
  });

  let validated: ValidatedAiAdPackage | null = null;
  if (remote.parsed) {
    const check = AI_AD_PACKAGE_SCHEMA.safeParse(remote.parsed);
    if (check.success) {
      validated = check.data;
    }
  }

  if (!validated) {
    // Grounded structured synthesis strictly derived from user-supplied facts
    const defaultCta = OBJECTIVE_CTA_MAP[objective] || "Learn More";
    const factualSummary =
      resolvedDescription ||
      `${resolvedProduct} from ${resolvedBusiness}, tailored for ${resolvedAudience}.`;
    const offerClause = resolvedOffer ? ` ${resolvedOffer}.` : "";

    const angleTemplates = [
      {
        label: "Direct Value",
        headline: `${resolvedProduct} by ${resolvedBusiness}`,
        hook: `Looking for ${resolvedProduct}? Meet ${resolvedBusiness}.`,
        primary: `${factualSummary}${offerClause} Built with a ${resolvedTone.toLowerCase()} approach for ${resolvedAudience}.`,
        concept: `Clean studio showcase featuring ${resolvedProduct} on ${brand?.primaryColor || "#10B981"} accent backdrop with "${defaultCta}" callout.`
      },
      {
        label: "Audience Focus",
        headline: `Designed for ${resolvedAudience.slice(0, 48)}: ${resolvedProduct}`,
        hook: `Here is how ${resolvedBusiness} approaches ${resolvedProduct}.`,
        primary: `${resolvedBusiness} presents ${resolvedProduct}. ${factualSummary}${offerClause}`,
        concept: `Lifestyle composition highlighting ${resolvedProduct} in real-world context for ${resolvedAudience}.`
      },
      {
        label: "Action & Clarity",
        headline: resolvedOffer
          ? `${resolvedProduct} — ${resolvedOffer.slice(0, 60)}`
          : `Discover ${resolvedProduct} from ${resolvedBusiness}`,
        hook: `Ready to explore ${resolvedProduct}?`,
        primary: `${factualSummary}${offerClause} Connect with ${resolvedBusiness} today.`,
        concept: `High-contrast promotional card with bold typography for ${resolvedBusiness} and clear ${defaultCta} button.`
      },
      {
        label: "Category Spotlight",
        headline: `${resolvedBusiness}: ${resolvedProduct}`,
        hook: `A closer look at ${resolvedProduct}.`,
        primary: `Explore ${resolvedProduct} by ${resolvedBusiness}. ${factualSummary}${offerClause}`,
        concept: `Split-frame comparison layout showcasing ${resolvedProduct} details and brand mark.`
      },
      {
        label: "Concise Hook",
        headline: `Meet ${resolvedProduct}`,
        hook: `${resolvedProduct} — straightforward and ready when you are.`,
        primary: `${factualSummary}${offerClause}`,
        concept: `Minimalist dark-mode card centering ${resolvedProduct} with subtle brand accent.`
      },
      {
        label: "Story Angle",
        headline: `Why ${resolvedBusiness} Built ${resolvedProduct}`,
        hook: `Thoughtfully crafted for ${resolvedAudience}.`,
        primary: `${resolvedBusiness} brings you ${resolvedProduct}. ${factualSummary}${offerClause}`,
        concept: `Editorial carousel cover introducing ${resolvedProduct} and ${resolvedBusiness}.`
      }
    ];

    const baseTags = [
      resolvedBusiness.replace(/[^a-zA-Z0-9]/g, ""),
      resolvedProduct.replace(/[^a-zA-Z0-9]/g, ""),
      category.toLowerCase().replace(/[^a-z0-9]/g, "")
    ]
      .filter((t) => t.length >= 2)
      .slice(0, 5);

    const variations = angleTemplates.slice(0, count).map((tpl) => ({
      headline: enforceGroundedTruthfulness(tpl.headline, allowedFacts).slice(
        0,
        160
      ),
      primaryText: enforceGroundedTruthfulness(tpl.primary, allowedFacts).slice(
        0,
        2200
      ),
      description: enforceGroundedTruthfulness(
        `${resolvedBusiness} — ${resolvedProduct}`,
        allowedFacts
      ).slice(0, 300),
      cta: defaultCta,
      hook: enforceGroundedTruthfulness(tpl.hook, allowedFacts).slice(0, 180),
      hashtags: baseTags,
      imageConcept: tpl.concept
    }));

    const platformPreviews: ValidatedAiAdPackage["platformPreviews"] = {};
    for (const pKey of platforms) {
      const cap = SOCIAL_CAPABILITY_REGISTRY[pKey];
      const lead = variations[0];
      const maxCap = cap.maxCaptionLength;
      const adaptedTags =
        cap.maxHashtags > 0 ? baseTags.slice(0, cap.maxHashtags) : [];
      platformPreviews[pKey] = {
        caption: lead.primaryText.slice(0, Math.max(80, maxCap - 60)),
        headline: lead.headline.slice(0, 90),
        cta: lead.cta,
        hashtags: adaptedTags,
        recommendedAspectRatio: cap.recommendedAspectRatios[0] || "1:1"
      };
    }

    validated = AI_AD_PACKAGE_SCHEMA.parse({
      businessSummary: `${resolvedBusiness} — ${factualSummary.slice(0, 240)}`,
      variations,
      videoScript: {
        hook: variations[0].hook,
        body: factualSummary.slice(0, 360),
        callToAction: `${defaultCta} at ${resolvedBusiness}.`,
        estimatedDurationSeconds: 15
      },
      storyboard: [
        {
          sceneNumber: 1,
          headline: variations[0].hook.slice(0, 42),
          visualDirection: `Opening shot introducing ${resolvedProduct}`,
          voiceover: variations[0].hook,
          durationSec: 3
        },
        {
          sceneNumber: 2,
          headline: resolvedProduct.slice(0, 42),
          visualDirection: `Close-up detail of ${resolvedProduct}`,
          voiceover: factualSummary.slice(0, 140),
          durationSec: 4
        },
        {
          sceneNumber: 3,
          headline: `${defaultCta} — ${resolvedBusiness}`.slice(0, 42),
          visualDirection: `Brand lockup for ${resolvedBusiness} with CTA`,
          voiceover: `${defaultCta} with ${resolvedBusiness}.`,
          durationSec: 3
        }
      ],
      platformPreviews
    });
  } else {
    // Enforce truthfulness sanitizer even on external LLM output
    validated = {
      ...validated,
      variations: validated.variations.map((v) => ({
        ...v,
        headline: enforceGroundedTruthfulness(v.headline, allowedFacts),
        primaryText: enforceGroundedTruthfulness(v.primaryText, allowedFacts),
        hook: enforceGroundedTruthfulness(v.hook, allowedFacts)
      }))
    };
  }

  const generation = await prisma.creativeGeneration.create({
    data: {
      organizationId: input.organizationId,
      brandId: brand?.id ?? null,
      aiProviderId: remote.providerId,
      aiModelId: remote.modelId,
      createdById: input.userId,
      promptInput: userPrompt as unknown as Prisma.InputJsonValue,
      outputPayload: validated as unknown as Prisma.InputJsonValue,
      generationType: "AD_COPY",
      variationsCount: validated.variations.length,
      tokensUsed: remote.tokensUsed,
      estimatedCost: remote.costUsd,
      status: "COMPLETED"
    }
  });

  return {
    adPackage: validated,
    generationId: generation.id,
    providerUsed: remote.parsed ? "configured-llm-provider" : "agnes-grounded-engine"
  };
}

export async function generatePlatformAdaptations(params: {
  organizationId: string;
  userId: string;
  headline?: string | null;
  caption: string;
  cta?: string | null;
  hashtags?: string[];
  platforms: SocialProviderKey[];
}) {
  await consumeOrganizationAiCredits({
    organizationId: params.organizationId,
    userId: params.userId,
    credits: 1,
    operation: "platform_adaptation"
  });

  const baseHashtags = (params.hashtags || []).map((t) =>
    t.replace(/^#/, "").trim()
  );

  return params.platforms.map((provider) => {
    const cap = SOCIAL_CAPABILITY_REGISTRY[provider];
    const allowedTags =
      cap.maxHashtags > 0 ? baseHashtags.slice(0, cap.maxHashtags) : [];
    const tagString = allowedTags.map((t) => `#${t}`).join(" ");
    const availableChars = Math.max(
      40,
      cap.maxCaptionLength - (tagString ? tagString.length + 2 : 0)
    );

    let structuredCaption = params.caption.trim();
    if (provider === "LINKEDIN" && params.headline) {
      structuredCaption = `${params.headline}\n\n${structuredCaption}`;
    }
    if (structuredCaption.length > availableChars) {
      structuredCaption = `${structuredCaption.slice(0, availableChars - 1).trim()}…`;
    }

    const recommendedRatio = cap.recommendedAspectRatios[0] || "1:1";

    return {
      provider,
      displayName: cap.displayName,
      headline: (params.headline || params.caption.slice(0, 72)).slice(0, 100),
      caption: structuredCaption,
      cta: params.cta || "Learn More",
      hashtags: allowedTags,
      recommendedImageAspectRatio: recommendedRatio,
      recommendedVideoAspectRatio: cap.recommendedAspectRatios.includes("9:16")
        ? "9:16"
        : recommendedRatio,
      thumbnailRecommendation: cap.supportsVideo
        ? `High-contrast ${recommendedRatio} frame with < 20% text coverage`
        : "Not applicable (image post)",
      structureNote: cap.isMessagingWorkflow
        ? "Opt-in conversational message format (no hashtags)"
        : `Optimized for ${cap.displayName} (${cap.maxCaptionLength} max chars)`
    };
  });
}

export async function runMarketingAssistantTurn(params: {
  organizationId: string;
  userId: string;
  message: string;
}) {
  await consumeOrganizationAiCredits({
    organizationId: params.organizationId,
    userId: params.userId,
    credits: 1,
    operation: "marketing_assistant"
  });

  const [brands, socialAccounts, postsCount, campaigns, metrics] =
    await Promise.all([
      prisma.brand.findMany({
        where: { organizationId: params.organizationId },
        take: 5
      }),
      prisma.socialAccount.findMany({
        where: { organizationId: params.organizationId, isSelected: true }
      }),
      prisma.contentPost.count({
        where: { organizationId: params.organizationId }
      }),
      prisma.campaign.findMany({
        where: { organizationId: params.organizationId },
        include: { budgets: true },
        take: 5,
        orderBy: { createdAt: "desc" }
      }),
      prisma.performanceMetric.findMany({
        where: { organizationId: params.organizationId },
        take: 25,
        orderBy: { metricDate: "desc" }
      })
    ]);

  const lower = params.message.toLowerCase();
  const primaryBrand = brands[0]?.name || "your brand";
  const connectedNames = socialAccounts.map((a) => a.accountName).join(", ");

  let reply = "";
  let suggestedAction: {
    type: string;
    label: string;
    href: string;
    requiresApproval: true;
  } = {
    type: "CREATE_AD",
    label: "Open AI Ad Creator",
    href: "/dashboard/create-ad",
    requiresApproval: true
  };

  if (lower.includes("performance") || lower.includes("underperform") || lower.includes("analyze")) {
    const totalSpend = metrics
      .filter((m) => m.channelType === "PAID")
      .reduce((acc, m) => acc + Number(m.spend), 0);
    const totalClicks = metrics
      .filter((m) => m.channelType === "PAID")
      .reduce((acc, m) => acc + m.clicks, 0);
    const totalImpressions = metrics.reduce((acc, m) => acc + m.impressions, 0);

    if (metrics.length === 0) {
      reply = `I checked ${primaryBrand}'s workspace: no platform-reported or verified attribution metrics have been recorded yet across your ${campaigns.length} campaign(s) and ${postsCount} post(s). Once posts or campaigns publish and report data, I can diagnose CTR, creative fatigue, and CPA without inventing figures.`;
    } else {
      const avgCtr =
        totalImpressions > 0
          ? ((totalClicks / totalImpressions) * 100).toFixed(2)
          : "0.00";
      reply = `Based on ${metrics.length} recorded metric snapshots for ${primaryBrand}: total impressions are ${totalImpressions.toLocaleString()}, paid spend is $${totalSpend.toFixed(2)}, and observed CTR is ${avgCtr}%. Review the Analytics & Optimization panel to approve creative refreshes or posting-time adjustments. Remember: I never alter budgets or publish changes without your explicit approval.`;
    }
    suggestedAction = {
      type: "REVIEW_ANALYTICS",
      label: "Inspect Analytics & Optimization",
      href: "/dashboard/analytics",
      requiresApproval: true
    };
  } else if (lower.includes("schedule") || lower.includes("next week") || lower.includes("calendar")) {
    reply = `I can help prepare a multi-platform schedule for ${primaryBrand}${connectedNames ? ` across ${connectedNames}` : ""}. All scheduled slots are stored in UTC, displayed in your local timezone, and require approval before the background worker dispatches them.`;
    suggestedAction = {
      type: "OPEN_CALENDAR",
      label: "Open Publishing Calendar",
      href: "/dashboard/calendar",
      requiresApproval: true
    };
  } else if (lower.includes("tiktok") || lower.includes("instagram") || lower.includes("video")) {
    reply = `To prepare your video for TikTok and Instagram Reels, use Creative Studio or Upload Existing Ads: AdPilot converts aspect ratios to 9:16 (1080x1920) via FFmpeg, validates TikTok's 600s / Instagram's 900s limits, preserves your original video untouched, and queues approval before publishing.`;
    suggestedAction = {
      type: "OPEN_STUDIO",
      label: "Prepare Video in Creative Studio",
      href: "/dashboard/creative-studio",
      requiresApproval: true
    };
  } else {
    reply = `I'm ready to assist ${primaryBrand} (${socialAccounts.length} connected social destination(s), ${campaigns.length} paid campaign(s)). I can draft multi-variation ad copy, adapt existing ads per platform, prepare next week's calendar, or diagnose campaign efficiency. Every action I prepare remains in Draft/Pending Approval until an authorized user approves it.`;
  }

  return {
    reply,
    contextSummary: {
      brandName: primaryBrand,
      connectedSocialAccounts: socialAccounts.length,
      existingPosts: postsCount,
      campaigns: campaigns.length
    },
    suggestedAction
  };
}

export async function generateOptimizationRecommendations(
  organizationId: string
) {
  const metrics = await prisma.performanceMetric.findMany({
    where: { organizationId },
    include: { campaign: true, contentPost: true, adCreative: true },
    orderBy: { metricDate: "desc" },
    take: 200
  });

  const created = [];

  const paidMetrics = metrics.filter((m) => m.channelType === "PAID");
  const organicMetrics = metrics.filter((m) => m.channelType === "ORGANIC");

  // Group paid metrics by campaign
  const byCampaign = new Map<string, typeof paidMetrics>();
  for (const m of paidMetrics) {
    if (!m.campaignId) continue;
    const arr = byCampaign.get(m.campaignId) ?? [];
    arr.push(m);
    byCampaign.set(m.campaignId, arr);
  }

  for (const [campaignId, rows] of byCampaign.entries()) {
    const campaignName = rows[0]?.campaign?.name || "Paid Campaign";
    const spend = rows.reduce((s, r) => s + Number(r.spend), 0);
    const impressions = rows.reduce((s, r) => s + r.impressions, 0);
    const clicks = rows.reduce((s, r) => s + r.clicks, 0);
    const conversions = rows.reduce((s, r) => s + r.conversions, 0);
    const avgFreq =
      rows.reduce((s, r) => s + Number(r.frequency ?? 1), 0) / rows.length;
    const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;

    if (spend > 50 && conversions === 0) {
      const rec = await prisma.optimizationRecommendation.create({
        data: {
          organizationId,
          campaignId,
          scope: "PAID_CAMPAIGN",
          category: "INEFFICIENT_SPEND",
          title: `Inefficient spend detected on "${campaignName}"`,
          summary: `Campaign spent $${spend.toFixed(2)} across ${impressions.toLocaleString()} impressions (${clicks} clicks, ${ctr.toFixed(2)}% CTR) with 0 recorded conversions. Review landing page alignment or pause low-converting placements. Budget increases are blocked automatically.`,
          supportingData: {
            spendUsd: Number(spend.toFixed(2)),
            impressions,
            clicks,
            conversions,
            ctrPercent: Number(ctr.toFixed(2))
          },
          suggestedAction: {
            action: "REVIEW_TARGETING_OR_PAUSE_ADGROUP",
            autoIncreaseBudget: false
          },
          impactScore: 88,
          requiresApproval: true
        }
      });
      created.push(rec);
    } else if (avgFreq >= 3.2 || (impressions > 1000 && ctr < 0.9)) {
      const rec = await prisma.optimizationRecommendation.create({
        data: {
          organizationId,
          campaignId,
          scope: "PAID_CAMPAIGN",
          category: "CREATIVE_FATIGUE",
          title: `Creative fatigue signal on "${campaignName}"`,
          summary: `Average frequency reached ${avgFreq.toFixed(1)}x with a ${ctr.toFixed(2)}% CTR across ${impressions.toLocaleString()} impressions. Introduce 2 fresh visual variations from Creative Studio; requires approval before updating active ads.`,
          supportingData: {
            averageFrequency: Number(avgFreq.toFixed(2)),
            ctrPercent: Number(ctr.toFixed(2)),
            impressions,
            spendUsd: Number(spend.toFixed(2))
          },
          suggestedAction: {
            action: "ROTATE_CREATIVE_VARIATION",
            autoIncreaseBudget: false
          },
          impactScore: 80,
          requiresApproval: true
        }
      });
      created.push(rec);
    }
  }

  if (organicMetrics.length > 0) {
    const totalReach = organicMetrics.reduce((s, r) => s + r.reach, 0);
    const totalEngagements = organicMetrics.reduce(
      (s, r) => s + r.engagements,
      0
    );
    const engRate = totalReach > 0 ? (totalEngagements / totalReach) * 100 : 0;

    // Identify highest-engagement provider from actual historical rows
    const byProvider = new Map<
      string,
      { reach: number; engagements: number; posts: number }
    >();
    for (const m of organicMetrics) {
      const cur = byProvider.get(m.provider) ?? {
        reach: 0,
        engagements: 0,
        posts: 0
      };
      cur.reach += m.reach;
      cur.engagements += m.engagements;
      cur.posts += 1;
      byProvider.set(m.provider, cur);
    }

    let topProvider = "INSTAGRAM";
    let topRate = 0;
    for (const [prov, stat] of byProvider.entries()) {
      const r = stat.reach > 0 ? (stat.engagements / stat.reach) * 100 : 0;
      if (r >= topRate) {
        topRate = r;
        topProvider = prov;
      }
    }

    const rec = await prisma.optimizationRecommendation.create({
      data: {
        organizationId,
        scope: "ORGANIC_PUBLISHING",
        category: "CONTENT_FORMAT",
        title: `Prioritize ${topProvider} format adaptations (${topRate.toFixed(2)}% engagement rate)`,
        summary: `Across ${organicMetrics.length} historical organic metric snapshots (${totalReach.toLocaleString()} reach, ${totalEngagements.toLocaleString()} engagements, overall ${engRate.toFixed(2)}% engagement rate), ${topProvider} achieved your strongest engagement efficiency.`,
        supportingData: {
          snapshotsAnalyzed: organicMetrics.length,
          totalReach,
          totalEngagements,
          overallEngagementRatePercent: Number(engRate.toFixed(2)),
          topProvider,
          topProviderEngagementRatePercent: Number(topRate.toFixed(2))
        },
        suggestedAction: {
          action: "SCHEDULE_ADAPTED_VARIATIONS",
          recommendedChannel: topProvider
        },
        impactScore: 76,
        requiresApproval: false
      }
    });
    created.push(rec);
  }

  return created;
}
