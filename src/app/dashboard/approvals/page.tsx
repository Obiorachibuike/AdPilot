"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, Lock } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";
import {
  PageHeader,
  StatusBadge,
  SurfaceCard
} from "@/components/ui/primitives";

interface ApprovalItem {
  id: string;
  targetType?: string;
  status: string;
  contentHash: string;
  snapshot?: Record<string, unknown>;
  notes?: string | null;
  decisionComment?: string | null;
  contentPost?: { id: string; title: string } | null;
  campaign?: { id: string; name: string } | null;
  requestedBy: { fullName: string; email: string };
  decidedBy?: { fullName: string; email: string } | null;
  createdAt: string;
}

export default function ApprovalsPage() {
  const { toast } = useAppUi();
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [workingId, setWorkingId] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    const res = await apiFetch<{ approvals: ApprovalItem[] }>(
      "/api/approvals"
    ).catch(() => ({ approvals: [] }));
    setApprovals(res.approvals);
  }, []);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  async function decide(id: string, decision: "APPROVED" | "REJECTED") {
    setWorkingId(id);
    try {
      await apiFetch("/api/approvals", {
        method: "PATCH",
        body: JSON.stringify({
          approvalRequestId: id,
          decision,
          comment: notesMap[id] || undefined
        })
      });
      toast({
        title: `Request ${decision.toLowerCase()}`,
        description:
          decision === "APPROVED"
            ? "Cryptographic SHA-256 snapshot unlocked for execution."
            : "Returned to creator with revision notes."
      });
      await loadApprovals();
    } catch (err) {
      toast({
        title: "Decision failed",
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
        title="Approval Center"
        subtitle="Immutable SHA-256 content snapshots. Any material edit after approval automatically invalidates approval on both server and worker."
      />

      <div className="space-y-4">
        {approvals.length === 0 ? (
          <SurfaceCard className="py-10 text-center text-xs text-slate-500">
            No approval requests in queue yet.
          </SurfaceCard>
        ) : (
          approvals.map((item) => {
            const label =
              item.contentPost?.title ||
              item.campaign?.name ||
              item.targetType ||
              "Approval Request";
            const isPending =
              item.status === "PENDING" || item.status === "PENDING_APPROVAL";

            return (
              <SurfaceCard key={item.id}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono font-semibold">
                        {item.campaign ? "CAMPAIGN" : "CONTENT_POST"}
                      </span>
                      <span className="text-sm font-semibold">{label}</span>
                      <StatusBadge status={item.status} />
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500">
                        <Lock className="h-3 w-3 text-emerald-500" />
                        SHA-256: {item.contentHash.slice(0, 16)}…
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Requested by <strong>{item.requestedBy.fullName}</strong>
                      {item.notes ? ` — "${item.notes}"` : ""}
                    </p>
                    {item.snapshot && (
                      <pre className="mt-2 max-h-36 overflow-auto rounded-lg border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#090C11] p-2.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {JSON.stringify(item.snapshot, null, 2)}
                      </pre>
                    )}
                  </div>

                  {isPending ? (
                    <div className="w-full sm:w-64 space-y-2 shrink-0">
                      <input
                        type="text"
                        placeholder="Reviewer notes (optional)"
                        value={notesMap[item.id] || ""}
                        onChange={(e) =>
                          setNotesMap((prev) => ({
                            ...prev,
                            [item.id]: e.target.value
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-1.5 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={workingId === item.id}
                          onClick={() => decide(item.id, "APPROVED")}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={workingId === item.id}
                          onClick={() => decide(item.id, "REJECTED")}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 py-2 text-xs font-semibold text-rose-500 hover:bg-rose-500/20"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-right text-xs text-slate-500">
                      Decided by {item.decidedBy?.fullName || "System"}
                      {item.decisionComment && (
                        <p className="mt-1 italic">
                          &ldquo;{item.decisionComment}&rdquo;
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </SurfaceCard>
            );
          })
        )}
      </div>
    </div>
  );
}
