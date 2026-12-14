"use client";

import React from "react";
import Link from "next/link";
import {
  Sparkles,
  UploadCloud,
  CalendarClock,
  Megaphone,
  ShieldCheck,
  Layers,
  CheckCircle2,
  ArrowRight,
  Sun,
  Moon,
  BarChart3
} from "lucide-react";
import { useAppUi } from "@/components/providers/app-providers";

const CORE_WORKFLOWS = [
  {
    icon: Sparkles,
    badge: "Priority 1",
      title: "Create Ads with AI",
    description:
      "Start with a product name, description, optional website URL, user-supplied offer, or instruction. AdPilot queues grounded ad packages and renders optional Sharp-based banners; configured remote providers are attributed only when their output passes validation, otherwise a deterministic template fallback is clearly labeled."
  },
  {
    icon: UploadCloud,
    badge: "Priority 2",
    title: "Prepare Existing Ads",
    description:
      "Already designed your image or video? Upload JPG, PNG, WebP, MP4, or MOV and prepare a draft without mandatory AI generation; original assets stay preserved. Live platform publishing is unavailable until verified account linking is implemented."
  },
  {
    icon: Layers,
    badge: "Priority 3 & 4",
    title: "Channel Adaptation & Calendar",
    description:
      "Prepare channel-specific captions and aspect ratios, review capability notes, and run one-time UTC sandbox schedules. Live social delivery and scheduling remain blocked until integrations are implemented and verified."
  },
  {
    icon: Megaphone,
    badge: "Priority 7 & 8",
    title: "Campaign Planning & Recorded Analytics",
    description:
      "Prepare paid campaign plans with approval controls and separate organic/paid reporting views. Sandbox outcomes are local simulations; live activation, pause, and provider-reported analytics are unavailable until verified integrations are implemented."
  }
];

const PLANS = [
  {
    name: "Free",
    price: "$0",
    period: "/mo",
    desc: "Individuals exploring ad creation and content preparation.",
    features: [
      "Upload existing ads without mandatory AI generation",
      "Manage up to 3 social account records",
      "25 monthly AI credits",
      "Visual scheduling calendar"
    ]
  },
  {
    name: "Starter",
    price: "$29",
    period: "/mo",
    desc: "Small businesses preparing content for multiple channels.",
    features: [
      "Manage up to 8 social and 3 ad account records",
      "250 monthly AI credits",
      "Sharp & FFmpeg Creative Studio tools",
      "Channel-specific creative adaptation and scheduling"
    ]
  },
  {
    name: "Professional",
    price: "$79",
    period: "/mo",
    highlight: true,
    desc: "Growing e-commerce & marketing teams.",
    features: [
      "Manage up to 25 social and 10 ad account records",
      "1,000 monthly AI credits",
      "Immutable approval snapshots",
      "CSV & PDF analytics exports"
    ]
  },
  {
    name: "Agency",
    price: "$199",
    period: "/mo",
    desc: "Multi-client workspaces, isolated brands & client approvals.",
    features: [
      "Manage up to 100 social and 40 ad account records",
      "4,000 monthly AI credits",
      "Dedicated client workspaces",
      "Multi-client workspaces and approval controls"
    ]
  }
];

export default function LandingPage() {
  const { theme, toggleTheme } = useAppUi();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090B0E] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-[#1E2634] bg-white/90 dark:bg-[#090B0E]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 font-bold text-sm">
              AP
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">AdPilot</span>
              <span className="ml-2 hidden rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 sm:inline">
                AI Ad Creation & Content Prep
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-[#1E2634] p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B24]"
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B24]"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
            >
              Start Free <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-4 pt-16 pb-14 sm:px-6 lg:px-8 lg:pt-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Approval-Gated Ad Creation, Content Preparation & Campaign Workflows
            </div>
            <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Create ads. Prepare every channel.{" "}
              <span className="text-emerald-500">Review with confidence.</span>
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-600 dark:text-slate-400 sm:text-lg">
              Create grounded ad packages with AdPilot&apos;s asynchronous workflow,
              or prepare your own finished creatives. Remote generation requires an
              explicitly tested provider. Live social publishing and paid-platform
              connections are unavailable until platform access is implemented and verified.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
              >
                Create Free Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-[#1E2634] bg-white dark:bg-[#10141B] px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#161C26] transition-colors"
              >
                  Sign In to Your Workspace
              </Link>
            </div>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CORE_WORKFLOWS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-500">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {item.badge}
                    </span>
                  </div>
                  <h2 className="mt-4 text-base font-semibold">{item.title}</h2>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="border-y border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#0D1117] py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-8 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#10141B] p-6">
                <CalendarClock className="h-6 w-6 text-emerald-500" />
                <h3 className="mt-3 text-base font-semibold">
                  Persistent pg-boss Scheduling
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Schedules are stored in UTC, rendered in your configured time
                  zone, and processed by a dedicated background worker even
                  when your browser is closed. Live delivery requires a verified
                  platform connection and is currently unavailable.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#10141B] p-6">
                <ShieldCheck className="h-6 w-6 text-emerald-500" />
                <h3 className="mt-3 text-base font-semibold">
                  Immutable Approval & Two-Step Paid Safety
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Every post and campaign stores a SHA-256 approval snapshot.
                  Any edit after approval automatically requires reapproval, and
                  paid campaigns require final activation confirmation.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#10141B] p-6">
                <BarChart3 className="h-6 w-6 text-emerald-500" />
                <h3 className="mt-3 text-base font-semibold">
                  Honest Capabilities & Attribution
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                  Organic post preparation and paid campaign workflows remain
                  separate. Reporting views distinguish recorded organic and paid
                  data; provider-reported results depend on verified integrations.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
          <div className="mb-10">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Transparent Subscription Plans
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Subscription availability depends on configured payment credentials.
              Subscription billing is separate from your advertising media spend.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-xl border p-6 ${
                  plan.highlight
                    ? "border-emerald-500 bg-white dark:bg-[#10161F]"
                    : "border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    {plan.highlight && (
                      <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-bold font-mono">
                      {plan.price}
                    </span>
                    <span className="text-xs text-slate-500">{plan.period}</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                    {plan.desc}
                  </p>
                  <ul className="mt-5 space-y-2.5">
                    {plan.features.map((f) => (
                      <li
                        key={f}
                        className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className={`mt-6 inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors ${
                    plan.highlight
                      ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                      : "border border-slate-300 dark:border-[#1E2634] hover:bg-slate-100 dark:hover:bg-[#161C26]"
                  }`}
                >
                  Choose {plan.name}
                </Link>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-[#1E2634] py-8 text-center text-xs text-slate-500">
        AdPilot — AI-assisted ad creation and campaign planning workspace.
      </footer>
    </div>
  );
}
