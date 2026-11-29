"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Shield, Laptop, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

interface OrgDetails {
  id: string;
  name: string;
  timezone: string;
  currency: string;
  requireApprovalForOrganic: boolean;
  requireApprovalForPaid: boolean;
  emergencyStopActive?: boolean;
  maxDailyBudget: number;
  maxCampaignBudget: number;
}

interface SessionItem {
  id: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  lastActiveAt: string;
  isCurrent: boolean;
}

export default function SettingsPage() {
  const { toast } = useAppUi();
  const [org, setOrg] = useState<OrgDetails | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    const [oRes, sRes] = await Promise.all([
      apiFetch<{
        activeOrganizationId: string;
        organizations: OrgDetails[];
      }>("/api/organizations").catch(() => null),
      apiFetch<{ sessions: SessionItem[] }>("/api/auth/sessions").catch(() => ({
        sessions: []
      }))
    ]);
    if (oRes) {
      const current =
        oRes.organizations.find((x) => x.id === oRes.activeOrganizationId) ||
        oRes.organizations[0];
      if (current) setOrg(current);
    }
    setSessions(sRes.sessions);
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function handleSaveOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      await apiFetch("/api/organizations", {
        method: "PATCH",
        body: JSON.stringify({
          name: org.name,
          timezone: org.timezone,
          currency: org.currency,
          requireApprovalForOrganic: org.requireApprovalForOrganic,
          requireApprovalForPaid: org.requireApprovalForPaid,
          emergencyStopActive: org.emergencyStopActive,
          maxDailyBudget: Number(org.maxDailyBudget),
          maxCampaignBudget: Number(org.maxCampaignBudget)
        })
      });
      toast({
        title: "Saved workspace security & governance policies"
      });
    } catch (err) {
      toast({
        title: "Update failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setSaving(false);
    }
  }

  async function revokeSession(sessionId?: string, revokeOthers?: boolean) {
    try {
      await apiFetch("/api/auth/sessions", {
        method: "DELETE",
        body: JSON.stringify({ sessionId, revokeOthers })
      });
      toast({ title: "Session(s) revoked immediately" });
      await loadSettings();
    } catch (err) {
      toast({
        title: "Revocation error",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="Workspace Governance & Security Settings"
        subtitle="Configure approval gates, maximum paid media spend caps, UTC display timezone, and active user sessions."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-7">
          <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-500" />
            Organization Policies & Spend Protection
          </h2>
          {org && (
            <form onSubmit={handleSaveOrg} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium">
                    Workspace Name
                  </label>
                  <input
                    type="text"
                    value={org.name}
                    onChange={(e) => setOrg({ ...org, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">
                    Display Timezone
                  </label>
                  <input
                    type="text"
                    value={org.timezone}
                    onChange={(e) =>
                      setOrg({ ...org, timezone: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">Currency</label>
                  <input
                    type="text"
                    value={org.currency}
                    onChange={(e) =>
                      setOrg({ ...org, currency: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium">
                    Max Daily Campaign Spend Cap ($)
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={org.maxDailyBudget}
                    onChange={(e) =>
                      setOrg({
                        ...org,
                        maxDailyBudget: Number(e.target.value)
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium">
                    Max Total Campaign Spend Cap ($)
                  </label>
                  <input
                    type="number"
                    min={25}
                    value={org.maxCampaignBudget}
                    onChange={(e) =>
                      setOrg({
                        ...org,
                        maxCampaignBudget: Number(e.target.value)
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3.5">
                <label className="flex items-center gap-2.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={org.requireApprovalForOrganic}
                    onChange={(e) =>
                      setOrg({
                        ...org,
                        requireApprovalForOrganic: e.target.checked
                      })
                    }
                    className="rounded border-slate-400 text-emerald-500"
                  />
                  Require immutable SHA-256 approval before organic publishing &
                  scheduling
                </label>
                <label className="flex items-center gap-2.5 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={org.requireApprovalForPaid}
                    onChange={(e) =>
                      setOrg({
                        ...org,
                        requireApprovalForPaid: e.target.checked
                      })
                    }
                    className="rounded border-slate-400 text-emerald-500"
                  />
                  Enforce mandatory two-step approval + final spend confirmation
                  for paid campaigns
                </label>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                {saving ? "Saving..." : "Save Governance Settings"}
              </button>
            </form>
          )}
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Laptop className="h-4 w-4 text-emerald-500" />
              Active Authenticated Sessions
            </h2>
            <button
              type="button"
              onClick={() => revokeSession(undefined, true)}
              className="text-xs font-semibold text-rose-500 hover:underline"
            >
              Revoke Other Devices
            </button>
          </div>
          <div className="space-y-2.5">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate font-medium">
                    {s.userAgent?.slice(0, 48) || "Web Session"}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    IP: {s.ipAddress || "local"} ·{" "}
                    {s.isCurrent ? "Current Session" : "Active"}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => revokeSession(s.id)}
                    className="text-rose-500 hover:text-rose-400"
                    title="Revoke session"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
