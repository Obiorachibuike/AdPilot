"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Lock, Mail, User } from "lucide-react";
import { apiFetch, formatFrontendError, setClientSessionToken } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";

export default function RegisterPage() {
  const router = useRouter();
  const { toast } = useAppUi();
  const [fullName, setFullName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const tz =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Lagos";
      const res = await apiFetch<{
        sessionToken: string;
        organization: { id: string; name: string };
      }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          organizationName: organizationName || undefined,
          email,
          password,
          timezone: tz
        })
      });
      setClientSessionToken(res.sessionToken, res.organization.id);
      toast({
        title: "Workspace created",
        description: `Welcome to ${res.organization.name}`
      });
      router.push("/dashboard");
    } catch (err) {
      const formatted = formatFrontendError(err);
      const details = [
        formatted.message,
        formatted.resolution,
        formatted.referenceId ? `Reference ID: ${formatted.referenceId}` : null
      ]
        .filter(Boolean)
        .join(" ");
      toast({
        title: "Registration failed",
        description: details,
        variant: "error"
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#090B0E] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-7 shadow-xl">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 font-bold text-slate-950 text-sm">
            AP
          </div>
          <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
            AdPilot
          </span>
        </Link>

        <h1 className="mt-6 text-xl font-semibold text-slate-900 dark:text-slate-100">
          Create your AdPilot workspace
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Start creating AI ads or publishing existing creatives immediately.
        </p>

        <form onSubmit={handleRegister} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="reg-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Full name
            </label>
            <div className="relative mt-1.5">
              <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Chinedu Okafor"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-org"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Business or agency name
            </label>
            <div className="relative mt-1.5">
              <Building2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="reg-org"
                type="text"
                value={organizationName}
                onChange={(e) => setOrganizationName(e.target.value)}
                placeholder="Acme Commerce Studio"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Work email
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founder@company.com"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Password (minimum 8 characters)
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors"
          >
            {loading ? "Creating workspace..." : "Create Account"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-emerald-500 hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
