"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarDays, Clock, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface PostItem {
  id: string;
  title: string;
  status: string;
  caption: string;
  platforms: Array<{
    id: string;
    provider: string;
    status: string;
    socialAccount: {
      accountName: string;
      socialConnection?: { isSandbox: boolean; status: string } | null;
    };
  }>;
  schedules: Array<{
    id: string;
    scheduledAt: string;
    timezone: string;
    recurrenceRule?: string | null;
    status: string;
    lastErrorCode?: string | null;
    errorReferenceId?: string | null;
  }>;
}

export default function PublishingCalendarPage() {
  const { toast } = useAppUi();
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [viewMode, setViewMode] = useState<"MONTH" | "WEEK" | "DAY">("WEEK");
  const [platformFilter, setPlatformFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [selectedPostId, setSelectedPostId] = useState("");
  const [scheduleInput, setScheduleInput] = useState("");

  const userTimezone =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC";

  const loadPosts = useCallback(async () => {
    const [res, platformState] = await Promise.all([
      apiFetch<{ posts: PostItem[] }>("/api/posts").catch(() => ({ posts: [] })),
      apiFetch<{ sandboxEnabled: boolean }>("/api/platforms").catch(() => ({
        sandboxEnabled: false
      }))
    ]);
    setPosts(res.posts);
    setSandboxEnabled(platformState.sandboxEnabled);
    if (res.posts[0] && !selectedPostId) {
      setSelectedPostId(res.posts[0].id);
    }
  }, [selectedPostId]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const selectedPost = posts.find((post) => post.id === selectedPostId);
  const canScheduleSelectedPost = Boolean(
    sandboxEnabled &&
      selectedPost &&
      selectedPost.platforms.length > 0 &&
      selectedPost.platforms.every(
        (platform) =>
          platform.socialAccount.socialConnection?.isSandbox === true &&
          platform.socialAccount.socialConnection.status === "CONNECTED"
      )
  );

  async function handleScheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPostId || !scheduleInput) return;
    if (!canScheduleSelectedPost) {
      toast({
        title: "Live scheduling unavailable",
        description:
          "Only enabled, connected sandbox destinations can be scheduled here. Sandbox runs are one-time simulations and do not publish externally.",
        variant: "error"
      });
      return;
    }
    try {
      const utcIso = new Date(scheduleInput).toISOString();
      await apiFetch(`/api/posts/${selectedPostId}/schedule`, {
        method: "POST",
        body: JSON.stringify({
          scheduledAt: utcIso,
          timezone: userTimezone,
          recurrenceRule: "NONE"
        })
      });
      toast({
        title: "Sandbox simulation scheduled in UTC",
        description: `Displayed in ${userTimezone}. The worker will run a one-time local simulation; no content will be sent externally.`
      });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Unable to schedule",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function handleCancelSchedule(postId: string, scheduleId: string) {
    try {
      await apiFetch(
        `/api/posts/${postId}/schedule?scheduleId=${encodeURIComponent(
          scheduleId
        )}`,
        { method: "DELETE" }
      );
      toast({ title: "Cancelled scheduled publish" });
      await loadPosts();
    } catch (err) {
      toast({
        title: "Cancel failed",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  const scheduledEntries = posts
    .flatMap((post) =>
      (post.schedules || []).map((s) => ({
        post,
        schedule: s
      }))
    )
    .filter(({ post, schedule }) => {
      if (statusFilter !== "ALL" && schedule.status !== statusFilter) {
        return false;
      }
      if (
        platformFilter !== "ALL" &&
        !post.platforms.some((p) => p.provider === platformFilter)
      ) {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        new Date(a.schedule.scheduledAt).getTime() -
        new Date(b.schedule.scheduledAt).getTime()
    );

  return (
    <div>
      <PageHeader
        title="Publishing Calendar"
        subtitle={`Sandbox-only, one-time simulations · Stored in UTC · Displayed in ${userTimezone} · Processed by the persistent worker`}
        actions={
          <div className="flex rounded-lg border border-slate-300 dark:border-[#242E3E] p-0.5">
            {(["DAY", "WEEK", "MONTH"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  viewMode === m
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-500"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <SurfaceCard className="lg:col-span-4 space-y-4">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-500" />
            Queue or Reschedule Post
          </h2>
          <form onSubmit={handleScheduleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium">Select Post</label>
              <select
                value={selectedPostId}
                onChange={(e) => setSelectedPostId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              >
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium">
                Date & Time ({userTimezone})
              </label>
              <input
                type="datetime-local"
                required
                value={scheduleInput}
                onChange={(e) => setScheduleInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-xs"
              />
            </div>
            <p className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-2 text-[11px] text-sky-700 dark:text-sky-300">
              One-time sandbox simulation only. Recurring schedules and live dispatch are disabled.
            </p>
            <button
              type="submit"
              disabled={!canScheduleSelectedPost}
              className="w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {canScheduleSelectedPost
                ? "Schedule One-Time Sandbox Test"
                : "Live Scheduling Unavailable"}
            </button>
          </form>
        </SurfaceCard>

        <SurfaceCard className="lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-emerald-500" />
              {viewMode} Schedule View ({scheduledEntries.length} items)
            </h2>
            <div className="flex gap-2">
              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Platforms</option>
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK_PAGE">Facebook Page</option>
                <option value="TIKTOK">TikTok</option>
                <option value="LINKEDIN">LinkedIn</option>
                <option value="X">X</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="EXECUTING">Executing</option>
                <option value="COMPLETED">Completed</option>
                <option value="PARTIALLY_PUBLISHED">Partially published</option>
                <option value="SANDBOX_SIMULATED">Sandbox simulated</option>
                <option value="SANDBOX_PARTIAL">Sandbox partial</option>
                <option value="SANDBOX_FAILED">Sandbox failed</option>
                <option value="FAILED">Failed / blocked</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
          </div>

          {scheduledEntries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No scheduled items match the current filter. Select a post on the
              left to schedule it.
            </div>
          ) : (
            <div className="space-y-3">
              {scheduledEntries.map(({ post, schedule }) => {
                const localFormatted = new Intl.DateTimeFormat("en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: userTimezone
                }).format(new Date(schedule.scheduledAt));

                return (
                  <div
                    key={schedule.id}
                    className="flex flex-col gap-2 rounded-xl border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#0C1017] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-emerald-500">
                          {localFormatted}
                        </span>
                        {schedule.recurrenceRule && (
                          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-400">
                            {schedule.recurrenceRule}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm font-semibold">{post.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        UTC: {schedule.scheduledAt} · Channels:{" "}
                        {post.platforms.map((p) => p.provider).join(", ")}
                      </p>
                      {schedule.status.startsWith("SANDBOX_") && (
                        <p className="mt-1 text-[11px] text-sky-600 dark:text-sky-300">
                          Local simulation only; no external platform delivery occurred.
                        </p>
                      )}
                      {schedule.lastErrorCode && (
                        <p className="mt-1 text-[11px] text-rose-500">
                          {schedule.lastErrorCode}
                          {schedule.errorReferenceId
                            ? ` · Reference ${schedule.errorReferenceId}`
                            : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={schedule.status} />
                      {schedule.status === "ACTIVE" && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCancelSchedule(post.id, schedule.id)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 py-1 text-xs font-medium text-rose-500 hover:bg-rose-500/10"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
