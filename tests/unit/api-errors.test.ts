import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, handleApiError } from "@/server/errors";

describe("production-safe API error handling", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("identifies a missing public User table and returns a traceable safe response", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(
      new Error("The table `public.User` does not exist in the current database."),
      { code: "P2021", meta: { modelName: "User", table: "public.User" } }
    );
    const request = new Request("https://adpilot.test/api/auth/register", {
      headers: {
        "x-request-id": "req-registration-001",
        "x-correlation-id": "corr-registration-001"
      }
    });

    const response = handleApiError(error, {
      request,
      operation: "auth.register",
      fallbackCode: "REGISTRATION_FAILED"
    });
    const body = (await response.json()) as {
      error: { code: string; message: string; referenceId: string };
    };

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("USER_TABLE_NOT_FOUND");
    expect(body.error.referenceId).toBe("req-registration-001");
    expect(body.error.message).not.toContain("public.User");
    expect(response.headers.get("x-correlation-id")).toBe(
      "corr-registration-001"
    );

    const logEntry = JSON.parse(String(log.mock.calls[0]?.[0])) as {
      code: string;
      referenceId: string;
      requestId: string;
      correlationId: string;
      timestamp: string;
      operation: string;
      technical: { prismaCode: string };
    };
    expect(logEntry).toMatchObject({
      code: "USER_TABLE_NOT_FOUND",
      referenceId: "req-registration-001",
      requestId: "req-registration-001",
      correlationId: "corr-registration-001",
      operation: "auth.register",
      technical: { prismaCode: "P2021" }
    });
    expect(Number.isNaN(Date.parse(logEntry.timestamp))).toBe(false);
  });

  it("recognizes a raw PostgreSQL missing-relation error for public.User", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(
      new Error('relation "public.User" does not exist'),
      { code: "42P01" }
    );

    const response = handleApiError(error, {
      operation: "auth.register",
      fallbackCode: "REGISTRATION_FAILED"
    });
    const body = (await response.json()) as { error: { code: string } };

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("USER_TABLE_NOT_FOUND");
  });

  it("maps nested PostgreSQL connection failures without returning driver details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const connectionError = Object.assign(new Error("socket unavailable"), {
      code: "ECONNREFUSED"
    });
    const error = new Error("Prisma operation failed", {
      cause: connectionError
    });

    const response = handleApiError(error, {
      operation: "auth.register",
      fallbackCode: "REGISTRATION_FAILED"
    });
    const body = (await response.json()) as {
      error: { code: string; message: string; referenceId: string };
    };

    expect(response.status).toBe(503);
    expect(body.error.code).toBe("DATABASE_CONNECTION_ERROR");
    expect(body.error.message).not.toContain("socket");
    expect(body.error.referenceId).toBeTruthy();
  });

  it("keeps unexpected diagnostics out of responses and logs only sanitized fields", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const sensitiveDiagnostic = "postgresql://user:secret@db.internal/private";
    const request = new Request("https://adpilot.test/api/auth/register", {
      headers: { "x-request-id": "safe-ref-002" }
    });

    const response = handleApiError(
      new Error(`failed for ${sensitiveDiagnostic}`),
      {
        request,
        operation: "auth.register",
        fallbackCode: "REGISTRATION_FAILED"
      }
    );
    const responseText = await response.text();
    const logText = String(log.mock.calls[0]?.[0]);

    expect(response.status).toBe(500);
    expect(responseText).toContain("REGISTRATION_FAILED");
    expect(responseText).toContain("safe-ref-002");
    expect(responseText).not.toContain(sensitiveDiagnostic);
    expect(logText).toContain("safe-ref-002");
    expect(logText).not.toContain("secret");
    expect(logText).not.toContain("db.internal");
    expect(logText).not.toContain("failed for");
  });

  it("preserves user-safe application errors such as duplicate email", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = handleApiError(
      new AppError(
        409,
        "EMAIL_ALREADY_EXISTS",
        "An account with this email address already exists"
      ),
      { operation: "auth.register" }
    );
    const body = (await response.json()) as {
      error: { code: string; message: string; referenceId: string };
    };

    expect(response.status).toBe(409);
    expect(body.error.code).toBe("EMAIL_ALREADY_EXISTS");
    expect(body.error.referenceId).toBeTruthy();
    expect(log).not.toHaveBeenCalled();
  });
});
