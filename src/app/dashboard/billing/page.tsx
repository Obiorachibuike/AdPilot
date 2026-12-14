"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CreditCard, Sparkles, CheckCircle2, Receipt } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface PlanItem {
  id: string;
  code: "FREE" | "STARTER" | "PROFESSIONAL" | "AGENCY" | "ENTERPRISE";
  name: string;
  description: string;
  monthlyPriceUsd: number;
  monthlyPriceNgn: number;
  aiCreditsMonthly: number;
  maxSocialAccounts: number;
  maxAdAccounts: number;
}

interface BillingData {
  plans: PlanItem[];
  subscription: {
    status: string;
    aiCreditsUsed: number;
    aiCreditsBonus: number;
    postsPublishedCount: number;
    plan: PlanItem;
  } | null;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    amount: number;
    currency: string;
    status: string;
    createdAt: string;
  }>;
}

export default function BillingPage() {
  const { toast } = useAppUi();
  const [data, setData] = useState<BillingData | null>(null);
  const [gateway, setGateway] = useState<"PAYSTACK" | "FLUTTERWAVE" | "STRIPE">(
    "PAYSTACK"
  );
  const [working, setWorking] = useState(false);

  const loadBilling = useCallback(async () => {
    const res = await apiFetch<BillingData>("/api/billing").catch(() => null);
    if (res) setData(res);
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  async function handleSubscribe(planCode: PlanItem["code"]) {
    setWorking(true);
    try {
      const res = await apiFetch<{
        status: string;
        reference: string;
      }>("/api/billing", {
        method: "POST",
        body: JSON.stringify({
          action: "SUBSCRIBE",
          planCode,
          billingInterval: "MONTHLY",
          provider: gateway
        })
      });
      toast({
        title: `Plan updated via ${gateway}`,
        description: `Reference: ${res.reference} (${res.status})`
      });
      await loadBilling();
    } catch (err) {
      toast({
        title: "Subscription checkout failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  async function handleTopUp(pack: 100 | 500 | 2000) {
    setWorking(true);
    try {
      await apiFetch("/api/billing", {
        method: "POST",
        body: JSON.stringify({
          action: "TOPUP_CREDITS",
          creditsPack: pack,
          provider: gateway
        })
      });
      toast({
        title: `Added +${pack} bonus AI credits`,
        description: `Settled via ${gateway}.`
      });
      await loadBilling();
    } catch (err) {
      toast({
        title: "Top-up failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  const currentCode = data?.subscription?.plan.code || "FREE";

  return (
    <div>
      <PageHeader
        title="Subscriptions, AI Credits & Payments"
        subtitle="Live payment availability depends on configured provider credentials. Subscription billing is separate from advertising platform spend."
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Payment Gateway:</span>
            <select
              value={gateway}
              onChange={(e) =>
                setGateway(
                  e.target.value as "PAYSTACK" | "FLUTTERWAVE" | "STRIPE"
                )
              }
              className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-white dark:bg-[#10141B] px-3 py-1.5 text-xs font-semibold"
            >
              <option value="PAYSTACK">Paystack (NGN / Card / Bank)</option>
              <option value="FLUTTERWAVE">Flutterwave (Africa & Global)</option>
              <option value="STRIPE">Stripe (USD Global)</option>
            </select>
          </div>
        }
      />

      {/* Current Usage Summary */}
      {data?.subscription && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <SurfaceCard>
            <p className="text-xs text-slate-500">Current Plan</p>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-xl font-bold">
                {data.subscription.plan.name}
              </span>
              <StatusBadge status={data.subscription.status} />
            </div>
          </SurfaceCard>
          <SurfaceCard>
            <p className="text-xs text-slate-500">Monthly + Bonus AI Credits</p>
            <p className="mt-1 text-xl font-bold font-mono">
              {data.subscription.aiCreditsUsed} /{" "}
              {data.subscription.plan.aiCreditsMonthly +
                data.subscription.aiCreditsBonus}
            </p>
          </SurfaceCard>
          <SurfaceCard>
            <p className="text-xs text-slate-500 mb-2 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Instant AI Credit Top-Ups
            </p>
            <div className="flex gap-2">
              {([100, 500, 2000] as const).map((pack) => (
                <button
                  key={pack}
                  type="button"
                  disabled={working}
                  onClick={() => handleTopUp(pack)}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/20"
                >
                  +{pack}
                </button>
              ))}
            </div>
          </SurfaceCard>
        </div>
      )}

      {/* Plans Grid */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {data?.plans.map((p) => {
          const isCurrent = p.code === currentCode;
          return (
            <SurfaceCard
              key={p.id}
              className={`flex flex-col justify-between ${
                isCurrent ? "border-emerald-500" : ""
              }`}
            >
              <div>
                <h3 className="text-sm font-bold">{p.name}</h3>
                <p className="mt-2 text-2xl font-bold font-mono">
                  {gateway === "STRIPE"
                    ? `$${p.monthlyPriceUsd}`
                    : `₦${p.monthlyPriceNgn.toLocaleString()}`}
                  <span className="text-xs font-normal text-slate-500">
                    /mo
                  </span>
                </p>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {p.description}
                </p>
                <ul className="mt-3 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    {p.aiCreditsMonthly.toLocaleString()} AI credits/mo
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    {p.maxSocialAccounts} Social accounts
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    {p.maxAdAccounts} Paid Ad accounts
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={working || isCurrent}
                onClick={() => handleSubscribe(p.code)}
                className={`mt-4 w-full rounded-lg py-2 text-xs font-semibold ${
                  isCurrent
                    ? "border border-emerald-500/40 text-emerald-500"
                    : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                }`}
              >
                {isCurrent ? "Active Plan" : `Switch via ${gateway}`}
              </button>
            </SurfaceCard>
          );
        })}
      </div>

      {/* Invoices */}
      <SurfaceCard>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <Receipt className="h-4 w-4 text-emerald-500" />
          Invoices & Payment Ledger
        </h3>
        <div className="space-y-2">
          {data?.invoices.length === 0 ? (
            <p className="text-xs text-slate-500">No invoices generated yet.</p>
          ) : (
            data?.invoices.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] px-3.5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-3">
                  <CreditCard className="h-4 w-4 text-emerald-500" />
                  <span className="font-mono font-semibold">
                    {inv.invoiceNumber}
                  </span>
                  <span className="text-slate-500">
                    {new Date(inv.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold">
                    {inv.currency} {inv.amount.toLocaleString()}
                  </span>
                  <StatusBadge status={inv.status} />
                </div>
              </div>
            ))
          )}
        </div>
      </SurfaceCard>
    </div>
  );
}
