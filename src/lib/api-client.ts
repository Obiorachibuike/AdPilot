"use client";

const TOKEN_STORAGE_KEY = "adpilot_session_token";
const ORG_STORAGE_KEY = "adpilot_active_org_id";

export interface ApiErrorPayload {
  code?: string;
  message?: string;
  details?: unknown;
  resolution?: string | null;
  category?: string;
  referenceId?: string;
  correlationId?: string;
  timestamp?: string;
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly resolution?: string | null;
  public readonly category?: string;
  public readonly referenceId?: string;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    options?: {
      details?: unknown;
      resolution?: string | null;
      category?: string;
      referenceId?: string;
    }
  ) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = options?.details;
    this.resolution = options?.resolution;
    this.category = options?.category;
    this.referenceId = options?.referenceId;
  }
}

const ERROR_TITLE_MAP: Record<string, string> = {
  DATABASE_URL_MISSING: "Database Configuration Error",
  DATABASE_URL_INVALID: "Invalid Database Configuration",
  DATABASE_CONNECTION_ERROR: "Service Temporarily Unavailable",
  DATABASE_CONNECTION_REFUSED: "Service Temporarily Unavailable",
  DATABASE_CONNECTION_TIMEOUT: "Service Temporarily Unavailable",
  DATABASE_UNAVAILABLE: "Service Temporarily Unavailable",
  USER_TABLE_NOT_FOUND: "Database Setup Incomplete",
  DATABASE_TABLE_MISSING: "Database Setup Incomplete",
  DATABASE_MIGRATION_REQUIRED: "Database Setup Incomplete",
  DATABASE_MIGRATION_ERROR: "Database Setup Incomplete",
  DATABASE_SCHEMA_ERROR: "Database Setup Incomplete",
  DATABASE_SCHEMA_MISMATCH: "Database Setup Incomplete",
  AUTH_SECRET_MISSING: "Authentication Configuration Error",
  AUTH_SECRET_INVALID: "Authentication Configuration Error",
  AUTH_CONFIGURATION_ERROR: "Authentication Unavailable",
  AUTH_PROVIDER_CONFIGURATION_ERROR: "Social Login Unavailable",
  EMAIL_ALREADY_EXISTS: "Account Already Exists",
  INVALID_CREDENTIALS: "Invalid Credentials",
  AUTH_INVALID_CREDENTIALS: "Invalid Credentials",
  EXTERNAL_API_KEY_MISSING: "Service Configuration Error",
  ENV_CONFIGURATION_ERROR: "Application Configuration Error",
  ENV_VARIABLE_MISSING: "Application Configuration Error",
  ENV_VARIABLE_INVALID: "Application Configuration Error",
  REGISTRATION_FAILED: "Registration Unsuccessful"
};

export function formatFrontendError(error: unknown): {
  title: string;
  message: string;
  resolution?: string | null;
  referenceId?: string;
  code: string;
} {
  if (error instanceof ApiClientError) {
    const mappedTitle = ERROR_TITLE_MAP[error.code];
    return {
      title:
        mappedTitle ??
        (error.statusCode === 401
          ? "Session expired"
          : error.statusCode === 403
            ? "Permission denied"
            : error.statusCode === 404
              ? "Resource missing"
              : error.statusCode >= 500
                ? "Something Went Wrong"
                : "Request error"),
      message: error.message,
      resolution: error.resolution,
      referenceId: error.referenceId,
      code: error.code
    };
  }

  if (error instanceof Error) {
    if (
      error.name === "TypeError" &&
      /fetch|network|failed to fetch/i.test(error.message)
    ) {
      return {
        title: "Network unavailable",
        message: "Unable to reach AdPilot. Check your internet connection.",
        resolution: "Verify your network connection and try again.",
        code: "NETWORK_UNAVAILABLE"
      };
    }
    return {
      title: "Error",
      message: error.message,
      code: "CLIENT_ERROR"
    };
  }

  return {
    title: "Unexpected error",
    message: "AdPilot encountered an unexpected error. Please try again.",
    code: "UNKNOWN_ERROR"
  };
}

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

  let res: Response;
  try {
    // Always use strictly relative URLs so preview proxies and production domains work identically
    res = await fetch(path, {
      ...init,
      headers,
      credentials: "include"
    });
  } catch (networkErr) {
    throw new ApiClientError(
      0,
      "NETWORK_UNAVAILABLE",
      "Unable to reach AdPilot. Check your internet connection.",
      {
        resolution: "Verify your internet connection and try again.",
        category: "NETWORK",
        details:
          networkErr instanceof Error ? networkErr.message : "Network failure"
      }
    );
  }

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const errObj = (payload as { error?: ApiErrorPayload })?.error;
    const errMsg =
      errObj?.message ||
      (res.status === 401
        ? "Your session has expired. Sign in again."
        : res.status === 403
          ? "You don't have permission to perform this action."
          : res.status === 404
            ? "The requested resource could not be found."
            : `Request failed (${res.status})`);

    throw new ApiClientError(
      res.status,
      errObj?.code || `HTTP_${res.status}`,
      errMsg,
      {
        details: errObj?.details,
        resolution: errObj?.resolution,
        category: errObj?.category,
        referenceId: errObj?.referenceId
      }
    );
  }

  return payload as T;
}
