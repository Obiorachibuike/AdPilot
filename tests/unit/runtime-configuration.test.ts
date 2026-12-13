import { afterEach, describe, expect, it } from "vitest";
import { validateEnvironment } from "@/server/env";
import { encryptSecret } from "@/server/security/crypto";
import { putMediaBuffer } from "@/server/services/storage";

const environmentKeys = [
  "NODE_ENV",
  "DATABASE_URL",
  "AUTH_SECRET",
  "ENCRYPTION_KEY",
  "NEXT_PUBLIC_APP_URL",
  "STORAGE_DRIVER",
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
  "S3_BUCKET",
  "S3_ACCESS_KEY_ID",
  "S3_SECRET_ACCESS_KEY",
  "S3_ENDPOINT",
  "S3_PUBLIC_BASE_URL"
] as const;

const previousValues = new Map<string, string | undefined>();

function setEnvironment(values: Record<string, string | undefined>): void {
  const mutableEnvironment = process.env as unknown as Record<
    string,
    string | undefined
  >;
  for (const key of environmentKeys) {
    if (!previousValues.has(key)) previousValues.set(key, process.env[key]);
    const value = values[key];
    if (value === undefined) delete mutableEnvironment[key];
    else mutableEnvironment[key] = value;
  }
}

afterEach(() => {
  const mutableEnvironment = process.env as unknown as Record<
    string,
    string | undefined
  >;
  for (const [key, value] of previousValues) {
    if (value === undefined) delete mutableEnvironment[key];
    else mutableEnvironment[key] = value;
  }
  previousValues.clear();
});

describe("production runtime configuration", () => {
  const productionEnvironment: Record<string, string> = {
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://runtime-user:runtime-password@db.example.test/adloom",
    AUTH_SECRET: "auth-secret-with-more-than-32-random-characters",
    ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    NEXT_PUBLIC_APP_URL: "https://app.example.test",
    STORAGE_DRIVER: "s3",
    S3_BUCKET: "creative-assets",
    S3_ACCESS_KEY_ID: "access-key-test-only",
    S3_SECRET_ACCESS_KEY: "secret-key-test-only"
  };

  it("accepts a complete production configuration without returning secret values", () => {
    const result = validateEnvironment(productionEnvironment);
    expect(result.valid).toBe(true);
    expect(result.issues).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("runtime-password");
    expect(JSON.stringify(result)).not.toContain("secret-key-test-only");
  });

  it("reports missing production secrets, app URL, and ephemeral storage", () => {
    const incomplete = {
      ...productionEnvironment,
      AUTH_SECRET: "",
      ENCRYPTION_KEY: "",
      NEXT_PUBLIC_APP_URL: "",
      STORAGE_DRIVER: "local"
    };
    const result = validateEnvironment(incomplete);
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.key)).toContain("AUTH_SECRET");
    expect(result.issues.map((issue) => issue.key)).toContain("ENCRYPTION_KEY");
    expect(result.issues.map((issue) => issue.key)).toContain(
      "NEXT_PUBLIC_APP_URL"
    );
    expect(result.issues.map((issue) => issue.key)).toContain("STORAGE_DRIVER");
  });

  it("requires safe HTTPS URLs for production S3 endpoints and public bases", () => {
    const result = validateEnvironment({
      ...productionEnvironment,
      S3_ENDPOINT: "http://storage.example.test",
      S3_PUBLIC_BASE_URL: "https://cdn.example.test/assets?token=private"
    });
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.key)).toContain("S3_ENDPOINT");
    expect(result.issues.map((issue) => issue.key)).toContain(
      "S3_PUBLIC_BASE_URL"
    );
    expect(JSON.stringify(result)).not.toContain("private");
  });

  it("rejects ephemeral local storage for production media writes", async () => {
    setEnvironment({
      NODE_ENV: "production",
      STORAGE_DRIVER: "local"
    });

    await expect(
      putMediaBuffer({
        organizationId: "org_test",
        fileName: "image.png",
        mimeType: "image/png",
        buffer: Buffer.from("verified-image-bytes")
      })
    ).rejects.toMatchObject({
      code: "STORAGE_CONFIGURATION_ERROR",
      statusCode: 503
    });
  });

  it("rejects insecure S3 endpoints before issuing production uploads", async () => {
    setEnvironment({
      NODE_ENV: "production",
      STORAGE_DRIVER: "s3",
      S3_BUCKET: "creative-assets",
      S3_ACCESS_KEY_ID: "access-key-test-only",
      S3_SECRET_ACCESS_KEY: "secret-key-test-only",
      S3_ENDPOINT: "http://storage.example.test"
    });

    await expect(
      putMediaBuffer({
        organizationId: "org_test",
        fileName: "image.png",
        mimeType: "image/png",
        buffer: Buffer.from("verified-image-bytes")
      })
    ).rejects.toMatchObject({
      code: "STORAGE_CONFIGURATION_ERROR",
      statusCode: 503
    });
  });

  it("does not silently fall back to local storage when cloud credentials are missing", async () => {
    setEnvironment({
      NODE_ENV: "production",
      STORAGE_DRIVER: "cloudinary",
      CLOUDINARY_CLOUD_NAME: undefined,
      CLOUDINARY_API_KEY: undefined,
      CLOUDINARY_API_SECRET: undefined
    });

    await expect(
      putMediaBuffer({
        organizationId: "org_test",
        fileName: "image.png",
        mimeType: "image/png",
        buffer: Buffer.from("verified-image-bytes")
      })
    ).rejects.toMatchObject({
      code: "STORAGE_CONFIGURATION_ERROR",
      statusCode: 503
    });
  });

  it("refuses to encrypt credentials with the development fallback in production", () => {
    setEnvironment({
      NODE_ENV: "production",
      ENCRYPTION_KEY: undefined
    });

    let thrown: unknown;
    try {
      encryptSecret("provider-token-test-only");
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      code: "ENCRYPTION_KEY_MISSING",
      statusCode: 503
    });
  });
});
