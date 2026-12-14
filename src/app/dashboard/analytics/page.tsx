"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from "recharts";
import { Download, Sparkles, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface AnalyticsReport {
  windowDays: number;
  organicSummary: {
    publishedPosts: number;
    reach: number;
    impressions: number;
    engagements: number;
    likes: number;
    comments: number;
    shares: number;
    videoViews: number;
    linkClicks: number | null;
  };
  paidSummary: {
    spend: number;
    impressions: number;
    reach: number;
    clicks: number;
    ctr: number;
    cpc: number;
    cpm: number;
    platformReported: {
      conversions: number;
      revenue: number;
      cpa: number;
      roas: number;
    };
    verifiedAttribution: {
      conversions: number;
      revenue: number;
      cpa: number;
      roas: number;
    };
  };
  timeline: Array<{
    date: string;
    organicReach: number;
    organicEngagements: number;
    paidSpend: number;
    paidClicks: number;
    paidRevenue: number;
  }>;
}

interface OptimizationRec {
  id: string;
  category?: string;
  recommendationType?: string;
  title: string;
  rationale?: string;
  explanation?: string;
  status: string;
}

export default function AnalyticsPage() {
  const { toast } = useAppUi();
  const [tab, setTab] = useState<"ORGANIC" | "PAID">("ORGANIC");
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [recs, setRecs] = useState<OptimizationRec[]>([]);
  const [generatingRecs, setGeneratingRecs] = useState(false);

  const loadAnalytics = useCallback(async () => {
    const [r, o] = await Promise.all([
      apiFetch<AnalyticsReport>(`/api/analytics?days=${days}`).catch(
        () => null
      ),
      apiFetch<{ recommendations: OptimizationRec[] }>("/api/ai/optimize").catch(
        () => ({ recommendations: [] })
      )
    ]);
    if (r) setReport(r);
    setRecs(o.recommendations || []);
  }, [days]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function runAiOptimization() {
    setGeneratingRecs(true);
    try {
      const res = await apiFetch<{ recommendations: OptimizationRec[] }>(
        "/api/ai/optimize",
        {
          method: "POST",
          body: JSON.stringify({})
        }
      );
      setRecs(res.recommendations || []);
      toast({
        title: "AI Optimization Diagnostics Complete",
        description:
          "Data-backed recommendations generated; paid budget increases are never auto-applied."
      });
    } catch (err) {
      toast({
        title: "Optimization failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setGeneratingRecs(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Performance Analytics & AI Optimization"
        subtitle="Separate organic and paid reporting views for recorded metrics. Source labels distinguish imported platform data from first-party attribution events; live provider feeds are not verified here."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-3 py-1.5 text-xs"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <a
              href={`/api/analytics?format=csv&days=${days}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-3 py-1.5 text-xs font-semibold hover:border-emerald-500"
            >
              <Download className="h-3.5 w-3.5 text-emerald-500" />
              Export CSV
            </a>
            <a
              href={`/api/analytics?format=pdf&days=${days}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-3 py-1.5 text-xs font-semibold hover:border-emerald-500"
            >
              <Download className="h-3.5 w-3.5 text-emerald-500" />
              Export PDF
            </a>
          </div>
        }
      />

      <div className="mb-6 inline-flex rounded-xl border border-slate-300 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-1">
        <button
          type="button"
          onClick={() => setTab("ORGANIC")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === "ORGANIC"
              ? "bg-emerald-500 text-slate-950"
              : "text-slate-500"
          }`}
        >
          Organic Content Analytics
        </button>
        <button
          type="button"
          onClick={() => setTab("PAID")}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === "PAID" ? "bg-emerald-500 text-slate-950" : "text-slate-500"
          }`}
        >
          Paid Advertising & Attribution
        </button>
      </div>

      {tab === "ORGANIC" && report && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SurfaceCard>
              <p className="text-xs text-slate-500">Organic Impressions</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.organicSummary.impressions.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Reach: {report.organicSummary.reach.toLocaleString()}
              </p>
            </SurfaceCard>
            <SurfaceCard>
              <p className="text-xs text-slate-500">Total Engagements</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.organicSummary.engagements.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-emerald-500 font-mono">
                Likes: {report.organicSummary.likes.toLocaleString()} ·
                Comments: {report.organicSummary.comments.toLocaleString()}
              </p>
            </SurfaceCard>
            <SurfaceCard>
              <p className="text-xs text-slate-500">Video Views</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.organicSummary.videoViews.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Shares: {report.organicSummary.shares.toLocaleString()}
              </p>
            </SurfaceCard>
            <SurfaceCard>
              <p className="text-xs text-slate-500">Organic Link Clicks</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.organicSummary.linkClicks !== null
                  ? report.organicSummary.linkClicks.toLocaleString()
                  : "Not Reported"}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Never fabricated when API omits metric
              </p>
            </SurfaceCard>
          </div>

          <SurfaceCard>
            <h3 className="text-sm font-semibold mb-4">
              Organic Reach & Engagement Timeline
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2634" />
                  <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#10141B",
                      borderColor: "#1E2634",
                      fontSize: 12
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="organicReach"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.18}
                  />
                  <Area
                    type="monotone"
                    dataKey="organicEngagements"
                    stroke="#38BDF8"
                    fill="#38BDF8"
                    fillOpacity={0.12}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SurfaceCard>
        </div>
      )}

      {tab === "PAID" && report && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SurfaceCard>
              <p className="text-xs text-slate-500">Total Paid Spend</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                ${report.paidSummary.spend.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                CPM: ${report.paidSummary.cpm} · CPC: ${report.paidSummary.cpc}
              </p>
            </SurfaceCard>
            <SurfaceCard>
              <p className="text-xs text-slate-500">Clicks & CTR</p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.paidSummary.clicks.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-emerald-500 font-mono">
                CTR: {report.paidSummary.ctr}%
              </p>
            </SurfaceCard>
            <SurfaceCard>
              <p className="text-xs text-slate-500">
                Platform-Reported Conversions
              </p>
              <p className="mt-1 text-2xl font-bold font-mono">
                {report.paidSummary.platformReported.conversions}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                Platform ROAS: {report.paidSummary.platformReported.roas}x
              </p>
            </SurfaceCard>
            <SurfaceCard className="border-emerald-500/40">
              <p className="text-xs font-semibold text-emerald-500 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                Recorded First-Party Attribution
              </p>
              <p className="mt-1 text-2xl font-bold font-mono">
                $
                {report.paidSummary.verifiedAttribution.revenue.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                Verified ROAS: {report.paidSummary.verifiedAttribution.roas}x (
                {report.paidSummary.verifiedAttribution.conversions} verified)
              </p>
            </SurfaceCard>
          </div>

          <SurfaceCard>
            <h3 className="text-sm font-semibold mb-4">
              Paid Media Spend vs Revenue Timeline
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report.timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E2634" />
                  <XAxis dataKey="date" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#10141B",
                      borderColor: "#1E2634",
                      fontSize: 12
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="paidRevenue"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.2}
                  />
                  <Area
                    type="monotone"
                    dataKey="paidSpend"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.14}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SurfaceCard>
        </div>
      )}

      <SurfaceCard className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-500" />
              AI Optimization Engine
            </h3>
            <p className="text-xs text-slate-500">
              Evidence-backed recommendations. Paid campaign changes require
              approval and never auto-increase budgets.
            </p>
          </div>
          <button
            type="button"
            disabled={generatingRecs}
            onClick={runAiOptimization}
            className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            {generatingRecs ? "Analyzing Metrics..." : "Generate Recommendations"}
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {recs.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-emerald-500">
                  {rec.category || rec.recommendationType || "OPTIMIZATION"}
                </span>
                <StatusBadge status={rec.status} />
              </div>
              <h4 className="mt-1.5 text-xs font-semibold">{rec.title}</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {rec.rationale || rec.explanation}
              </p>
            </div>
          ))}
        </div>
      </SurfaceCard>
    </div>
  );
}
