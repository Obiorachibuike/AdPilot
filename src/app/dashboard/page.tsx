"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  UploadCloud,
  CalendarClock,
  Megaphone,
  ArrowRight,
  CheckSquare,
  PlugZap,
  Send
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface OverviewData {
  organization: { name: string; timezone: string; currency: string };
  role: string;
  counts: {
    connectedSocialAccounts: number;
    connectedAdAccounts: number;
    scheduledPosts: number;
    publishedPosts: number;
    failedAttempts: number;
    pendingApprovals: number;
    activeCampaigns: number;
    totalAdSpendUsd: number;
  };
  subscription: {
    aiCreditsUsed: number;
    aiCreditsBonus: number;
    plan: { name: string; aiCreditsMonthly: number };
  } | null;
  recentPosts: Array<{
    id: string;
    title: string;
    status: string;
    aiUsed: boolean;
    createdAt: string;
  }>;
  campaigns: Array<{
    id: string;
    name: string;
    objective: string;
    status: string;
    currency: string;
    budgets: Array<{ amount: number }>;
  }>;
}

const BEGINNER_ACTIONS = [
  {
    href: "/dashboard/create-ad",
    title: "Create Ad with AI",
    description:
      "Turn supplied product facts into grounded ad copy, banner assets, and video scripts for review.",
    icon: Sparkles,
    primary: true
  },
  {
    href: "/dashboard/existing-ads",
    title: "Upload Existing Ad",
    description:
      "Upload your finished image or video and prepare a draft without mandatory AI changes. Live publishing is unavailable until verified platform connections are implemented.",
    icon: UploadCloud,
    primary: false
  },
  {
    href: "/dashboard/calendar",
    title: "Schedule Sandbox Test",
    description:
      "Queue a one-time local simulation for enabled sandbox destinations. Live scheduling and recurring schedules are unavailable.",
    icon: CalendarClock,
    primary: false
  },
  {
    href: "/dashboard/campaigns",
    title: "Plan Paid Campaign",
    description:
      "Prepare a paid campaign draft with budget guardrails and two-step approval. Live activation is blocked; sandbox tests do not create campaigns or spend.",
    icon: Megaphone,
    primary: false
  }
];

export default function DashboardOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<OverviewData>("/api/overview")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-16 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonBlock className="h-36" />
          <SkeletonBlock className="h-36" />
          <SkeletonBlock className="h-36" />
          <SkeletonBlock className="h-36" />
        </div>
        <SkeletonBlock className="h-64 w-full" />
      </div>
    );
  }

  const totalCredits =
    (data?.subscription?.plan.aiCreditsMonthly ?? 25) +
    (data?.subscription?.aiCreditsBonus ?? 0);
  const usedCredits = data?.subscription?.aiCreditsUsed ?? 0;

  return (
    <div>
      <PageHeader
        title={data?.organization.name || "Workspace Overview"}
        subtitle={`Timezone: ${data?.organization.timezone || "UTC"} · Role: ${
          data?.role || "OWNER"
        }`}
        actions={
          <Link
            href="/dashboard/platforms"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-3.5 py-2 text-xs font-semibold hover:border-emerald-500/50"
          >
            <PlugZap className="h-3.5 w-3.5 text-emerald-500" />
            {(data?.counts.connectedSocialAccounts ?? 0) +
              (data?.counts.connectedAdAccounts ?? 0)}{" "}
            Connected Accounts
          </Link>
        }
      />

      {/* Four Primary Beginner Actions */}
      <section aria-label="Quick start actions" className="mb-7">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {BEGINNER_ACTIONS.map((act) => {
            const Icon = act.icon;
            return (
              <Link
                key={act.href}
                href={act.href}
                className={`group flex flex-col justify-between rounded-xl border p-5 transition-all ${
                  act.primary
                    ? "border-emerald-500/60 bg-emerald-500/[0.08] hover:bg-emerald-500/[0.14]"
                    : "border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] hover:border-emerald-500/40"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                      <Icon className="h-5 w-5" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 group-hover:text-emerald-500 transition-transform" />
                  </div>
                  <h2 className="mt-4 text-sm font-semibold">{act.title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {act.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Metrics Strip */}
      <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SurfaceCard>
          <p className="text-xs text-slate-500">Published Organic Posts</p>
          <p className="mt-2 text-2xl font-bold font-mono">
            {data?.counts.publishedPosts ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {data?.counts.connectedSocialAccounts ?? 0} organic channels active
          </p>
        </SurfaceCard>
        <SurfaceCard>
          <p className="text-xs text-slate-500">Scheduled Queue</p>
          <p className="mt-2 text-2xl font-bold font-mono">
            {data?.counts.scheduledPosts ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Persistent UTC worker jobs
          </p>
        </SurfaceCard>
        <SurfaceCard>
          <p className="text-xs text-slate-500">Pending Approvals</p>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-2xl font-bold font-mono">
              {data?.counts.pendingApprovals ?? 0}
            </span>
            {(data?.counts.pendingApprovals ?? 0) > 0 && (
              <Link
                href="/dashboard/approvals"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500 hover:underline"
              >
                Review <CheckSquare className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Immutable SHA-256 snapshot gated
          </p>
        </SurfaceCard>
        <SurfaceCard>
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">AI Credits</p>
            <span className="text-[11px] font-medium text-emerald-500">
              {data?.subscription?.plan.name || "Free"}
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold font-mono">
            {usedCredits} / {totalCredits}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full bg-emerald-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.round((usedCredits / Math.max(1, totalCredits)) * 100)
                )}%`
              }}
            />
          </div>
        </SurfaceCard>
      </div>

      {/* Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SurfaceCard>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Send className="h-4 w-4 text-emerald-500" />
              Recent Organic & Ad Posts
            </h3>
            <Link
              href="/dashboard/published"
              className="text-xs font-medium text-emerald-500 hover:underline"
            >
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {!data?.recentPosts || data.recentPosts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No posts yet. Click &ldquo;Create Ad with AI&rdquo; or
                &ldquo;Upload Existing Ad&rdquo; above.
              </p>
            ) : (
              data.recentPosts.map((post) => (
                <div
                  key={post.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50/70 dark:bg-[#0C1017] p-3"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-xs font-semibold">
                      {post.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {post.aiUsed ? "AI Assisted" : "Uploaded Existing Ad"}
                    </p>
                  </div>
                  <StatusBadge status={post.status} />
                </div>
              ))
            )}
          </div>
        </SurfaceCard>

        <SurfaceCard>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-emerald-500" />
              Paid Advertising Campaigns
            </h3>
            <Link
              href="/dashboard/campaigns"
              className="text-xs font-medium text-emerald-500 hover:underline"
            >
              Manage campaigns
            </Link>
          </div>
          <div className="space-y-3">
            {!data?.campaigns || data.campaigns.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No paid campaigns created yet.
              </p>
            ) : (
              data.campaigns.map((c) => {
                const b = c.budgets?.[0]?.amount ?? 0;
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50/70 dark:bg-[#0C1017] p-3"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="truncate text-xs font-semibold">{c.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 font-mono">
                        {c.objective} · {c.currency} {Number(b).toLocaleString()}
                      </p>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                );
              })
            )}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
