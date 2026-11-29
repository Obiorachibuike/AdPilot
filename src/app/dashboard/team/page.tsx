"use client";

import React, { useCallback, useEffect, useState } from "react";
import { UserPlus, Shield } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

const ROLES = [
  "ADMIN",
  "APPROVER",
  "CAMPAIGN_MANAGER",
  "CONTENT_CREATOR",
  "EDITOR",
  "ANALYST",
  "CLIENT_VIEWER"
];

interface MemberItem {
  id: string;
  role: string;
  user: {
    id: string;
    fullName: string;
    email: string;
    lastLoginAt?: string | null;
  };
}

export default function TeamPage() {
  const { toast } = useAppUi();
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("CAMPAIGN_MANAGER");
  const [saving, setSaving] = useState(false);

  const loadMembers = useCallback(async () => {
    const res = await apiFetch<{ members: MemberItem[] }>("/api/team").catch(
      () => ({ members: [] })
    );
    setMembers(res.members);
  }, []);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/team", {
        method: "POST",
        body: JSON.stringify({ fullName, email, role })
      });
      setFullName("");
      setEmail("");
      toast({
        title: "Team member added with RBAC role",
        description: `Assigned ${role} permissions.`
      });
      await loadMembers();
    } catch (err) {
      toast({
        title: "Failed to add member",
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
        title="Team & Role-Based Access Control"
        subtitle="Fine-grained permissions across Owner, Admin, Approver, Campaign Manager, Content Creator, Editor, Analyst, and Client Viewer."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-4">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-emerald-500" />
            Invite Team Member
          </h2>
          <form onSubmit={handleAddMember} className="space-y-3">
            <div>
              <label className="block text-xs font-medium">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ngozi Eze"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Work Email *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ngozi@agency.com"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">RBAC Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {saving ? "Adding..." : "Grant Workspace Access"}
            </button>
          </form>
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-8">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-500" />
            Organization Members ({members.length})
          </h2>
          <div className="space-y-2.5">
            {members.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3"
              >
                <div>
                  <p className="text-xs font-semibold">{m.user.fullName}</p>
                  <p className="text-[11px] text-slate-500">{m.user.email}</p>
                </div>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-mono font-semibold text-emerald-500">
                  {m.role}
                </span>
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
