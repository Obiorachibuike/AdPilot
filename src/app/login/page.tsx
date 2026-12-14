"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { apiFetch, setClientSessionToken } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useAppUi();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{
        sessionToken: string;
        defaultOrganizationId: string | null;
        user: { fullName: string };
      }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
      });
      setClientSessionToken(res.sessionToken, res.defaultOrganizationId);
      toast({
        title: `Welcome back, ${res.user.fullName}`,
        description: "Opening your AdPilot workspace..."
      });
      router.push("/dashboard");
    } catch (err) {
      toast({
        title: "Sign-in failed",
        description: err instanceof Error ? err.message : "Invalid credentials",
        variant: "error"
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#090B0E] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-7 shadow-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 font-bold text-slate-950 text-sm">
              AP
            </div>
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              AdPilot
            </span>
          </Link>
          <span className="text-xs text-slate-500">Secure Sign In</span>
        </div>

        <h1 className="mt-6 text-xl font-semibold text-slate-900 dark:text-slate-100">
          Sign in to your workspace
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Create and review ads, prepare content, and manage approvals.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] py-2 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors"
          >
            {loading ? "Signing in..." : "Sign In"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
          New to AdPilot?{" "}
          <Link
            href="/register"
            className="font-semibold text-emerald-500 hover:underline"
          >
            Create a free account
          </Link>
        </p>
      </div>
    </div>
  );
}
