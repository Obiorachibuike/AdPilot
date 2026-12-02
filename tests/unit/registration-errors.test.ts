import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/register/route";
import { ApplicationError, handleApiError } from "@/server/errors";

describe("Registration Error Diagnostics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns VALIDATION_ERROR (400) for malformed JSON body", async () => {
    const req = new Request("https://adpilot.test/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid-json"
    });

    const res = await POST(req);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string; referenceId: string };
    };

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toBe("Invalid JSON request body.");
    expect(body.error.referenceId).toBeTruthy();
  });

  it("returns PASSWORD_HASHING_FAILED (500) with referenceId and structured log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new ApplicationError({
      statusCode: 500,
      code: "PASSWORD_HASHING_FAILED",
      message: "We could not securely process your password. Please try again.",
      cause: new Error("scrypt failed")
    });

    const res = handleApiError(err, {
      operation: "auth.register",
      fallbackCode: "REGISTRATION_FAILED"
    });
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; message: string; referenceId: string };
    };

    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("PASSWORD_HASHING_FAILED");
    expect(body.error.message).toContain("securely process your password");
    expect(body.error.referenceId).toBeTruthy();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
