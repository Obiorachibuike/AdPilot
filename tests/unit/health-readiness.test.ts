import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    $queryRaw: vi.fn(),
    systemSetting: { findUnique: vi.fn() },
    aIProvider: { count: vi.fn() }
  }
}));

vi.mock("@/server/db/client", () => ({ prisma: prismaMock }));

import { GET } from "@/app/api/health/route";

const environmentKeys = [
  "NODE_ENV",
  "DATABASE_URL",
  "AUTH_SECRET",
  "ENCRYPTION_KEY",
  "NEXT_PUBLIC_APP_URL",
  "STORAGE_DRIVER",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_ENDPOINT",
  "S3_PUBLIC_BASE_URL"
] as const;
const originalEnvironment = new Map<string, string | undefined>();

const validProductionEnvironment: Record<string, string> = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://health-user:health-password@db.example.test/adloom",
  AUTH_SECRET: "health-secret-with-more-than-32-random-characters",
  ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  NEXT_PUBLIC_APP_URL: "https://app.example.test",
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "creative-assets",
  S3_ACCESS_KEY_ID: "access-key-test-only",
  S3_SECRET_ACCESS_KEY: "secret-key-test-only"
};

function setEnvironment(values: Record<string, string | undefined>): void {
  const mutableEnvironment = process.env as unknown as Record<
    string,
    string | undefined
  >;
  for (const key of environmentKeys) {
    if (!originalEnvironment.has(key)) {
      originalEnvironment.set(key, process.env[key]);
    }
    const value = values[key];
    if (value === undefined) delete mutableEnvironment[key];
    else mutableEnvironment[key] = value;
  }
}

beforeEach(() => {
  setEnvironment(validProductionEnvironment);
  prismaMock.$queryRaw.mockResolvedValue([]);
  prismaMock.systemSetting.findUnique.mockResolvedValue(null);
  prismaMock.aIProvider.count.mockResolvedValue(0);
});

afterEach(() => {
  const mutableEnvironment = process.env as unknown as Record<
    string,
    string | undefined
  >;
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete mutableEnvironment[key];
    else mutableEnvironment[key] = value;
  }
  originalEnvironment.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("health readiness", () => {
  it("returns a correlated, safely logged configuration error for invalid production settings", async () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    setEnvironment({ ...validProductionEnvironment, NEXT_PUBLIC_APP_URL: "" });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.checks.database).toBe("connected");
    expect(body.checks.environment).toBe("issues_detected");
    expect(body.error.code).toBe("ENV_CONFIGURATION_ERROR");
    expect(body.error.resolution).toBeTruthy();
    expect(body.error.referenceId).toBe(response.headers.get("x-request-id"));
    expect(logSpy).toHaveBeenCalledOnce();
    const logEntry = String(logSpy.mock.calls[0]?.[0]);
    expect(logEntry).toContain("ENV_CONFIGURATION_ERROR");
    expect(logEntry).toContain("NEXT_PUBLIC_APP_URL");
    expect(logEntry).not.toContain("health-password");
  });

  it("returns healthy when production configuration and database checks pass", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("healthy");
    expect(body.checks.database).toBe("connected");
    expect(body.checks.environment).toBe("valid");
  });
});
