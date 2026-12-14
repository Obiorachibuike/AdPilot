"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Sparkles,
  UploadCloud,
  Palette,
  CalendarDays,
  Send,
  Megaphone,
  CheckSquare,
  BarChart3,
  PlugZap,
  Bookmark,
  Briefcase,
  Users,
  CreditCard,
  Settings,
  ShieldAlert,
  Bell,
  MessageSquare,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Plus
} from "lucide-react";
import {
  apiFetch,
  setClientActiveOrg,
  setClientSessionToken
} from "@/lib/api-client";
import { useAppUi } from "@/components/providers/app-providers";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/create-ad", label: "Create Ad", icon: Sparkles },
  { href: "/dashboard/existing-ads", label: "Existing Ads", icon: UploadCloud },
  {
    href: "/dashboard/creative-studio",
    label: "Creative Studio",
    icon: Palette
  },
  {
    href: "/dashboard/calendar",
    label: "Publishing Calendar",
    icon: CalendarDays
  },
  { href: "/dashboard/published", label: "Published Content", icon: Send },
  { href: "/dashboard/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/dashboard/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3 },
  {
    href: "/dashboard/platforms",
    label: "Connected Platforms",
    icon: PlugZap
  },
  { href: "/dashboard/brands", label: "Brand Library", icon: Bookmark },
  { href: "/dashboard/clients", label: "Clients", icon: Briefcase },
  { href: "/dashboard/team", label: "Team", icon: Users },
  { href: "/dashboard/billing", label: "Billing", icon: CreditCard },
  { href: "/dashboard/settings", label: "Settings", icon: Settings }
];

interface MeResponse {
  authenticated: boolean;
  user: {
    id: string;
    email: string;
    fullName: string;
    systemRole: string;
  } | null;
  activeOrganizationId: string | null;
  memberships: Array<{
    organizationId: string;
    organizationName: string;
    role: string;
  }>;
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string | null;
  createdAt: string;
}

export default function DashboardLayout({
  children
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme, toast } = useAppUi();

  const [me, setMe] = useState<MeResponse | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantSending, setAssistantSending] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState<
    Array<{
      role: "user" | "assistant";
      text: string;
      action?: { label: string; href: string };
    }>
  >([
    {
      role: "assistant",
      text: "Hello! I'm your AdPilot Marketing Assistant. I can summarize recorded workspace metrics, explain available workflows, and direct you to the right tools. I do not publish posts, change campaigns, or generate ad copy directly in this chat."
    }
  ]);

  const [newOrgOpen, setNewOrgOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");

  const loadSessionAndNotifications = useCallback(async () => {
    try {
      const data = await apiFetch<MeResponse>("/api/auth/me");
      if (!data.authenticated || !data.user) {
        router.replace("/login");
        return;
      }
      setMe(data);
      if (data.activeOrganizationId) {
        setClientActiveOrg(data.activeOrganizationId);
      }
      const nRes = await apiFetch<{ notifications: NotificationItem[] }>(
        "/api/notifications"
      ).catch(() => ({ notifications: [] }));
      setNotifications(nRes.notifications);
    } catch {
      router.replace("/login");
    } finally {
      setLoadingAuth(false);
    }
  }, [router]);

  useEffect(() => {
    loadSessionAndNotifications();
  }, [loadSessionAndNotifications]);

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    if (!me?.authenticated || !me.activeOrganizationId) return;
    const es = new EventSource("/api/events/stream");
    es.addEventListener("notification.created", (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          id: string;
          title: string;
          message: string;
          actionUrl?: string;
        };
        setNotifications((prev) => [
          {
            id: parsed.id,
            title: parsed.title,
            message: parsed.message,
            actionUrl: parsed.actionUrl,
            isRead: false,
            createdAt: new Date().toISOString()
          },
          ...prev
        ]);
        toast({
          title: parsed.title,
          description: parsed.message,
          variant: "info"
        });
      } catch {
        // Ignore malformed frame
      }
    });
    return () => {
      es.close();
    };
  }, [me?.authenticated, me?.activeOrganizationId, toast]);

  async function handleSwitchOrg(orgId: string) {
    try {
      await apiFetch("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ organizationId: orgId })
      });
      setClientActiveOrg(orgId);
      await loadSessionAndNotifications();
      toast({ title: "Switched active organization" });
      window.location.reload();
    } catch (err) {
      toast({
        title: "Unable to switch organization",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      const res = await apiFetch<{ organization: { id: string; name: string } }>(
        "/api/organizations",
        {
          method: "POST",
          body: JSON.stringify({ name: newOrgName.trim() })
        }
      );
      setNewOrgOpen(false);
      setNewOrgName("");
      await handleSwitchOrg(res.organization.id);
    } catch (err) {
      toast({
        title: "Failed to create organization",
        description: err instanceof Error ? err.message : "",
        variant: "error"
      });
    }
  }

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setClientSessionToken(null, null);
    router.push("/login");
  }

  async function handleAssistantSubmit(e: React.FormEvent) {
    e.preventDefault();
    const prompt = assistantInput.trim();
    if (!prompt || assistantSending) return;
    setAssistantInput("");
    setAssistantMessages((prev) => [...prev, { role: "user", text: prompt }]);
    setAssistantSending(true);
    try {
      const res = await apiFetch<{
        reply: string;
        suggestedAction?: { label: string; href: string };
      }>("/api/ai/assistant", {
        method: "POST",
        body: JSON.stringify({ message: prompt })
      });
      setAssistantMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: res.reply,
          action: res.suggestedAction
        }
      ]);
    } catch (err) {
      setAssistantMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text:
            err instanceof Error
              ? err.message
              : "Unable to process assistant request right now."
        }
      ]);
    } finally {
      setAssistantSending(false);
    }
  }

  async function markAllNotificationsRead() {
    await apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ markAllRead: true })
    }).catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }

  if (loadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#090B0E]">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="mt-3 text-xs text-slate-500">
            Loading AdPilot workspace...
          </p>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-[#090B0E] text-slate-900 dark:text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#0C1017] transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-[#1E2634] px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 font-bold text-slate-950 text-xs">
              AP
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight">AdPilot</span>
              <p className="text-[10px] text-slate-500">Ads & Publishing</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-400"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Organization Switcher */}
        <div className="border-b border-slate-200 dark:border-[#1E2634] p-3">
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Active organization"
              value={me?.activeOrganizationId || ""}
              onChange={(e) => handleSwitchOrg(e.target.value)}
              className="flex-1 truncate rounded-lg border border-slate-200 dark:border-[#242E3E] bg-slate-50 dark:bg-[#101620] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {me?.memberships.map((m) => (
                <option key={m.organizationId} value={m.organizationId}>
                  {m.organizationName} ({m.role})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewOrgOpen(true)}
              title="Create new organization"
              className="rounded-lg border border-slate-200 dark:border-[#242E3E] p-1.5 text-slate-600 dark:text-slate-300 hover:border-emerald-500"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                    : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#141A24] hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {me?.user?.systemRole === "SUPER_ADMIN" && (
            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-[#1E2634]">
              <Link
                href="/admin"
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Admin Dashboard</span>
              </Link>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-200 dark:border-[#1E2634] p-3">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">
                {me?.user?.fullName}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {me?.user?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#161C26] hover:text-rose-500"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 dark:border-[#1E2634] bg-white/95 dark:bg-[#090B0E]/95 px-4 sm:px-6 backdrop-blur">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 dark:border-[#1E2634] p-2"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              <span>Create ads. Prepare every channel. Review with confidence.</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Marketing Assistant
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-lg border border-slate-200 dark:border-[#1E2634] p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B24]"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-slate-950">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-3 shadow-2xl z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-[#1E2634]">
                    <span className="text-xs font-semibold">Notifications</span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-[11px] text-emerald-500 hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="mt-2 max-h-72 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-lg p-2.5 text-xs ${
                            n.isRead
                              ? "bg-slate-50 dark:bg-[#0C1017]"
                              : "border border-emerald-500/25 bg-emerald-500/5"
                          }`}
                        >
                          <p className="font-semibold">{n.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {n.message}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-slate-200 dark:border-[#1E2634] p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151B24]"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Create Organization Modal */}
      {newOrgOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateOrg}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#10141B] p-5 shadow-2xl"
          >
            <h3 className="text-sm font-semibold">Create New Organization</h3>
            <p className="mt-1 text-xs text-slate-500">
              Isolated tenant with dedicated brands, accounts, and approvals.
            </p>
            <input
              type="text"
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="Organization or Agency Name"
              className="mt-3 w-full rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#0C1017] px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewOrgOpen(false)}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Conversational AI Marketing Assistant Slide-Over */}
      {assistantOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 dark:border-[#1E2634] bg-white dark:bg-[#0D1118] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2634] p-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                <div>
                  <h3 className="text-sm font-semibold">
                    AdPilot Marketing Assistant
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Workspace-backed workflow guidance; no autonomous actions
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssistantOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {assistantMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "ml-8 bg-emerald-500 text-slate-950 font-medium"
                      : "mr-6 border border-slate-200 dark:border-[#1E2634] bg-slate-50 dark:bg-[#121822]"
                  }`}
                >
                  <p>{m.text}</p>
                  {m.action && (
                    <Link
                      href={m.action.href}
                      onClick={() => setAssistantOpen(false)}
                      className="mt-2 inline-block rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-500 hover:bg-emerald-500/25"
                    >
                      {m.action.label} →
                    </Link>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 dark:border-[#1E2634] p-3">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {[
                  "Analyze my campaign performance",
                  "Prepare video for TikTok and Instagram",
                  "Schedule my ads for next week"
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setAssistantInput(q)}
                    className="rounded-md border border-slate-200 dark:border-[#242E3E] px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:border-emerald-500/40"
                  >
                    {q}
                  </button>
                ))}
              </div>
              <form onSubmit={handleAssistantSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={assistantInput}
                  onChange={(e) => setAssistantInput(e.target.value)}
                  placeholder="Ask about your workspace..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-[#242E3E] bg-slate-50 dark:bg-[#090B0E] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={assistantSending}
                  className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
