"use client";

const TOKEN_STORAGE_KEY = "adpilot_session_token";
const ORG_STORAGE_KEY = "adpilot_active_org_id";

export function setClientSessionToken(
  token: string | null,
  orgId?: string | null
): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
  if (orgId !== undefined) {
    if (orgId) window.sessionStorage.setItem(ORG_STORAGE_KEY, orgId);
    else window.sessionStorage.removeItem(ORG_STORAGE_KEY);
  }
}

export function setClientActiveOrg(orgId: string): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(ORG_STORAGE_KEY, orgId);
}

export async function apiFetch<T = unknown>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (typeof window !== "undefined") {
    const token = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const orgId = window.sessionStorage.getItem(ORG_STORAGE_KEY);
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (orgId && !headers.has("x-organization-id")) {
      headers.set("x-organization-id", orgId);
    }
  }

  if (
    init?.body &&
    typeof init.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  // Always use strictly relative URLs so preview proxies and production domains work identically
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include"
  });

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const errMsg =
      (payload as { error?: { message?: string } })?.error?.message ||
      `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  return payload as T;
}
