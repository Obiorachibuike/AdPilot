"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  ArrowLeft,
  Cpu,
  Plus,
  Activity,
  FileSearch,
  CheckCircle2
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface AdminPayload {
  summary: {
    usersCount: number;
    organizationsCount: number;
    clientsCount: number;
    socialAccountsCount: number;
    adAccountsCount: number;
    totalAiCostUsd: number;
    queuesConfigured: string[];
  };
  aiProviders: Array<{
    id: string;
    slug: string;
    name: string;
    providerType: string;
    baseUrl: string;
    isEnabled: boolean;
    isPrimary: boolean;
    priority: number;
    fallbackProviderSlug?: string | null;
    healthStatus: string;
    hasApiKey: boolean;
    models: Array<{
      id: string;
      modelIdentifier: string;
      displayName: string;
      isDefault: boolean;
      isEnabled: boolean;
      priority: number;
      inputCostPer1k: number;
      outputCostPer1k: number;
    }>;
  }>;
  workerHeartbeat: Record<string, unknown> | null;
  auditLogs: Array<{
    id: string;
    actorEmail?: string | null;
    action: string;
    entityType: string;
    createdAt: string;
  }>;
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    systemRole: string;
    isActive: boolean;
  }>;
}

export default function AdminDashboardPage() {
  const { toast } = useAppUi();
  const [data, setData] = useState<AdminPayload | null>(null);
  const [forbidden, setForbidden] = useState(false);

  // Add/Edit AI Provider form
  const [provSlug, setProvSlug] = useState("custom-ai");
  const [provName, setProvName] = useState("Custom AI Provider");
  const [provType, setProvType] = useState<
    "AGNES" | "OPENAI" | "HUGGINGFACE" | "OPENAI_COMPATIBLE"
  >("OPENAI_COMPATIBLE");
  const [provUrl, setProvUrl] = useState("");
  const [provKey, setProvKey] = useState("");
  const [provPrimary, setProvPrimary] = useState(false);

  // Add AI Model form
  const [targetProviderId, setTargetProviderId] = useState("");
  const [modelIdentifier, setModelIdentifier] = useState("");
  const [modelDisplayName, setModelDisplayName] = useState("");

  const loadAdmin = useCallback(async () => {
    try {
      const res = await apiFetch<AdminPayload>("/api/admin");
      setData(res);
      if (res.aiProviders[0] && !targetProviderId) {
        setTargetProviderId(res.aiProviders[0].id);
      }
    } catch {
      setForbidden(true);
    }
  }, [targetProviderId]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          action: "UPSERT_AI_PROVIDER",
          slug: provSlug,
          name: provName,
          providerType: provType,
          baseUrl: provUrl,
          apiKey: provKey || undefined,
          isPrimary: provPrimary,
          isEnabled: true,
          priority: provPrimary ? 10 : 50
        })
      });
      setProvKey("");
      toast({
        title: "AI Provider saved with AES-256-GCM encryption",
        description: "Zero source-code edits required."
      });
      await loadAdmin();
    } catch (err) {
      toast({
        title: "Failed to save provider",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function handleSaveModel(e: React.FormEvent) {
    e.preventDefault();
    if (!targetProviderId || !modelIdentifier) return;
    try {
      await apiFetch("/api/admin", {
        method: "POST",
        body: JSON.stringify({
          action: "UPSERT_AI_MODEL",
          providerId: targetProviderId,
          modelIdentifier,
          displayName: modelDisplayName || modelIdentifier,
          isDefault: true,
          isEnabled: true
        })
      });
      setModelIdentifier("");
      setModelDisplayName("");
      toast({ title: "Registered AI model dynamically" });
      await loadAdmin();
    } catch (err) {
      toast({
        title: "Failed to register model",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function handleTestProvider(providerId: string) {
    try {
      const res = await apiFetch<{ message: string; healthStatus: string }>(
        "/api/admin",
        {
          method: "POST",
          body: JSON.stringify({
            action: "TEST_AI_PROVIDER",
            providerId
          })
        }
      );
      toast({
        title: `Health: ${res.healthStatus}`,
        description: res.message,
        variant: "info"
      });
      await loadAdmin();
    } catch (err) {
      toast({
        title: "Connection test failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function toggleModel(modelId: string, isEnabled: boolean) {
    await apiFetch("/api/admin", {
      method: "POST",
      body: JSON.stringify({
        action: "TOGGLE_AI_MODEL",
        modelId,
        isEnabled
      })
    });
    await loadAdmin();
  }

  if (forbidden) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#090B0E] text-slate-100 p-6">
        <ShieldAlert className="h-12 w-12 text-rose-500" />
        <h1 className="mt-4 text-xl font-bold">
          403 — Super-Admin Authorization Required
        </h1>
        <p className="mt-2 text-xs text-slate-400">
          Your current user account does not hold SUPER_ADMIN privileges.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950"
        >
          Return to Workspace
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090B0E] text-slate-900 dark:text-slate-100 p-6 lg:p-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="AdPilot Administrator Console"
          subtitle="Dynamic AI provider & model registry, encrypted API keys, 14-queue pg-boss telemetry, tenants, and immutable security audit logs."
          actions={
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#242E3E] px-3.5 py-2 text-xs font-semibold hover:border-emerald-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Workspace
            </Link>
          }
        />

        {data && (
          <>
            {/* Top Summary Strip */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <SurfaceCard>
                <p className="text-xs text-slate-500">Users</p>
                <p className="mt-1 text-2xl font-bold font-mono">
                  {data.summary.usersCount}
                </p>
              </SurfaceCard>
              <SurfaceCard>
                <p className="text-xs text-slate-500">Organizations</p>
                <p className="mt-1 text-2xl font-bold font-mono">
                  {data.summary.organizationsCount}
                </p>
              </SurfaceCard>
              <SurfaceCard>
                <p className="text-xs text-slate-500">Social + Ad Accounts</p>
                <p className="mt-1 text-2xl font-bold font-mono">
                  {data.summary.socialAccountsCount +
                    data.summary.adAccountsCount}
                </p>
              </SurfaceCard>
              <SurfaceCard>
                <p className="text-xs text-slate-500">Tracked AI Spend</p>
                <p className="mt-1 text-2xl font-bold font-mono">
                  ${data.summary.totalAiCostUsd}
                </p>
              </SurfaceCard>
              <SurfaceCard>
                <p className="text-xs text-slate-500">pg-boss Worker Queues</p>
                <p className="mt-1 text-2xl font-bold font-mono text-emerald-500">
                  {data.summary.queuesConfigured.length} Active
                </p>
              </SurfaceCard>
            </div>

            {/* Dynamic AI Provider & Model Management */}
            <div className="grid gap-6 lg:grid-cols-12">
              <SurfaceCard className="lg:col-span-5 space-y-5">
                <div>
                  <h2 className="text-sm font-semibold flex items-center gap-2">
                    <Cpu className="h-4 w-4 text-emerald-500" />
                    Configure AI Provider & Encrypted Key
                  </h2>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Add only an endpoint and model you have verified and are licensed to use. Saving marks the provider unverified until its endpoint test succeeds.
                  </p>
                  <form
                    onSubmit={handleSaveProvider}
                    className="mt-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={provSlug}
                        onChange={(e) => setProvSlug(e.target.value)}
                        placeholder="slug (e.g. custom-ai)"
                        className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs font-mono"
                      />
                      <select
                        value={provType}
                        onChange={(e) =>
                          setProvType(
                            e.target.value as
                              | "AGNES"
                              | "OPENAI"
                              | "HUGGINGFACE"
                              | "OPENAI_COMPATIBLE"
                          )
                        }
                        className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-1.5 text-xs"
                      >
                        <option value="AGNES">AGNES (legacy protocol alias)</option>
                        <option value="OPENAI">OPENAI</option>
                        <option value="HUGGINGFACE">HUGGINGFACE</option>
                        <option value="OPENAI_COMPATIBLE">
                          OPENAI_COMPATIBLE
                        </option>
                      </select>
                    </div>
                    <input
                      type="text"
                      required
                      value={provName}
                      onChange={(e) => setProvName(e.target.value)}
                      placeholder="Display Name"
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                    />
                    <input
                      type="url"
                      required
                      value={provUrl}
                      onChange={(e) => setProvUrl(e.target.value)}
                      placeholder="https://api.provider.com/v1"
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="password"
                      value={provKey}
                      onChange={(e) => setProvKey(e.target.value)}
                      placeholder="API Key (stored encrypted via AES-256-GCM)"
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                    />
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={provPrimary}
                        onChange={(e) => setProvPrimary(e.target.checked)}
                      />
                      Set as Primary Provider
                    </label>
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950"
                    >
                      Save AI Provider
                    </button>
                  </form>
                </div>

                <div className="border-t border-slate-200 dark:border-[#1E2634] pt-4">
                  <h3 className="text-xs font-semibold flex items-center gap-1.5">
                    <Plus className="h-3.5 w-3.5 text-emerald-500" />
                    Register Dynamic Model Identifier
                  </h3>
                  <form onSubmit={handleSaveModel} className="mt-2.5 space-y-2">
                    <select
                      value={targetProviderId}
                      onChange={(e) => setTargetProviderId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                    >
                      {data.aiProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.slug})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={modelIdentifier}
                      onChange={(e) => setModelIdentifier(e.target.value)}
                      placeholder="Model identifier (no hardcoded code changes)"
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={modelDisplayName}
                      onChange={(e) => setModelDisplayName(e.target.value)}
                      placeholder="Friendly label"
                      className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-500"
                    >
                      Add / Update Model
                    </button>
                  </form>
                </div>
              </SurfaceCard>

              <SurfaceCard className="lg:col-span-7 space-y-4">
                <h2 className="text-sm font-semibold">
                  Configured AI Provider Registry (Priority Ordered)
                </h2>
                {data.aiProviders.map((prov) => (
                  <div
                    key={prov.id}
                    className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold">{prov.name}</span>
                          {prov.isPrimary && (
                            <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                              PRIMARY
                            </span>
                          )}
                          <StatusBadge status={prov.healthStatus} />
                        </div>
                        <p className="mt-0.5 text-[11px] font-mono text-slate-500">
                          {prov.baseUrl} · Encrypted Key:{" "}
                          {prov.hasApiKey ? "Configured" : "Not set"} · Fallback:{" "}
                          {prov.fallbackProviderSlug || "none"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTestProvider(prov.id)}
                        className="rounded-lg border border-slate-300 dark:border-[#242E3E] px-2.5 py-1 text-xs font-semibold hover:border-emerald-500"
                      >
                        Test Connection
                      </button>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      {prov.models.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] px-3 py-1.5 text-xs"
                        >
                          <div>
                            <span className="font-mono font-semibold">
                              {m.modelIdentifier}
                            </span>
                            {m.isDefault && (
                              <span className="ml-2 text-[10px] text-emerald-500">
                                Default
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleModel(m.id, !m.isEnabled)}
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              m.isEnabled
                                ? "bg-emerald-500/15 text-emerald-500"
                                : "bg-slate-500/20 text-slate-400"
                            }`}
                          >
                            {m.isEnabled ? "Enabled" : "Disabled"}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </SurfaceCard>
            </div>

            {/* Worker Queues & Audit Logs */}
            <div className="grid gap-6 lg:grid-cols-2">
              <SurfaceCard>
                <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-500" />
                  pg-boss Background Worker & 14 Named Queues
                </h2>
                <p className="text-xs text-slate-500 mb-3">
                  Heartbeat:{" "}
                  {data.workerHeartbeat
                    ? JSON.stringify(data.workerHeartbeat)
                    : "Awaiting worker cycle"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.summary.queuesConfigured.map((q) => (
                    <span
                      key={q}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-mono text-emerald-500"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {q}
                    </span>
                  ))}
                </div>
              </SurfaceCard>

              <SurfaceCard>
                <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
                  <FileSearch className="h-4 w-4 text-emerald-500" />
                  Security Audit Trail (Latest Events)
                </h2>
                <div className="max-h-60 overflow-y-auto space-y-2">
                  {data.auditLogs.slice(0, 15).map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-emerald-500">
                          {log.action}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {log.actorEmail || "system"} · {log.entityType}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">
                        {new Date(log.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
