"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Briefcase, Plus } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

interface ClientItem {
  id: string;
  name: string;
  slug: string;
  contactEmail?: string | null;
  industry?: string | null;
  monthlyRetainer: number;
  _count: {
    brands: number;
    socialAccounts: number;
    adAccounts: number;
    campaigns: number;
    contentPosts: number;
  };
}

export default function ClientsPage() {
  const { toast } = useAppUi();
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [industry, setIndustry] = useState("Retail & Consumer");
  const [monthlyRetainer, setMonthlyRetainer] = useState(1500);
  const [saving, setSaving] = useState(false);

  const loadClients = useCallback(async () => {
    const res = await apiFetch<{ clients: ClientItem[] }>("/api/clients").catch(
      () => ({ clients: [] })
    );
    setClients(res.clients);
  }, []);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/clients", {
        method: "POST",
        body: JSON.stringify({
          name,
          contactEmail: contactEmail || undefined,
          industry,
          monthlyRetainer: Number(monthlyRetainer)
        })
      });
      setName("");
      setContactEmail("");
      toast({
        title: "Client workspace created",
        description: "Dedicated isolation for brands, accounts, and approvals."
      });
      await loadClients();
    } catch (err) {
      toast({
        title: "Failed to add client",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Agency Clients"
        subtitle="Multi-client portfolio management with isolated brand assets, connected accounts, and client approval workflows."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-4">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-500" />
            Onboard Agency Client
          </h2>
          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-medium">Client Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Kobo Logistics Ltd"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Approver Contact Email
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="marketing@client.com"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Industry</label>
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Monthly Retainer (USD)
              </label>
              <input
                type="number"
                min={0}
                value={monthlyRetainer}
                onChange={(e) => setMonthlyRetainer(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {saving ? "Onboarding..." : "Add Client Workspace"}
            </button>
          </form>
        </SurfaceCard>

        <div className="lg:col-span-8 grid gap-4 sm:grid-cols-2">
          {clients.map((c) => (
            <SurfaceCard key={c.id}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{c.name}</h3>
                <Briefcase className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {c.industry || "General"} · {c.contactEmail || "No email"}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-2.5 text-center">
                <div>
                  <p className="text-sm font-bold font-mono">
                    {c._count.brands}
                  </p>
                  <p className="text-[10px] text-slate-500">Brands</p>
                </div>
                <div>
                  <p className="text-sm font-bold font-mono">
                    {c._count.contentPosts}
                  </p>
                  <p className="text-[10px] text-slate-500">Posts</p>
                </div>
                <div>
                  <p className="text-sm font-bold font-mono">
                    {c._count.campaigns}
                  </p>
                  <p className="text-[10px] text-slate-500">Campaigns</p>
                </div>
              </div>
            </SurfaceCard>
          ))}
        </div>
      </div>
    </div>
  );
}
