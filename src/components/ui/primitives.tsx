import React from "react";
import clsx from "clsx";

export function StatusBadge({ status }: { status: string }) {
  const s = (status || "DRAFT").toUpperCase();
  const styles: Record<string, string> = {
    PUBLISHED:
      "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    ACTIVE:
      "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    CONNECTED:
      "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    HEALTHY:
      "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    PAID: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    SUCCEEDED:
      "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    APPROVED:
      "bg-teal-500/12 text-teal-600 dark:text-teal-300 border-teal-500/25",
    SCHEDULED:
      "bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25",
    PENDING:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    PENDING_APPROVAL:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    PARTIALLY_PUBLISHED:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    SANDBOX_SIMULATED:
      "bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/25",
    SANDBOX_PARTIAL:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    SANDBOX_FAILED:
      "bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25",
    PARTIALLY_ACTIVE:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    FAILED:
      "bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25",
    REJECTED:
      "bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25",
    EMERGENCY_PAUSED:
      "bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/35",
    REVOKED:
      "bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25"
  };

  const cls =
    styles[s] ||
    "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20";

  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide",
        cls
      )}
    >
      {s.replace(/_/g, " ")}
    </span>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={clsx(
        "animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800/70",
        className
      )}
    />
  );
}

export function SurfaceCard({
  children,
  className
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-5 shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {subtitle}
        </p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}
