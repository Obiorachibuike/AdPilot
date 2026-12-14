"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  SlidersHorizontal,
  Image as ImageIcon,
  Send,
  Layers,
  Check,
  X,
  Film
} from "lucide-react";
import { apiFetch, formatFrontendError } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

const AD_CATEGORIES = [
  "Product Launch Ads",
  "E-commerce Product Ads",
  "Local Business Promotions",
  "Restaurant / Food Promotions",
  "Real Estate Listings",
  "Event Announcements",
  "App / SaaS Promotions",
  "Course / Education Promotions",
  "Lead Generation Ads",
  "Discount / Seasonal Sales",
  "Brand Awareness Ads",
  "Testimonial / Social Proof Ads",
  "Carousel Ads",
  "Short-Form Video Ads (Reels, TikTok, YouTube Shorts)"
];

const PLATFORMS = [
  "INSTAGRAM",
  "FACEBOOK_PAGE",
  "TIKTOK",
  "YOUTUBE",
  "LINKEDIN",
  "X",
  "PINTEREST",
  "WHATSAPP_BUSINESS"
];

interface GeneratedVariation {
  headline: string;
  primaryText: string;
  description: string;
  cta: string;
  hook: string;
  hashtags: string[];
  imageConcept?: string;
}

interface BrandOption {
  id: string;
  name: string;
  primaryColor: string;
}

interface SocialAccountItem {
  id: string;
  provider: string;
  accountName: string;
}

export default function CreateAdPage() {
  const router = useRouter();
  const { toast } = useAppUi();

  const [brands, setBrands] = useState<BrandOption[]>([]);
  const [accounts, setAccounts] = useState<SocialAccountItem[]>([]);
  const [brandId, setBrandId] = useState<string>("");

  const [productName, setProductName] = useState("");
  const [description, setDescription] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [offerText, setOfferText] = useState("");
  const [promptInstruction, setPromptInstruction] = useState("");
  const [adCategory, setAdCategory] = useState(AD_CATEGORIES[0]);
  const [objective, setObjective] = useState("SALES");
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([
    "INSTAGRAM",
    "FACEBOOK_PAGE",
    "LINKEDIN"
  ]);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [targetAudience, setTargetAudience] = useState(
    "Decision-makers and active shoppers"
  );
  const [tone, setTone] = useState("Clear, confident, and helpful");
  const [language, setLanguage] = useState("en");
  const [creativeStyle, setCreativeStyle] = useState(
    "Modern editorial product showcase"
  );
  const [variationCount, setVariationCount] = useState(3);

  const [generating, setGenerating] = useState(false);
  const generationRequestRef = useRef<{
    payloadSnapshot: string;
    idempotencyKey: string;
  } | null>(null);
  const [variations, setVariations] = useState<GeneratedVariation[]>([]);
  const [videoScenes, setVideoScenes] = useState<
    Array<{ sceneNumber?: number; headline?: string; voiceover?: string }>
  >([]);
  const [activeVarIdx, setActiveVarIdx] = useState(0);
  const [providerUsed, setProviderUsed] = useState("");

  const [editHeadline, setEditHeadline] = useState("");
  const [editCopy, setEditCopy] = useState("");
  const [editCta, setEditCta] = useState("");
  const [editHashtags, setEditHashtags] = useState("");

  const [renderedAssetId, setRenderedAssetId] = useState<string | null>(null);
  const [renderingBanner, setRenderingBanner] = useState(false);

  const [adapting, setAdapting] = useState(false);
  const [adaptations, setAdaptations] = useState<
    Record<
      string,
      {
        caption: string;
        headline: string;
        hashtags: string[];
        aspectRatio: string;
        accepted: boolean;
      }
    >
  >({});

  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [savingPost, setSavingPost] = useState(false);

  useEffect(() => {
    apiFetch<{ brands: BrandOption[] }>("/api/brands")
      .then((r) => {
        setBrands(r.brands);
        if (r.brands[0]) setBrandId(r.brands[0].id);
      })
      .catch(() => {});
    apiFetch<{ socialAccounts: SocialAccountItem[] }>("/api/platforms")
      .then((r) => {
        setAccounts(r.socialAccounts);
        setSelectedAccountIds(r.socialAccounts.slice(0, 2).map((a) => a.id));
      })
      .catch(() => {});
  }, []);

  function selectVariation(v: GeneratedVariation, idx: number) {
    setActiveVarIdx(idx);
    setEditHeadline(v.headline);
    setEditCopy(v.primaryText);
    setEditCta(v.cta);
    setEditHashtags((v.hashtags || []).join(" "));
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    const requestBody = {
      brandId: brandId || null,
      productName,
      businessName: productName,
      productDescription: description,
      websiteUrl: websiteUrl || undefined,
      promotionalOffer: offerText || undefined,
      instruction: promptInstruction || undefined,
      category: adCategory,
      objective,
      platforms: selectedPlatforms,
      audience: targetAudience,
      tone,
      language,
      creativeStyle,
      variationsCount: variationCount,
      renderBannerImage: true
    };
    const payloadSnapshot = JSON.stringify(requestBody);
    if (
      !generationRequestRef.current ||
      generationRequestRef.current.payloadSnapshot !== payloadSnapshot
    ) {
      const idempotencyKey =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      generationRequestRef.current = { payloadSnapshot, idempotencyKey };
    }

    const idempotencyKey = generationRequestRef.current.idempotencyKey;
    setGenerating(true);
    setRenderedAssetId(null);
    try {
      const accepted = await apiFetch<{
        jobId: string;
        statusUrl: string;
        status: string;
        progress: number;
      }>("/api/ai/generate", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(requestBody)
      });

      type GeneratedJobResult = {
        providerUsed: string;
        providerSlug: string | null;
        modelIdentifier: string | null;
        generationSource: "REMOTE_PROVIDER" | "LOCAL_GROUNDED_TEMPLATE";
        adPackage: {
          variations: GeneratedVariation[];
          storyboard?: Array<{
            sceneNumber?: number;
            headline?: string;
            voiceover?: string;
          }>;
        };
        renderedAsset?: { id: string } | null;
      };
      type GenerationJobStatus = {
        status: string;
        result: GeneratedJobResult | null;
        error: {
          code: string;
          message: string;
          resolution: string | null;
          statusCode: number;
          referenceId: string | null;
        } | null;
      };

      let result: GeneratedJobResult | null = null;
      for (let attempt = 0; attempt < 120; attempt += 1) {
        const job = await apiFetch<GenerationJobStatus>(accepted.statusUrl);
        if (job.status === "SUCCEEDED") {
          result = job.result;
          break;
        }
        if (job.status === "FAILED") {
          generationRequestRef.current = null;
          const failure = job.error;
          const message = [
            failure?.message || "The generation job failed.",
            failure?.resolution ? `Recovery: ${failure.resolution}` : null,
            failure?.referenceId ? `Reference: ${failure.referenceId}` : null
          ]
            .filter(Boolean)
            .join(" · ");
          toast({ title: "Generation failed", description: message, variant: "error" });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }

      if (!result) {
        toast({
          title: "Generation is still processing",
          description: `Job ${accepted.jobId} remains queued or running. You can retry this request safely.`,
          variant: "error"
        });
        return;
      }

      generationRequestRef.current = null;
      const list = result.adPackage.variations || [];
      setVariations(list);
      setVideoScenes(result.adPackage.storyboard || []);
      setProviderUsed(
        result.generationSource === "REMOTE_PROVIDER"
          ? result.providerUsed
          : "Grounded template fallback"
      );
      if (result.renderedAsset?.id) {
        setRenderedAssetId(result.renderedAsset.id);
      }
      if (list[0]) {
        selectVariation(list[0], 0);
      }
      const sourceDescription =
        result.generationSource === "REMOTE_PROVIDER"
          ? `Provider used: ${result.providerUsed}.`
          : "The output came from AdPilot's deterministic grounded-template fallback; no remote model output was used.";
      toast({
        title: `Generated ${list.length} ad variations`,
        description: `${sourceDescription} Review, edit, adapt per platform, or save a draft for approval.`
      });
    } catch (err) {
      const formatted = formatFrontendError(err);
      toast({
        title: formatted.title || "Generation failed",
        description: [
          formatted.message,
          formatted.resolution ? `Recovery: ${formatted.resolution}` : null,
          formatted.referenceId ? `Reference: ${formatted.referenceId}` : null
        ]
          .filter(Boolean)
          .join(" · "),
        variant: "error"
      });
    } finally {
      setGenerating(false);
    }
  }

  async function handleRenderStudioBanner() {
    if (!editHeadline) return;
    setRenderingBanner(true);
    try {
      const activeBrand = brands.find((b) => b.id === brandId);
      const res = await apiFetch<{ asset: { id: string } }>("/api/studio", {
        method: "POST",
        body: JSON.stringify({
          operation: "RENDER_IMAGE",
          templateType: "PRODUCT_SHOWCASE",
          aspectRatio: "1:1",
          brandName: activeBrand?.name || productName || "AdPilot",
          headline: editHeadline,
          subheadline: editCopy.slice(0, 140) || "Featured Highlight",
          cta: editCta || "Learn More",
          primaryColor: activeBrand?.primaryColor || "#10B981"
        })
      });
      setRenderedAssetId(res.asset.id);
      toast({
        title: "Banner rendered in Creative Studio",
        description: "1080×1080 PNG generated and attached."
      });
    } catch (err) {
      toast({
        title: "Banner render failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setRenderingBanner(false);
    }
  }

  async function handleAdaptPlatforms() {
    if (!editCopy) return;
    setAdapting(true);
    try {
      const res = await apiFetch<{
        adaptations: Array<{
          provider: string;
          platform?: string;
          adaptedCaption: string;
          adaptedHeadline?: string;
          hashtags?: string[];
          recommendedAspectRatio?: string;
        }>;
      }>("/api/ai/adapt", {
        method: "POST",
        body: JSON.stringify({
          headline: editHeadline,
          caption: editCopy,
          cta: editCta,
          platforms: selectedPlatforms
        })
      });

      const next: typeof adaptations = {};
      for (const a of res.adaptations) {
        const key = a.provider || a.platform || "INSTAGRAM";
        next[key] = {
          caption: a.adaptedCaption,
          headline: a.adaptedHeadline || editHeadline,
          hashtags: a.hashtags || [],
          aspectRatio: a.recommendedAspectRatio || "1:1",
          accepted: true
        };
      }
      setAdaptations(next);
      toast({
        title: "Adapted for selected platforms",
        description:
          "Compare side-by-side and accept or reject each channel individually."
      });
    } catch (err) {
      toast({
        title: "Adaptation failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setAdapting(false);
    }
  }

  async function handleSavePost(submitForApproval: boolean) {
    if (!editCopy.trim() || selectedAccountIds.length === 0) return;
    setSavingPost(true);
    try {
      const created = await apiFetch<{ post: { id: string } }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          brandId: brandId || null,
          title: `${productName || "AI Campaign"} — ${editHeadline.slice(0, 45)}`,
          sourceType: "AI_GENERATED",
          aiUsed: true,
          caption: editCopy,
          headline: editHeadline,
          cta: editCta,
          landingPageUrl: websiteUrl || null,
          hashtags: editHashtags
            .split(/\s+/)
            .map((h) => h.trim())
            .filter(Boolean),
          mediaAssetIds: renderedAssetId ? [renderedAssetId] : [],
          socialAccountIds: selectedAccountIds
        })
      });

      // Persist any accepted per-platform adaptations
      for (const [prov, item] of Object.entries(adaptations)) {
        if (item.accepted) {
          await apiFetch("/api/ai/adapt", {
            method: "PATCH",
            body: JSON.stringify({
              contentPostId: created.post.id,
              provider: prov,
              accepted: true,
              adaptedCaption: item.caption,
              adaptedHeadline: item.headline,
              adaptedHashtags: item.hashtags
            })
          }).catch(() => {});
        }
      }

      if (submitForApproval) {
        await apiFetch("/api/approvals", {
          method: "POST",
          body: JSON.stringify({
            targetType: "CONTENT_POST",
            targetId: created.post.id,
            notes: "AI-generated creative submitted for review"
          })
        });
        toast({
          title: "Submitted for approval",
          description: "Immutable SHA-256 content snapshot locked for review."
        });
        router.push("/dashboard/approvals");
      } else {
        toast({
          title: "Saved as a draft",
          description:
            "Review it in Content Hub. One-time schedules are available only for enabled sandbox destinations; live publishing is unavailable."
        });
        router.push("/dashboard/published");
      }
    } catch (err) {
      toast({
        title: "Failed to save ad",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setSavingPost(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="AI Ad Creation Engine"
        subtitle="Generate grounded ad copy, image banners, and short-form video scripts for review, without adding unsupported product claims."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-5">
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Product or Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Zuri Vitamin C Serum"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Brand Profile
                </label>
                <select
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                >
                  <option value="">No brand preset</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Product / Service Description *
              </label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Cold-pressed botanical serum formulated for humid climates and daily hydration."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ad Category
                </label>
                <select
                  value={adCategory}
                  onChange={(e) => setAdCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-2 text-xs"
                >
                  {AD_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Campaign Objective
                </label>
                <select
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-2 text-xs"
                >
                  {[
                    "AWARENESS",
                    "TRAFFIC",
                    "ENGAGEMENT",
                    "LEADS",
                    "SALES",
                    "VIDEO_VIEWS"
                  ].map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Website URL (Optional, SSRF-Safe)
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com/product"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Verified Offer (Optional)
                </label>
                <input
                  type="text"
                  value={offerText}
                  onChange={(e) => setOfferText(e.target.value)}
                  placeholder="Free delivery on orders this week"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Target Platforms
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PLATFORMS.map((p) => {
                  const checked = selectedPlatforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() =>
                        setSelectedPlatforms((prev) =>
                          prev.includes(p)
                            ? prev.filter((x) => x !== p)
                            : [...prev, p]
                        )
                      }
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                        checked
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "border-slate-300 dark:border-[#242E3E] text-slate-500"
                      }`}
                    >
                      {p.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-500 hover:underline"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {showAdvanced
                ? "Hide advanced creative controls"
                : "Show advanced audience, tone & variation controls"}
            </button>

            {showAdvanced && (
              <div className="space-y-3 rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3.5">
                <div>
                  <label className="block text-[11px] font-medium">
                    Target Audience
                  </label>
                  <input
                    type="text"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium">Tone</label>
                    <input
                      type="text"
                      value={tone}
                      onChange={(e) => setTone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium">
                      Language
                    </label>
                    <input
                      type="text"
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium">
                      Creative Style
                    </label>
                    <input
                      type="text"
                      value={creativeStyle}
                      onChange={(e) => setCreativeStyle(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium">
                      Variations (1–5)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={variationCount}
                      onChange={(e) =>
                        setVariationCount(Number(e.target.value) || 3)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium">
                    Extra Instruction
                  </label>
                  <input
                    type="text"
                    value={promptInstruction}
                    onChange={(e) => setPromptInstruction(e.target.value)}
                    placeholder="Highlight morning skincare routine"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {generating
                ? "Queued generation is preparing grounded variations..."
                : "Generate Ad Variations"}
            </button>
          </form>
        </SurfaceCard>

        <div className="lg:col-span-7 space-y-5">
          {variations.length === 0 ? (
            <SurfaceCard className="flex min-h-[380px] flex-col items-center justify-center text-center">
              <Sparkles className="h-10 w-10 text-emerald-500/70" />
              <h3 className="mt-3 text-sm font-semibold">
                Your AI Creative Workspace
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Enter your product details on the left and click &ldquo;Generate
                Ad Variations&rdquo;. You will get editable copy, hooks, image
                creatives, video storyboards, and one-click platform adaptations.
              </p>
            </SurfaceCard>
          ) : (
            <>
              <SurfaceCard>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-[#1E2634]">
                  <div className="flex gap-2">
                    {variations.map((v, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => selectVariation(v, idx)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          idx === activeVarIdx
                            ? "bg-emerald-500 text-slate-950"
                            : "border border-slate-300 dark:border-[#242E3E] text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        Variation {idx + 1}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    Generation source: {providerUsed}
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Editable Headline
                    </label>
                    <input
                      type="text"
                      value={editHeadline}
                      onChange={(e) => setEditHeadline(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500">
                      Editable Primary Ad Copy
                    </label>
                    <textarea
                      rows={4}
                      value={editCopy}
                      onChange={(e) => setEditCopy(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs leading-relaxed"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Call to Action
                      </label>
                      <input
                        type="text"
                        value={editCta}
                        onChange={(e) => setEditCta(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Hashtags
                      </label>
                      <input
                        type="text"
                        value={editHashtags}
                        onChange={(e) => setEditHashtags(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  {videoScenes.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3">
                      <p className="text-[11px] font-semibold text-emerald-500 flex items-center gap-1">
                        <Film className="h-3.5 w-3.5" />
                        Short-Form Video Storyboard
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        {videoScenes.map((s, i) => (
                          <li key={i}>
                            <strong>S{s.sceneNumber || i + 1}:</strong>{" "}
                            {s.headline || s.voiceover}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {renderedAssetId && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                      <p className="mb-2 text-xs font-semibold text-emerald-500">
                        Attached Studio Banner Creative
                      </p>
                      <img
                        src={`/api/media/${renderedAssetId}/file`}
                        alt="Generated banner creative"
                        className="h-44 w-44 rounded-lg object-cover border border-slate-700"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={handleRenderStudioBanner}
                      disabled={renderingBanner}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] px-3 py-2 text-xs font-semibold hover:border-emerald-500"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-emerald-500" />
                      {renderingBanner
                        ? "Rendering PNG..."
                        : "Re-Render Studio Image Creative"}
                    </button>
                    <button
                      type="button"
                      onClick={handleAdaptPlatforms}
                      disabled={adapting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] px-3 py-2 text-xs font-semibold hover:border-emerald-500"
                    >
                      <Layers className="h-3.5 w-3.5 text-emerald-500" />
                      {adapting
                        ? "Adapting..."
                        : "Side-by-Side Platform Adaptation"}
                    </button>
                  </div>
                </div>
              </SurfaceCard>

              {Object.keys(adaptations).length > 0 && (
                <SurfaceCard>
                  <h3 className="text-sm font-semibold">
                    Side-by-Side Platform Adaptation (Original Preserved)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Accept or reject individual channel adaptations without
                    overwriting your master copy.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {Object.entries(adaptations).map(([plat, item]) => (
                      <div
                        key={plat}
                        className={`rounded-lg border p-3 ${
                          item.accepted
                            ? "border-emerald-500/40 bg-emerald-500/[0.04]"
                            : "border-slate-200 dark:border-[#1E2634] opacity-60"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">
                            {plat} ({item.aspectRatio})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAdaptations((prev) => ({
                                ...prev,
                                [plat]: {
                                  ...prev[plat],
                                  accepted: !prev[plat].accepted
                                }
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border border-slate-300 dark:border-[#242E3E]"
                          >
                            {item.accepted ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-500" />
                                Accepted
                              </>
                            ) : (
                              <>
                                <X className="h-3 w-3 text-rose-500" />
                                Rejected
                              </>
                            )}
                          </button>
                        </div>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                          {item.caption}
                        </p>
                      </div>
                    ))}
                  </div>
                </SurfaceCard>
              )}

              <SurfaceCard>
                <h3 className="text-sm font-semibold">
                  Select Accounts for Draft
                </h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  Selected destinations are stored on the draft only; this does not publish content.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {accounts.map((acc) => {
                    const active = selectedAccountIds.includes(acc.id);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() =>
                          setSelectedAccountIds((prev) =>
                            prev.includes(acc.id)
                              ? prev.filter((id) => id !== acc.id)
                              : [...prev, acc.id]
                          )
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          active
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                            : "border-slate-300 dark:border-[#242E3E] text-slate-500"
                        }`}
                      >
                        {acc.provider}: {acc.accountName}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={savingPost}
                    onClick={() => handleSavePost(false)}
                    className="rounded-lg border border-slate-300 dark:border-[#242E3E] px-4 py-2 text-xs font-semibold hover:border-emerald-500"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    disabled={savingPost}
                    onClick={() => handleSavePost(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Submit for Approval
                  </button>
                </div>
              </SurfaceCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
