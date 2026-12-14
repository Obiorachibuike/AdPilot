"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Megaphone,
  ShieldAlert,
  CheckSquare,
  Play
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface AdAccountItem {
  id: string;
  provider: string;
  accountName: string;
  currency: string;
  isSandbox: boolean;
}

interface CampaignRecord {
  id: string;
  name: string;
  objective: string;
  status: string;
  finalConfirmedAt?: string | null;
  currency: string;
  budgets: Array<{
    budgetType: string;
    amount: number;
    spentAmount: number;
  }>;
  platforms: Array<{
    id: string;
    provider: string;
    status: string;
    advertisingAccount: { accountName: string; isSandbox: boolean };
  }>;
}

export default function CampaignsPage() {
  const { toast } = useAppUi();
  const [adAccounts, setAdAccounts] = useState<AdAccountItem[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);

  const [name, setName] = useState("");
  const [objective, setObjective] = useState("SALES");
  const [budgetAmount, setBudgetAmount] = useState(50);
  const [locations, setLocations] = useState("NG, GH, GB");
  const [interests, setInterests] = useState(
    "Skincare, E-commerce, Beauty & Wellness"
  );
  const [adHeadline, setAdHeadline] = useState("");
  const [adPrimaryText, setAdPrimaryText] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [selectedAdAccountIds, setSelectedAdAccountIds] = useState<string[]>(
    []
  );
  const [creating, setCreating] = useState(false);

  const loadAll = useCallback(async () => {
    const [pRes, cRes] = await Promise.all([
      apiFetch<{
        advertisingAccounts: AdAccountItem[];
        sandboxEnabled: boolean;
      }>("/api/platforms").catch(() => ({
        advertisingAccounts: [],
        sandboxEnabled: false
      })),
      apiFetch<{ campaigns: CampaignRecord[] }>("/api/campaigns").catch(() => ({
        campaigns: []
      }))
    ]);
    setAdAccounts(pRes.advertisingAccounts);
    setSandboxEnabled(pRes.sandboxEnabled);
    if (pRes.advertisingAccounts[0] && selectedAdAccountIds.length === 0) {
      setSelectedAdAccountIds([pRes.advertisingAccounts[0].id]);
    }
    setCampaigns(cRes.campaigns);
  }, [selectedAdAccountIds.length]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (selectedAdAccountIds.length === 0) {
      toast({
        title: "Connect or select an Advertising Account first",
        variant: "error"
      });
      return;
    }
    setCreating(true);
    try {
      await apiFetch("/api/campaigns", {
        method: "POST",
        body: JSON.stringify({
          name,
          objective,
          budgetType: "DAILY",
          budgetAmount: Number(budgetAmount),
          currency: "USD",
          biddingStrategy: "LOWEST_COST",
          advertisingAccountIds: selectedAdAccountIds,
          audience: {
            name: `${name} Core Audience`,
            locations: locations
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            ageMin: 21,
            ageMax: 55,
            interests: interests
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          },
          creativeHeadline: adHeadline,
          creativeBody: adPrimaryText,
          creativeCta: "SHOP_NOW",
          landingUrl: destinationUrl
        })
      });
      setName("");
      toast({
        title: "Campaign plan saved as a draft",
        description:
          "Request approval before any activation. Sandbox accounts only simulate outcomes and do not create campaigns or spend."
      });
      await loadAll();
    } catch (err) {
      toast({
        title: "Campaign validation failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setCreating(false);
    }
  }

  async function requestCampaignApproval(campaignId: string) {
    try {
      await apiFetch("/api/approvals", {
        method: "POST",
        body: JSON.stringify({
          targetType: "CAMPAIGN",
          targetId: campaignId,
          notes: "Paid media spend approval request"
        })
      });
      toast({
        title: "Step 1 submitted: Campaign Approval pending",
        description: "Review and approve in the Approvals tab."
      });
      await loadAll();
    } catch (err) {
      toast({
        title: "Approval request failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function confirmAndLaunch(campaignId: string) {
    try {
      await apiFetch("/api/campaigns", {
        method: "PATCH",
        body: JSON.stringify({
          action: "FINAL_CONFIRM",
          campaignId
        })
      });
      const activation = await apiFetch<{
        campaign: { status: string };
      }>("/api/campaigns", {
        method: "PATCH",
        body: JSON.stringify({
          action: "ACTIVATE",
          campaignId
        })
      });
      const sandboxSimulation = activation.campaign.status.startsWith("SANDBOX_");
      toast({
        title: sandboxSimulation
          ? "Sandbox campaign simulation complete"
          : `Campaign activation result: ${activation.campaign.status}`,
        description: sandboxSimulation
          ? "No live campaign was created and no advertising spend occurred."
          : "The status reflects the result returned by the configured advertising integration."
      });
      await loadAll();
    } catch (err) {
      toast({
        title: "Activation blocked by safety gate",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="Paid Campaign Planning"
        subtitle="Review campaign plans with approval controls and budget guardrails. Live ad-account activation is unavailable; sandbox runs are simulations with no external campaign or spend."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-5">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-emerald-500" />
            Build Paid Campaign
          </h2>
          <form onSubmit={handleCreateCampaign} className="space-y-3">
            <div>
              <label className="block text-xs font-medium">Campaign Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Q4 Acquisition — Meta & TikTok"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium">Objective</label>
                <select
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2 py-2 text-xs"
                >
                  {[
                    "SALES",
                    "LEADS",
                    "TRAFFIC",
                    "AWARENESS",
                    "ENGAGEMENT",
                    "VIDEO_VIEWS"
                  ].map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">
                  Planned Daily Budget ($)
                </label>
                <input
                  type="number"
                  min={5}
                  value={budgetAmount}
                  onChange={(e) => setBudgetAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium">Geo Targets</label>
                <input
                  type="text"
                  value={locations}
                  onChange={(e) => setLocations(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Interests</label>
                <input
                  type="text"
                  value={interests}
                  onChange={(e) => setInterests(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium">Ad Headline *</label>
              <input
                type="text"
                required
                value={adHeadline}
                onChange={(e) => setAdHeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Primary Copy *</label>
              <textarea
                rows={2}
                required
                value={adPrimaryText}
                onChange={(e) => setAdPrimaryText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Destination Landing URL *
              </label>
              <input
                type="url"
                required
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <span className="block text-xs font-medium mb-1">
                Advertising Accounts
              </span>
              <div className="flex flex-wrap gap-1.5">
                {adAccounts.map((acc) => {
                  const active = selectedAdAccountIds.includes(acc.id);
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() =>
                        setSelectedAdAccountIds((prev) =>
                          prev.includes(acc.id)
                            ? prev.filter((x) => x !== acc.id)
                            : [...prev, acc.id]
                        )
                      }
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                          : "border-slate-300 dark:border-[#242E3E] text-slate-500"
                      }`}
                    >
                      {acc.provider}: {acc.accountName}
                      {acc.isSandbox ? " · Sandbox (no spend)" : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {creating ? "Validating..." : "Create Campaign Draft"}
            </button>
          </form>
        </SurfaceCard>

        <div className="lg:col-span-7 space-y-4">
          {campaigns.map((c) => {
            const budget = c.budgets?.[0]?.amount ?? 0;
            const sandboxAccountOnly =
              c.platforms.length > 0 &&
              c.platforms.every(
                (platform) => platform.advertisingAccount.isSandbox
              );
            const sandboxOnlyCampaign =
              sandboxEnabled && sandboxAccountOnly;
            const isLive = [
              "PUBLISHED",
              "ACTIVE",
              "PARTIALLY_PUBLISHED",
              "PARTIALLY_ACTIVE"
            ].includes(c.status);
            return (
              <SurfaceCard key={c.id}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{c.name}</h3>
                      <StatusBadge status={c.status} />
                    </div>
                    <p className="mt-1 text-xs font-mono text-slate-500">
                      {c.objective} · Budget: {c.currency}{" "}
                      {Number(budget).toLocaleString()}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Channels:{" "}
                      {c.platforms
                        .map(
                          (p) =>
                            `${p.provider} (${p.advertisingAccount.accountName}${p.advertisingAccount.isSandbox ? ", sandbox test · no spend" : ""})`
                        )
                        .join(", ")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {c.status !== "APPROVED" && !isLive && (
                      <button
                        type="button"
                        onClick={() => requestCampaignApproval(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-500"
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        1. Request Approval
                      </button>
                    )}

                    {c.status === "APPROVED" && (
                      <button
                        type="button"
                        disabled={!sandboxOnlyCampaign}
                        onClick={() => confirmAndLaunch(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {sandboxOnlyCampaign
                          ? "2. Confirm Sandbox Test (No Spend)"
                          : sandboxAccountOnly
                            ? "Sandbox Simulation Unavailable"
                            : "Live Activation Unavailable"}
                      </button>
                    )}

                    {isLive && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-1.5 text-[11px] text-rose-600 dark:text-rose-300">
                        Live pause unavailable. Verify or pause this campaign in the advertising platform directly.
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-2.5 flex items-center gap-2 text-[11px] text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span>
                    Campaign Approval & Spend Safety:{" "}
                    {c.status === "APPROVED" || isLive
                      ? "Step 1 Approved"
                      : "Awaiting Step 1 Approval"}{" "}
                    ·{" "}
                    {c.finalConfirmedAt
                      ? `Step 2 Confirmed (${new Date(
                          c.finalConfirmedAt
                        ).toLocaleDateString()})`
                      : "Step 2 Unconfirmed"}
                  </span>
                </div>
                {c.status.startsWith("SANDBOX_") && (
                  <p className="mt-2 text-[11px] text-sky-600 dark:text-sky-300">
                    Sandbox outcome only. No external campaign was created and no spend occurred.
                  </p>
                )}
              </SurfaceCard>
            );
          })}
        </div>
      </div>
    </div>
  );
}
