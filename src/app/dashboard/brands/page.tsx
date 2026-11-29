"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bookmark, Plus } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import { PageHeader, SurfaceCard } from "@/components/ui/primitives";

interface BrandItem {
  id: string;
  name: string;
  websiteUrl?: string | null;
  industry?: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  toneOfVoice: string;
  targetAudience?: string | null;
  prohibitedWords: string[];
  ctaPreferences: string[];
  client?: { name: string } | null;
}

export default function BrandsPage() {
  const { toast } = useAppUi();
  const [brands, setBrands] = useState<BrandItem[]>([]);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("E-commerce");
  const [primaryColor, setPrimaryColor] = useState("#10B981");
  const [toneOfVoice, setToneOfVoice] = useState(
    "Warm, credible, and customer-centric"
  );
  const [targetAudience, setTargetAudience] = useState(
    "Modern digital shoppers"
  );
  const [prohibitedText, setProhibitedText] = useState(
    "guaranteed cure, miracle, instant wealth"
  );
  const [saving, setSaving] = useState(false);

  const loadBrands = useCallback(async () => {
    const res = await apiFetch<{ brands: BrandItem[] }>("/api/brands").catch(
      () => ({ brands: [] })
    );
    setBrands(res.brands);
  }, []);

  useEffect(() => {
    loadBrands();
  }, [loadBrands]);

  async function handleCreateBrand(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/brands", {
        method: "POST",
        body: JSON.stringify({
          name,
          industry,
          primaryColor,
          toneOfVoice,
          targetAudience,
          prohibitedWords: prohibitedText
            .split(",")
            .map((w) => w.trim())
            .filter(Boolean)
        })
      });
      setName("");
      toast({
        title: "Brand identity saved",
        description: "Automatically injected into AI ad & adaptation prompts."
      });
      await loadBrands();
    } catch (err) {
      toast({
        title: "Failed to save brand",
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
        title="Brand Identity Library"
        subtitle="Manage multi-brand colors, voice guidelines, target personas, and prohibited compliance claims."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-5">
          <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <Plus className="h-4 w-4 text-emerald-500" />
            Add Brand Identity
          </h2>
          <form onSubmit={handleCreateBrand} className="space-y-3">
            <div>
              <label className="block text-xs font-medium">Brand Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aura Home Studio"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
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
                  Brand Primary Hex
                </label>
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-transparent"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium">Tone of Voice</label>
              <input
                type="text"
                value={toneOfVoice}
                onChange={(e) => setToneOfVoice(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Target Audience Persona
              </label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Prohibited Words / Claims (Comma-separated)
              </label>
              <input
                type="text"
                value={prohibitedText}
                onChange={(e) => setProhibitedText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              {saving ? "Saving..." : "Create Brand Profile"}
            </button>
          </form>
        </SurfaceCard>

        <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
          {brands.map((b) => (
            <SurfaceCard key={b.id}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span
                    className="h-4 w-4 rounded-full border border-white/20"
                    style={{ backgroundColor: b.primaryColor }}
                  />
                  <h3 className="text-sm font-semibold">{b.name}</h3>
                </div>
                <Bookmark className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                <strong>Voice:</strong> {b.toneOfVoice}
              </p>
              {b.targetAudience && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  <strong>Audience:</strong> {b.targetAudience}
                </p>
              )}
              {b.prohibitedWords.length > 0 && (
                <p className="mt-2 text-[11px] text-rose-500">
                  Blocked claims: {b.prohibitedWords.join(", ")}
                </p>
              )}
            </SurfaceCard>
          ))}
        </div>
      </div>
    </div>
  );
}
