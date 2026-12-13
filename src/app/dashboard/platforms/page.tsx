"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PlugZap, ShieldCheck, Unplug } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface OrganicCap {
  provider: string;
  displayName: string;
  maxCaptionLength: number;
  supportedAspectRatios: string[];
  limitationsNote?: string;
}

interface PaidCap {
  provider: string;
  displayName: string;
  supportedObjectives: string[];
  limitationsNote?: string;
}

interface ConnectedSocial {
  id: string;
  provider: string;
  accountName: string;
  handle?: string | null;
  socialConnection: { id: string; status: string; isSandbox: boolean };
}

interface ConnectedAd {
  id: string;
  provider: string;
  accountName: string;
  currency: string;
  status: string;
  isSandbox: boolean;
}

export default function PlatformsPage() {
  const { toast } = useAppUi();
  const [organicCaps, setOrganicCaps] = useState<OrganicCap[]>([]);
  const [paidCaps, setPaidCaps] = useState<PaidCap[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<ConnectedSocial[]>([]);
  const [adAccounts, setAdAccounts] = useState<ConnectedAd[]>([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);

  const [sandboxAccountName, setSandboxAccountName] = useState("");
  const [working, setWorking] = useState(false);

  const loadPlatforms = useCallback(async () => {
    const res = await apiFetch<{
      socialCapabilities: OrganicCap[];
      adsCapabilities: PaidCap[];
      socialAccounts: ConnectedSocial[];
      advertisingAccounts: ConnectedAd[];
      sandboxEnabled: boolean;
    }>("/api/platforms");
    setOrganicCaps(res.socialCapabilities || []);
    setPaidCaps(res.adsCapabilities || []);
    setSocialAccounts(res.socialAccounts || []);
    setAdAccounts(res.advertisingAccounts || []);
    setSandboxEnabled(res.sandboxEnabled === true);
  }, []);

  useEffect(() => {
    loadPlatforms();
  }, [loadPlatforms]);

  async function connectSandboxOrganic(provider: string, displayName: string) {
    setWorking(true);
    try {
      const result = await apiFetch<{
        connected: boolean;
        isSandbox: boolean;
        message?: string;
      }>("/api/platforms", {
        method: "POST",
        body: JSON.stringify({
          action: "CONNECT_SOCIAL",
          provider,
          sandbox: true,
          accountName: sandboxAccountName.trim() || `${displayName} Sandbox`
        })
      });
      if (!result.connected || !result.isSandbox) {
        throw new Error(result.message || "The sandbox account was not created.");
      }
      setSandboxAccountName("");
      toast({
        title: `Connected ${displayName} (Dev Sandbox)`,
        description: "A labelled sandbox record was created; no provider account was linked."
      });
      await loadPlatforms();
    } catch (err) {
      toast({
        title: "Connection failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  async function connectSandboxPaid(provider: string, displayName: string) {
    setWorking(true);
    try {
      const result = await apiFetch<{
        connected: boolean;
        isSandbox: boolean;
        message?: string;
      }>("/api/platforms", {
        method: "POST",
        body: JSON.stringify({
          action: "CONNECT_ADS",
          provider,
          sandbox: true,
          accountName: `${displayName} Sandbox Ad Account`,
          currency: "USD"
        })
      });
      if (!result.connected || !result.isSandbox) {
        throw new Error(result.message || "The sandbox ad account was not created.");
      }
      toast({
        title: `Connected ${displayName} Account (Dev Sandbox)`,
        description: "A labelled sandbox record was created; no real ad account or spend was connected."
      });
      await loadPlatforms();
    } catch (err) {
      toast({
        title: "Ad account connection failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorking(false);
    }
  }

  async function revokeConnection(connectionId: string) {
    try {
      await apiFetch(
        `/api/platforms?socialConnectionId=${encodeURIComponent(connectionId)}`,
        { method: "DELETE" }
      );
      toast({ title: "Revoked OAuth connection & deactivated accounts" });
      await loadPlatforms();
    } catch (err) {
      toast({
        title: "Revoke failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  return (
    <div>
      <PageHeader
        title="Connected Platforms & Capability Registry"
        subtitle="Provider capability catalog for organic social and paid advertising. Persisted credentials use AES-256-GCM; live account linking is not currently available."
      />

      <div className="mb-7 grid gap-6 lg:grid-cols-2">
        <SurfaceCard>
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <PlugZap className="h-4 w-4 text-emerald-500" />
            Active Organic Publishing Accounts ({socialAccounts.length})
          </h2>
          <div className="space-y-2.5">
            {socialAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">
                      {acc.accountName}
                    </span>
                    {acc.socialConnection?.isSandbox && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-mono text-amber-500">
                        DEV SANDBOX
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {acc.provider} · {acc.handle || "Connected"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    status={acc.socialConnection?.status || "CONNECTED"}
                  />
                  {acc.socialConnection?.id && (
                    <button
                      type="button"
                      onClick={() => revokeConnection(acc.socialConnection.id)}
                      title="Revoke connection"
                      className="rounded p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SurfaceCard>

        <SurfaceCard>
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Active Paid Advertising Accounts ({adAccounts.length})
          </h2>
          <div className="space-y-2.5">
            {adAccounts.map((ad) => (
              <div
                key={ad.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold">
                      {ad.accountName}
                    </span>
                    {ad.isSandbox && (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-mono text-amber-500">
                        DEV SANDBOX
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {ad.provider} · Currency: {ad.currency}
                  </p>
                </div>
                <StatusBadge status={ad.status} />
              </div>
            ))}
          </div>
        </SurfaceCard>
      </div>

      <SurfaceCard className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold">
              Organic Publishing Adapters (SocialPublishingProvider)
            </h2>
            <p className="text-xs text-slate-500">
              Live OAuth account linking is unavailable until server-side callback and token exchange are implemented. Sandbox records are never real provider accounts.
            </p>
          </div>
          {sandboxEnabled && (
            <input
              type="text"
              value={sandboxAccountName}
              onChange={(e) => setSandboxAccountName(e.target.value)}
              placeholder="Custom sandbox account label (optional)"
              className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
            />
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {organicCaps.map((cap) => (
            <div
              key={cap.provider}
              className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold">{cap.displayName}</h3>
                  <span className="text-[10px] font-mono text-slate-500">
                    Max {cap.maxCaptionLength} chars
                  </span>
                </div>
                {cap.limitationsNote && (
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {cap.limitationsNote}
                  </p>
                )}
                <p className="mt-1.5 text-[10px] font-mono text-emerald-500">
                  Ratios: {(cap.supportedAspectRatios || []).join(", ")}
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                {sandboxEnabled ? (
                  <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                      connectSandboxOrganic(cap.provider, cap.displayName)
                    }
                    className="rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-500 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    + Connect Dev Sandbox
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Sandbox disabled in this environment.
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </SurfaceCard>

      <SurfaceCard>
        <h2 className="text-sm font-semibold mb-1">
          Paid Advertising Adapters (AdvertisingProvider)
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Adapter catalog for the paid-ad hierarchy. Live account linking is unavailable until the server-side OAuth callback and token exchange are implemented; sandbox records never create real campaigns or spend.
        </p>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {paidCaps.map((cap) => (
            <div
              key={cap.provider}
              className="rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-4 flex flex-col justify-between"
            >
              <div>
                <h3 className="text-xs font-bold">{cap.displayName}</h3>
                {cap.limitationsNote && (
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {cap.limitationsNote}
                  </p>
                )}
              </div>
              {sandboxEnabled ? (
                <button
                  type="button"
                  disabled={working}
                  onClick={() =>
                    connectSandboxPaid(cap.provider, cap.displayName)
                  }
                  className="mt-3 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-500 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  + Connect Sandbox Ad Account
                </button>
              ) : (
                <span className="mt-3 text-[11px] text-slate-500">
                  Sandbox disabled in this environment.
                </span>
              )}
            </div>
          ))}
        </div>
      </SurfaceCard>
    </div>
  );
}
