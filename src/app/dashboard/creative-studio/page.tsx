"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Palette,
  Crop,
  Film,
  RefreshCw,
  Image as ImageIcon
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

interface StudioAsset {
  id: string;
  originalFileName: string;
  mediaType: "IMAGE" | "VIDEO";
  aspectRatio?: string | null;
  width?: number | null;
  height?: number | null;
  durationSeconds?: number | null;
  parentAssetId?: string | null;
}

export default function CreativeStudioPage() {
  const { toast } = useAppUi();
  const [assets, setAssets] = useState<StudioAsset[]>([]);
  const [tab, setTab] = useState<"BANNER" | "TRANSFORM" | "VIDEO">("BANNER");

  const [headline, setHeadline] = useState("Radiant Skin, Zero Compromise");
  const [subheadline, setSubheadline] = useState(
    "Formulated for daily protection and effortless hydration."
  );
  const [ctaText, setCtaText] = useState("Shop Collection");
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "4:5" | "9:16" | "16:9">("1:1");
  const [primaryColor, setPrimaryColor] = useState("#10B981");
  const [brandName, setBrandName] = useState("Zuri Botanical");

  const [sourceImageId, setSourceImageId] = useState("");
  const [transformRatio, setTransformRatio] = useState<"1:1" | "4:5" | "9:16" | "16:9" | "2:3">("9:16");
  const [overlayHeadline, setOverlayHeadline] = useState("");
  const [overlayCta, setOverlayCta] = useState("Learn More");

  const [scene1, setScene1] = useState("Tired of dull morning skin?");
  const [scene2, setScene2] = useState("Cold-pressed Vitamin C + Marula");
  const [scene3, setScene3] = useState("Order online today");
  const [videoRatio, setVideoRatio] = useState<"9:16" | "1:1" | "16:9">("9:16");

  const [working, setWorking] = useState(false);

  const loadAssets = useCallback(async () => {
    const res = await apiFetch<{ assets: StudioAsset[] }>("/api/media").catch(
      () => ({ assets: [] })
    );
    setAssets(res.assets);
    const firstImg = res.assets.find((a) => a.mediaType === "IMAGE");
    if (firstImg && !sourceImageId) setSourceImageId(firstImg.id);
  }, [sourceImageId]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  async function handleGenerateBanner(e: React.FormEvent) {
    e.preventDefault();
    setWorking(true);
    try {
      await apiFetch("/api/studio", {
        method: "POST",
        body: JSON.stringify({
          operation: "RENDER_IMAGE",
          templateType: "PRODUCT_SHOWCASE",
          headline,
          subheadline,
          cta: ctaText,
          aspectRatio,
          primaryColor,
          brandName
        })
      });
      toast({
        title: "Banner creative rendered",
        description: `${aspectRatio} high-resolution PNG added to Asset Library.`
      });
      await loadAssets();
    } catch (err) {
      toast({
        title: "Render failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  async function handleTransformImage(e: React.FormEvent) {
    e.preventDefault();
    if (!sourceImageId) return;
    setWorking(true);
    try {
      await apiFetch("/api/studio", {
        method: "POST",
        body: JSON.stringify({
          operation: "TRANSFORM_IMAGE",
          sourceAssetId: sourceImageId,
          aspectRatio: transformRatio,
          headlineOverlay: overlayHeadline || undefined,
          ctaOverlay: overlayCta || undefined,
          brandColor: primaryColor
        })
      });
      toast({
        title: "Derived creative saved",
        description: `Adapted to ${transformRatio} while preserving original asset.`
      });
      await loadAssets();
    } catch (err) {
      toast({
        title: "Transform failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  async function handleStoryboardVideo(e: React.FormEvent) {
    e.preventDefault();
    setWorking(true);
    try {
      await apiFetch("/api/studio", {
        method: "POST",
        body: JSON.stringify({
          operation: "STORYBOARD_VIDEO",
          aspectRatio: videoRatio,
          primaryColor,
          brandName,
          scenes: [
            { headline: scene1, subtext: brandName, durationSec: 2 },
            { headline: scene2, subtext: "Verified Quality", durationSec: 2 },
            { headline: scene3, subtext: ctaText, durationSec: 2 }
          ]
        })
      });
      toast({
        title: "Queued in pg-boss creative-generation worker",
        description:
          "FFmpeg is rendering your H.264 MP4 in the background. Click Refresh in a few seconds.",
        variant: "info"
      });
      setTimeout(loadAssets, 4000);
    } catch (err) {
      toast({
        title: "Video queue failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Creative Studio"
        subtitle="Sharp high-speed image rendering, multi-ratio adaptation, and background FFmpeg short-form video synthesis."
        actions={
          <button
            type="button"
            onClick={loadAssets}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] px-3 py-2 text-xs font-semibold hover:border-emerald-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Library
          </button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-5">
          <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 dark:bg-[#0C1017] p-1">
            <button
              type="button"
              onClick={() => setTab("BANNER")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-semibold ${
                tab === "BANNER"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-500"
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              Banner
            </button>
            <button
              type="button"
              onClick={() => setTab("TRANSFORM")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-semibold ${
                tab === "TRANSFORM"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-500"
              }`}
            >
              <Crop className="h-3.5 w-3.5" />
              Resize / Crop
            </button>
            <button
              type="button"
              onClick={() => setTab("VIDEO")}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-xs font-semibold ${
                tab === "VIDEO"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-500"
              }`}
            >
              <Film className="h-3.5 w-3.5" />
              Short Video
            </button>
          </div>

          {tab === "BANNER" && (
            <form onSubmit={handleGenerateBanner} className="space-y-3">
              <div>
                <label className="block text-xs font-medium">Brand Label</label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Headline *</label>
                <input
                  type="text"
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Subheadline</label>
                <textarea
                  rows={2}
                  value={subheadline}
                  onChange={(e) => setSubheadline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium">CTA</label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Ratio</label>
                  <select
                    value={aspectRatio}
                    onChange={(e) =>
                      setAspectRatio(
                        e.target.value as "1:1" | "4:5" | "9:16" | "16:9"
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2 py-2 text-xs"
                  >
                    {["1:1", "4:5", "9:16", "16:9"].map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium">Accent</label>
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-transparent"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={working}
                className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {working ? "Rendering..." : "Render PNG Banner"}
              </button>
            </form>
          )}

          {tab === "TRANSFORM" && (
            <form onSubmit={handleTransformImage} className="space-y-3">
              <div>
                <label className="block text-xs font-medium">
                  Source Image (Original Kept Untouched)
                </label>
                <select
                  value={sourceImageId}
                  onChange={(e) => setSourceImageId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                >
                  {assets
                    .filter((a) => a.mediaType === "IMAGE")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.originalFileName} ({a.aspectRatio || "img"})
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Target Platform Aspect Ratio
                </label>
                <select
                  value={transformRatio}
                  onChange={(e) =>
                    setTransformRatio(
                      e.target.value as "1:1" | "4:5" | "9:16" | "16:9" | "2:3"
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                >
                  <option value="9:16">9:16 (Reels / TikTok / Shorts)</option>
                  <option value="4:5">4:5 (Instagram / Facebook Feed)</option>
                  <option value="1:1">1:1 (Square Universal)</option>
                  <option value="16:9">16:9 (YouTube / X Landscape)</option>
                  <option value="2:3">2:3 (Pinterest Vertical Pin)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Optional Headline Overlay
                </label>
                <input
                  type="text"
                  value={overlayHeadline}
                  onChange={(e) => setOverlayHeadline(e.target.value)}
                  placeholder="Limited Weekend Offer"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Optional CTA Badge
                </label>
                <input
                  type="text"
                  value={overlayCta}
                  onChange={(e) => setOverlayCta(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={working || !sourceImageId}
                className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {working ? "Processing..." : "Create Adapted Image Asset"}
              </button>
            </form>
          )}

          {tab === "VIDEO" && (
            <form onSubmit={handleStoryboardVideo} className="space-y-3">
              <p className="text-xs text-slate-500">
                Renders a real H.264 MP4 video asynchronously via the dedicated
                pg-boss worker + FFmpeg (never blocking serverless HTTP).
              </p>
              <div>
                <label className="block text-xs font-medium">
                  Scene 1 Hook
                </label>
                <input
                  type="text"
                  required
                  value={scene1}
                  onChange={(e) => setScene1(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Scene 2 Value Proposition
                </label>
                <input
                  type="text"
                  required
                  value={scene2}
                  onChange={(e) => setScene2(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Scene 3 Call to Action
                </label>
                <input
                  type="text"
                  required
                  value={scene3}
                  onChange={(e) => setScene3(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Video Aspect Ratio
                </label>
                <select
                  value={videoRatio}
                  onChange={(e) =>
                    setVideoRatio(e.target.value as "9:16" | "1:1" | "16:9")
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                >
                  <option value="9:16">9:16 Reels / TikTok / Shorts</option>
                  <option value="1:1">1:1 Square Feed Video</option>
                  <option value="16:9">16:9 YouTube Widescreen</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={working}
                className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {working ? "Queueing..." : "Queue FFmpeg Storyboard Video"}
              </button>
            </form>
          )}
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-7">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-emerald-500" />
            Workspace Creative Asset Library ({assets.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-2.5"
              >
                {asset.mediaType === "IMAGE" ? (
                  <img
                    src={`/api/media/${asset.id}/file`}
                    alt={asset.originalFileName}
                    className="h-36 w-full rounded-lg object-cover"
                  />
                ) : (
                  <video
                    src={`/api/media/${asset.id}/file`}
                    controls
                    className="h-36 w-full rounded-lg bg-black object-cover"
                  />
                )}
                <p className="mt-2 truncate text-xs font-semibold">
                  {asset.originalFileName}
                </p>
                <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-500">
                  <span>{asset.aspectRatio || asset.mediaType}</span>
                  <span>
                    {asset.width && asset.height
                      ? `${asset.width}×${asset.height}`
                      : `${asset.durationSeconds ?? 0}s`}
                  </span>
                </div>
                {asset.parentAssetId && (
                  <span className="mt-1 inline-block rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-500">
                    Derived variation
                  </span>
                )}
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
