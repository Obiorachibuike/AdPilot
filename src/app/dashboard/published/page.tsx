"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Send,
  Copy,
  CheckSquare,
  Edit3,
  ExternalLink,
  AlertCircle
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface PostRecord {
  id: string;
  title: string;
  sourceType: string;
  aiUsed: boolean;
  status: string;
  caption: string;
  originalCaption: string;
  versions: Array<{ id: string; versionNumber: number }>;
  platforms: Array<{
    id: string;
    provider: string;
    status: string;
    errorMessage?: string | null;
    socialAccount: {
      accountName: string;
      socialConnection?: { isSandbox: boolean; status: string } | null;
    };
    platformPostRef?: {
      externalPostId: string;
      externalUrl?: string | null;
      platformStatus?: string;
      rawMetadata?: { mode?: string } | null;
    } | null;
  }>;
}

export default function PublishedContentPage() {
  const { toast } = useAppUi();
  const [posts, setPosts] = useState<PostRecord[]>([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCaption, setEditingCaption] = useState("");
  const [workingId, setWorkingId] = useState<string | null>(null);

  const loadPosts = useCallback(async () => {
    const [res, platformState] = await Promise.all([
      apiFetch<{ posts: PostRecord[] }>("/api/posts").catch(() => ({ posts: [] })),
      apiFetch<{ sandboxEnabled: boolean }>("/api/platforms").catch(() => ({
        sandboxEnabled: false
      }))
    ]);
    setPosts(res.posts);
    setSandboxEnabled(platformState.sandboxEnabled);
  }, []);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  async function handleSubmitApproval(postId: string) {
    setWorkingId(postId);
    try {
      await apiFetch("/api/approvals", {
        method: "POST",
        body: JSON.stringify({
          targetType: "CONTENT_POST",
          targetId: postId
        })
      });
      toast({
        title: "Submitted for approval",
        description: "Immutable SHA-256 snapshot locked."
      });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Submission failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorkingId(null);
    }
  }

  async function handlePublishNow(postId: string) {
    setWorkingId(postId);
    try {
      const res = await apiFetch<{
        post: { status: string };
        job: { results: Array<{ provider: string; status: string }> };
      }>(`/api/posts/${postId}/publish`, { method: "POST" });

      const results = res.job?.results ?? [];
      const failedCount = results.filter((r) => r.status.endsWith("FAILED")).length;
      const sandboxCount = results.filter((r) =>
        ["SANDBOX_SIMULATED", "SKIPPED_ALREADY_SIMULATED"].includes(r.status)
      ).length;
      const sandboxFailureCount = results.filter(
        (r) => r.status === "SANDBOX_FAILED"
      ).length;
      const liveSuccessCount = results.filter((r) =>
        ["SUCCESS", "SKIPPED_ALREADY_PUBLISHED"].includes(r.status)
      ).length;
      const isSandboxOutcome = res.post.status.startsWith("SANDBOX_");
      toast({
        title: isSandboxOutcome
          ? `Sandbox result: ${res.post.status.replace(/_/g, " ")}`
          : `Delivery result: ${res.post.status}`,
        description:
          isSandboxOutcome
            ? `${sandboxCount} destination(s) simulated, ${sandboxFailureCount} simulation(s) failed. No content was sent to an external platform.`
            : failedCount > 0
              ? `${liveSuccessCount} live destination(s) succeeded and ${failedCount} destination(s) reported errors.`
              : "The result distinguishes external delivery from sandbox simulation."
      });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Publish blocked",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorkingId(null);
    }
  }

  async function handleDuplicate(postId: string) {
    setWorkingId(postId);
    try {
      await apiFetch("/api/posts", {
        method: "PUT",
        body: JSON.stringify({ action: "DUPLICATE", contentPostId: postId })
      });
      toast({ title: "Duplicated post as new Draft" });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Duplicate failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorkingId(null);
    }
  }

  async function handleSaveEdit(postId: string) {
    setWorkingId(postId);
    try {
      await apiFetch("/api/posts", {
        method: "PATCH",
        body: JSON.stringify({
          id: postId,
          caption: editingCaption,
          versionType: "MANUAL_EDIT"
        })
      });
      setEditingId(null);
      toast({
        title: "Saved new creative version",
        description:
          "Original upload preserved; any prior approval was automatically invalidated for reapproval."
      });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Edit failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    } finally {
      setWorkingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Content Hub"
        subtitle="Review drafts and per-channel outcomes. Sandbox simulations are labeled and never sent to external platforms; live publishing is currently unavailable."
      />

      <div className="space-y-4">
        {posts.map((post) => {
          const latestVersion =
            post.versions?.[post.versions.length - 1]?.versionNumber || 1;
          const allSandboxDestinations =
            post.platforms.length > 0 &&
            post.platforms.every(
              (platform) =>
                platform.socialAccount.socialConnection?.isSandbox === true &&
                platform.socialAccount.socialConnection.status === "CONNECTED"
            );
          const canRunSandboxSimulation =
            sandboxEnabled && allSandboxDestinations;
          return (
            <SurfaceCard key={post.id}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold">{post.title}</h2>
                    <StatusBadge status={post.status} />
                    <span className="text-[11px] font-mono text-slate-500">
                      v{latestVersion} ·{" "}
                      {post.aiUsed ? "AI Assisted" : "Uploaded Creative"}
                    </span>
                  </div>

                  {editingId === post.id ? (
                    <div className="mt-2 space-y-2 max-w-2xl">
                      <textarea
                        rows={3}
                        value={editingCaption}
                        onChange={(e) => setEditingCaption(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] p-2.5 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(post.id)}
                          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                        >
                          Save Version
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-300 dark:border-[#242E3E] px-3 py-1.5 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
                      {post.caption}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(post.id);
                      setEditingCaption(post.caption);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#242E3E] px-2.5 py-1.5 text-xs font-medium hover:border-emerald-500"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={workingId === post.id}
                    onClick={() => handleDuplicate(post.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#242E3E] px-2.5 py-1.5 text-xs font-medium hover:border-emerald-500"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicate
                  </button>
                  {post.status !== "APPROVED" &&
                    post.status !== "PUBLISHED" &&
                    post.status !== "SANDBOX_SIMULATED" && (
                      <button
                        type="button"
                        disabled={workingId === post.id}
                        onClick={() => handleSubmitApproval(post.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-600 dark:text-amber-300"
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        Request Approval
                      </button>
                    )}
                  {post.status !== "PUBLISHED" &&
                    post.status !== "SANDBOX_SIMULATED" && (
                      <button
                        type="button"
                      disabled={workingId === post.id || !canRunSandboxSimulation}
                      onClick={() => handlePublishNow(post.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {post.status === "PARTIALLY_PUBLISHED" ||
                        post.status === "SANDBOX_PARTIAL" ||
                        post.status === "SANDBOX_FAILED"
                          ? canRunSandboxSimulation
                            ? "Retry Sandbox Test"
                            : sandboxEnabled
                              ? "Live Publishing Unavailable"
                              : "Sandbox Simulation Unavailable"
                          : canRunSandboxSimulation
                            ? "Run Sandbox Simulation"
                            : sandboxEnabled
                              ? "Live Publishing Unavailable"
                              : "Sandbox Simulation Unavailable"}
                      </button>
                    )}
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {post.platforms.map((plat) => (
                  <div
                    key={plat.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] px-3 py-2"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-semibold">
                        {plat.provider} · {plat.socialAccount.accountName}
                      </p>
                      {plat.errorMessage && (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-rose-500">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          {plat.errorMessage}
                        </p>
                      )}
                      {plat.status.startsWith("SANDBOX_") && (
                        <p className="mt-0.5 text-[11px] text-sky-600 dark:text-sky-300">
                          No external platform delivery occurred.
                        </p>
                      )}
                      {plat.status === "PUBLISHED" &&
                        plat.platformPostRef?.externalUrl && (
                        <a
                          href={plat.platformPostRef.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-emerald-500 hover:underline"
                        >
                          {plat.platformPostRef.externalPostId}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <StatusBadge status={plat.status} />
                  </div>
                ))}
              </div>
            </SurfaceCard>
          );
        })}
      </div>
    </div>
  );
}
