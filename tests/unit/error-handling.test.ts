import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApplicationError,
  ErrorClassifier,
  ErrorCodeRegistry,
  ErrorDiagnosticsStore,
  handleApiError,
  redactSensitiveString
} from "@/server/errors";
import { validateEnvironment } from "@/server/env";

describe("Centralized Error Handling & Diagnostics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    ErrorDiagnosticsStore.clear();
  });

  it("classifies specific Prisma and PostgreSQL errors accurately", () => {
    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("Unique constraint"), { code: "P2002" })
      )?.code
    ).toBe("DATABASE_UNIQUE_CONSTRAINT");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("Foreign key"), { code: "P2003" })
      )?.code
    ).toBe("DATABASE_FOREIGN_KEY_CONSTRAINT");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("Record not found"), { code: "P2025" })
      )?.code
    ).toBe("DATABASE_RECORD_NOT_FOUND");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("too many clients"), { code: "53300" })
      )?.code
    ).toBe("DATABASE_POOL_EXHAUSTED");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("statement timeout"), { code: "57014" })
      )?.code
    ).toBe("DATABASE_TIMEOUT");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("password authentication failed"), { code: "28P01" })
      )?.code
    ).toBe("DATABASE_AUTH_FAILED");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("column does not exist"), { code: "P2022" })
      )?.code
    ).toBe("DATABASE_COLUMN_MISSING");

    expect(
      ErrorClassifier.classifyDatabaseFailure(
        Object.assign(new Error("migration failed"), { code: "P3009" })
      )?.code
    ).toBe("DATABASE_MIGRATION_ERROR");
  });

  it("returns consistent APIErrorResponse with resolution, category, and referenceId", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new ApplicationError({
      code: "AI_RATE_LIMIT_EXCEEDED",
      provider: "openai"
    });

    const res = handleApiError(err, {
      operation: "ai.generate",
      provider: "openai"
    });
    const body = (await res.json()) as {
      success: boolean;
      error: {
        code: string;
        message: string;
        resolution: string;
        category: string;
        referenceId: string;
        timestamp: string;
      };
    };

    expect(res.status).toBe(429);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AI_RATE_LIMIT_EXCEEDED");
    expect(body.error.category).toBe("AI");
    expect(body.error.resolution).toBeTruthy();
    expect(body.error.referenceId).toBeTruthy();
    expect(Number.isNaN(Date.parse(body.error.timestamp))).toBe(false);
  });

  it("records high-severity errors in ErrorDiagnosticsStore for Admin Diagnostics", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new ApplicationError({
      code: "PAYMENT_WEBHOOK_INVALID",
      provider: "paystack"
    });

    handleApiError(err, {
      operation: "webhooks.paystack",
      provider: "paystack"
    });

    const recent = ErrorDiagnosticsStore.getRecent(10);
    expect(recent.length).toBe(1);
    expect(recent[0]?.code).toBe("PAYMENT_WEBHOOK_INVALID");
    expect(recent[0]?.provider).toBe("paystack");

    const summary = ErrorDiagnosticsStore.getSummary();
    expect(summary.totalRecorded).toBe(1);
    expect(summary.byCategory.PAYMENT).toBe(1);
  });

  it("redacts sensitive credentials, tokens, and database URLs", () => {
    const raw =
      "Failed postgresql://admin:supersecret@db.internal:5432/adpilot with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def and sk_live_1234567890abcdef";
    const redacted = redactSensitiveString(raw);
    expect(redacted).not.toContain("supersecret");
    expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(redacted).not.toContain("1234567890abcdef");
    expect(redacted).toContain("postgresql://[REDACTED]");
    expect(redacted).toContain("Bearer [REDACTED]");
  });

  it("validates environment configuration without exposing secret values", () => {
    const origUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "invalid-url";
    const result = validateEnvironment();
    expect(result.valid).toBe(false);
    expect(result.issues.some((i) => i.key === "DATABASE_URL" && i.status === "invalid")).toBe(true);
    process.env.DATABASE_URL = origUrl;
  });

  it("has registry definitions for all core error domains", () => {
    expect(ErrorCodeRegistry.SOCIAL_TOKEN_EXPIRED.status).toBe(401);
    expect(ErrorCodeRegistry.MEDIA_FILE_TOO_LARGE.status).toBe(413);
    expect(ErrorCodeRegistry.QUEUE_CONNECTION_FAILED.status).toBe(503);
    expect(ErrorCodeRegistry.AUTH_SECRET_MISSING.category).toBe("CONFIG");
  });

  it("classifies missing/invalid DATABASE_URL and AUTH_SECRET explicitly", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const dbMissingRes = handleApiError(
      new Error("DATABASE_URL is required for the production runtime.")
    );
    const dbMissingBody = (await dbMissingRes.json()) as {
      error: { code: string; message: string };
    };
    expect(dbMissingRes.status).toBe(503);
    expect(dbMissingBody.error.code).toBe("DATABASE_URL_MISSING");

    const authMissingRes = handleApiError(
      new Error("AUTH_SECRET is required in production.")
    );
    const authMissingBody = (await authMissingRes.json()) as {
      error: { code: string; message: string };
    };
    expect(authMissingRes.status).toBe(500);
    expect(authMissingBody.error.code).toBe("AUTH_SECRET_MISSING");
  });
});
