"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  UploadCloud,
  CheckCircle2,
  Sparkles,
  Send,
  CalendarClock,
  ShieldCheck
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

interface UploadedAsset {
  id: string;
  originalFileName: string;
  mimeType: string;
  mediaType: "IMAGE" | "VIDEO";
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  aspectRatio?: string | null;
  durationSeconds?: number | null;
}

interface SocialAccountItem {
  id: string;
  provider: string;
  accountName: string;
  socialConnection?: { isSandbox: boolean; status: string } | null;
}

export default function ExistingAdsPage() {
  const router = useRouter();
  const { toast } = useAppUi();

  const [accounts, setAccounts] = useState<SocialAccountItem[]>([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [existingAssets, setExistingAssets] = useState<UploadedAsset[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  const [title, setTitle] = useState("");
  const [originalHeadline, setOriginalHeadline] = useState("");
  const [originalCaption, setOriginalCaption] = useState("");
  const [originalCta, setOriginalCta] = useState("Learn More");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [hashtagsText, setHashtagsText] = useState("");

  const [useAiPolish, setUseAiPolish] = useState(false);
  const [polishedCaption, setPolishedCaption] = useState("");
  const [polishedHeadline, setPolishedHeadline] = useState("");
  const [polishing, setPolishing] = useState(false);

  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const selectedAccounts = accounts.filter((account) =>
    selectedAccountIds.includes(account.id)
  );
  const canRunSandboxSimulation =
    sandboxEnabled &&
    selectedAccountIds.length > 0 &&
    selectedAccounts.length === selectedAccountIds.length &&
    selectedAccounts.every(
      (account) =>
        account.socialConnection?.isSandbox === true &&
        account.socialConnection.status === "CONNECTED"
    );

  useEffect(() => {
    apiFetch<{
      socialAccounts: SocialAccountItem[];
      sandboxEnabled: boolean;
    }>("/api/platforms")
      .then((r) => {
        setAccounts(r.socialAccounts);
        setSandboxEnabled(r.sandboxEnabled);
        setSelectedAccountIds(r.socialAccounts.slice(0, 2).map((a) => a.id));
      })
      .catch(() => {});

    apiFetch<{ assets: UploadedAsset[] }>("/api/media")
      .then((r) => setExistingAssets(r.assets))
      .catch(() => {});
  }, []);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await apiFetch<{ assets: UploadedAsset[] }>("/api/media", {
        method: "POST",
        body: formData
      });
      const uploaded = res.assets[0];
      if (uploaded) {
        setExistingAssets((prev) => [uploaded, ...prev]);
        setSelectedAssetIds((prev) =>
          prev.includes(uploaded.id) ? prev : [uploaded.id, ...prev]
        );
        if (!title) {
          setTitle(file.name.replace(/\.[^.]+$/, ""));
        }
        toast({
          title: "Original creative uploaded & verified",
          description: `${uploaded.originalFileName} (${uploaded.mediaType}) stored untouched.`
        });
      }
    } catch (err) {
      toast({
        title: "Upload rejected",
        description:
          err instanceof Error ? err.message : "Unsupported file format",
        variant: "error"
      });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleOptionalAiEnhancement() {
    if (!originalCaption.trim()) {
      toast({
        title: "Enter your existing caption first",
        variant: "error"
      });
      return;
    }
    setPolishing(true);
    try {
      const targetProviders = Array.from(
        new Set(
          selectedAccountIds
            .map((id) => accounts.find((a) => a.id === id)?.provider)
            .filter((x): x is string => Boolean(x))
        )
      );
      const res = await apiFetch<{
        adaptations: Array<{
          adaptedCaption: string;
          adaptedHeadline?: string;
        }>;
      }>("/api/ai/adapt", {
        method: "POST",
        body: JSON.stringify({
          caption: originalCaption,
          headline: originalHeadline || title || "Featured Update",
          cta: originalCta || null,
          platforms:
            targetProviders.length > 0 ? targetProviders : ["INSTAGRAM"]
        })
      });
      if (res.adaptations[0]) {
        setPolishedCaption(res.adaptations[0].adaptedCaption);
        setPolishedHeadline(
          res.adaptations[0].adaptedHeadline || originalHeadline
        );
        setUseAiPolish(true);
        toast({
          title: "Optional AI enhancement ready",
          description:
            "Your original caption remains untouched; toggle anytime."
        });
      }
    } catch (err) {
      toast({
        title: "Enhancement failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setPolishing(false);
    }
  }

  async function handlePublishOrSchedule(
    mode: "DRAFT" | "PUBLISH_NOW" | "SCHEDULE"
  ) {
    if (!originalCaption.trim()) {
      toast({
        title: "Caption required",
        description: "Enter your existing ad caption before continuing.",
        variant: "error"
      });
      return;
    }
    if (selectedAccountIds.length === 0) {
      toast({
        title: "Select at least one destination account",
        variant: "error"
      });
      return;
    }
    if (mode !== "DRAFT" && !canRunSandboxSimulation) {
      toast({
        title: "Live publishing and scheduling unavailable",
        description:
          "Only enabled, connected sandbox destinations can run here. Save the ad as a draft until live provider integrations are verified.",
        variant: "error"
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<{
        post: { id: string; organizationId: string };
      }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim() || originalHeadline.trim() || "Uploaded Ad Post",
          sourceType: "UPLOADED_EXISTING",
          aiUsed: Boolean(useAiPolish && polishedCaption),
          caption: originalCaption,
          headline: originalHeadline || null,
          cta: originalCta || null,
          landingPageUrl: destinationUrl || null,
          hashtags: hashtagsText
            .split(/\s+/)
            .map((h) => h.trim())
            .filter(Boolean),
          mediaAssetIds: selectedAssetIds,
          socialAccountIds: selectedAccountIds
        })
      });

      // If optional AI enhancement is toggled on, store as AI_ENHANCED version without overwriting originalCaption!
      if (useAiPolish && polishedCaption) {
        await apiFetch("/api/posts", {
          method: "PATCH",
          body: JSON.stringify({
            id: created.post.id,
            caption: polishedCaption,
            headline: polishedHeadline || originalHeadline || null,
            versionType: "AI_ENHANCED"
          })
        });
      }

      if (mode === "DRAFT") {
        toast({
          title: "Saved existing ad draft",
          description: "Zero AI changes forced; original creative preserved."
        });
        router.push("/dashboard/published");
        return;
      }

      if (mode === "PUBLISH_NOW") {
        try {
          const pub = await apiFetch<{ post: { status: string } }>(
            `/api/posts/${created.post.id}/publish`,
            { method: "POST" }
          );
          const sandboxResult = pub.post.status.startsWith("SANDBOX_");
          toast({
            title: sandboxResult
              ? "Sandbox simulation complete"
              : `Delivery result: ${pub.post.status}`,
            description: sandboxResult
              ? "This was a local sandbox simulation. No content was sent to an external platform."
              : "The connected platform reported a delivery result for your uploaded creative."
          });
          router.push("/dashboard/published");
        } catch (pubErr) {
          const msg = pubErr instanceof Error ? pubErr.message : "";
          if (msg.toLowerCase().includes("approval")) {
            await apiFetch("/api/approvals", {
              method: "POST",
              body: JSON.stringify({
                targetType: "CONTENT_POST",
                targetId: created.post.id,
                notes: "Existing uploaded ad submitted for approval"
              })
            });
            toast({
              title: "Approval required by workspace policy",
              description:
                "Your uploaded ad was submitted to the Approvals queue.",
              variant: "info"
            });
            router.push("/dashboard/approvals");
          } else {
            throw pubErr;
          }
        }
        return;
      }

      if (mode === "SCHEDULE") {
        if (!scheduleDateTime) {
          toast({
            title: "Choose a schedule date & time",
            variant: "error"
          });
          setSubmitting(false);
          return;
        }
        const isoUtc = new Date(scheduleDateTime).toISOString();
        const tz =
          Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
        try {
          await apiFetch(`/api/posts/${created.post.id}/schedule`, {
            method: "POST",
            body: JSON.stringify({
              scheduledAt: isoUtc,
              timezone: tz,
              recurrenceRule: "NONE"
            })
          });
          toast({
            title: "Sandbox simulation scheduled in UTC",
            description:
              "The background worker will run a one-time local simulation. No content will be sent to an external platform."
          });
          router.push("/dashboard/calendar");
        } catch (schedErr) {
          const msg = schedErr instanceof Error ? schedErr.message : "";
          if (msg.toLowerCase().includes("approval")) {
            await apiFetch("/api/approvals", {
              method: "POST",
              body: JSON.stringify({
                targetType: "CONTENT_POST",
                targetId: created.post.id,
                notes: "Submitted prior to scheduling"
              })
            });
            toast({
              title: "Submitted for approval first",
              description:
                "Workspace requires approval before scheduling; review in Approvals.",
              variant: "info"
            });
            router.push("/dashboard/approvals");
          } else {
            throw schedErr;
          }
        }
      }
    } catch (err) {
      toast({
        title: "Operation failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Upload Existing Ads"
        subtitle="Upload finished images, videos, or copy and save a draft without mandatory AI. One-time UTC sandbox schedules are available only for enabled test accounts; live publishing and scheduling are blocked."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">1. Upload Creative Asset</h2>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-500">
              <ShieldCheck className="h-3.5 w-3.5" />
              Original Preserved
            </span>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-[#273244] bg-slate-50 dark:bg-[#0C1017] p-6 text-center hover:border-emerald-500 transition-colors">
            <UploadCloud className="h-8 w-8 text-emerald-500" />
            <span className="mt-2 text-xs font-semibold">
              {uploading
                ? "Verifying magic bytes & storing..."
                : "Click to upload JPG, PNG, WebP, GIF, MP4, or MOV"}
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              Verified binary signature · Stored without compression loss
            </span>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,image/*,video/*"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>

          <div>
            <p className="text-xs font-medium text-slate-500 mb-2">
              Select uploaded asset(s) for this post ({selectedAssetIds.length}{" "}
              selected)
            </p>
            <div className="grid grid-cols-2 gap-2.5 max-h-72 overflow-y-auto">
              {existingAssets.map((asset) => {
                const selected = selectedAssetIds.includes(asset.id);
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() =>
                      setSelectedAssetIds((prev) =>
                        prev.includes(asset.id)
                          ? prev.filter((x) => x !== asset.id)
                          : [...prev, asset.id]
                      )
                    }
                    className={`group relative overflow-hidden rounded-lg border p-2 text-left ${
                      selected
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-slate-200 dark:border-[#1E2634]"
                    }`}
                  >
                    {asset.mediaType === "IMAGE" ? (
                      <img
                        src={`/api/media/${asset.id}/file`}
                        alt={asset.originalFileName}
                        className="h-24 w-full rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-24 w-full items-center justify-center rounded bg-slate-900 text-xs font-mono text-emerald-400">
                        VIDEO ({asset.durationSeconds ?? 0}s)
                      </div>
                    )}
                    <p className="mt-1.5 truncate text-[11px] font-medium">
                      {asset.originalFileName}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      {asset.aspectRatio || asset.mediaType}
                    </p>
                    {selected && (
                      <CheckCircle2 className="absolute right-2 top-2 h-4 w-4 text-emerald-500 bg-slate-950 rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-7 space-y-4">
          <h2 className="text-sm font-semibold">
            2. Enter Your Existing Copy & Destination Accounts
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium">
                Internal Post Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekend Flash Promo Creative"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Existing Headline (Optional)
              </label>
              <input
                type="text"
                value={originalHeadline}
                onChange={(e) => setOriginalHeadline(e.target.value)}
                placeholder="Shop the New Collection"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium">
              Your Existing Ad Copy / Caption *
            </label>
            <textarea
              rows={4}
              required
              value={originalCaption}
              onChange={(e) => setOriginalCaption(e.target.value)}
              placeholder="Paste your finished ad caption here. AdPilot keeps your copy unchanged unless you explicitly enable optional AI polish."
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs leading-relaxed"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">
                Destination URL (Optional)
              </label>
              <input
                type="url"
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                placeholder="https://yourstore.com/offer"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                CTA Label (Optional)
              </label>
              <input
                type="text"
                value={originalCta}
                onChange={(e) => setOriginalCta(e.target.value)}
                placeholder="Learn More"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Hashtags (Optional)
              </label>
              <input
                type="text"
                value={hashtagsText}
                onChange={(e) => setHashtagsText(e.target.value)}
                placeholder="#skincare #lagos #newarrival"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold">
                  Optional AI Enhancement (Non-Destructive)
                </p>
                <p className="text-[11px] text-slate-500">
                  Keep the original copy, or request an optional
                  channel-tuned variation.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOptionalAiEnhancement}
                disabled={polishing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/10"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {polishing ? "Polishing..." : "Suggest Optional Polish"}
              </button>
            </div>

            {polishedCaption && (
              <div className="mt-3 border-t border-slate-200 dark:border-[#1E2634] pt-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={useAiPolish}
                    onChange={(e) => setUseAiPolish(e.target.checked)}
                    className="rounded border-slate-400 text-emerald-500"
                  />
                  Use AI-enhanced caption on target platforms (original still
                  preserved in version history)
                </label>
                <textarea
                  rows={2}
                  value={polishedCaption}
                  onChange={(e) => setPolishedCaption(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] p-2 text-xs"
                />
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold mb-2">
              3. Select Destination Accounts
            </p>
            <p className="mb-2 text-[11px] text-slate-500">
              Sandbox destinations simulate results locally and never send posts to social networks.
            </p>
            <div className="flex flex-wrap gap-2">
              {accounts.map((acc) => {
                const active = selectedAccountIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() =>
                      setSelectedAccountIds((prev) =>
                        prev.includes(acc.id)
                          ? prev.filter((x) => x !== acc.id)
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
                    {acc.socialConnection?.isSandbox ? " · Sandbox test" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-[#1E2634] pt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={submitting || !canRunSandboxSimulation}
                onClick={() => handlePublishOrSchedule("PUBLISH_NOW")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {canRunSandboxSimulation
                  ? "Run Sandbox Simulation (No Delivery)"
                  : sandboxEnabled
                    ? "Live Publishing Unavailable"
                    : "Sandbox Simulation Unavailable"}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePublishOrSchedule("DRAFT")}
                className="rounded-lg border border-slate-300 dark:border-[#242E3E] px-4 py-2.5 text-xs font-semibold hover:border-emerald-500"
              >
                Save as Draft
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={submitting || !canRunSandboxSimulation}
                onClick={() => handlePublishOrSchedule("SCHEDULE")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {canRunSandboxSimulation
                  ? "Schedule One-Time Sandbox Test"
                  : sandboxEnabled
                    ? "Live Scheduling Unavailable"
                    : "Sandbox Simulation Unavailable"}
              </button>
            </div>
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
