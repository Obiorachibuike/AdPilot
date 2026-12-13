import fs from "node:fs";
import path from "node:path";

let loaded = false;

export function loadEnvFile(): void {
  if (loaded) return;
  loaded = true;
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

export function getEnv(key: string, fallback = ""): string {
  return process.env[key] ?? fallback;
}

export interface EnvValidationIssue {
  key: string;
  status: "missing" | "invalid";
  message: string;
  resolution: string;
}

export interface EnvValidationResult {
  valid: boolean;
  isProduction: boolean;
  issues: EnvValidationIssue[];
  warnings: EnvValidationIssue[];
}

export function validateEnvironment(
  environment: Readonly<Record<string, string | undefined>> = process.env
): EnvValidationResult {
  const read = (key: string): string => environment[key]?.trim() ?? "";
  const isProduction = read("NODE_ENV") === "production";
  const issues: EnvValidationIssue[] = [];
  const warnings: EnvValidationIssue[] = [];

  const dbUrl = read("DATABASE_URL");
  if (!dbUrl) {
    issues.push({
      key: "DATABASE_URL",
      status: "missing",
      message: "DATABASE_URL is not set.",
      resolution: "Set DATABASE_URL to a valid PostgreSQL connection string."
    });
  } else if (!/^postgres(?:ql)?:\/\//i.test(dbUrl)) {
    issues.push({
      key: "DATABASE_URL",
      status: "invalid",
      message: "DATABASE_URL does not appear to be a valid PostgreSQL URI.",
      resolution: "Use a postgresql:// or postgres:// connection string."
    });
  }

  const authSecret = read("AUTH_SECRET");
  if (!authSecret) {
    if (isProduction) {
      issues.push({
        key: "AUTH_SECRET",
        status: "missing",
        message: "AUTH_SECRET is required in production.",
        resolution: "Set AUTH_SECRET to a random string of at least 32 characters."
      });
    } else {
      warnings.push({
        key: "AUTH_SECRET",
        status: "missing",
        message: "AUTH_SECRET is not set; local development can use the fallback.",
        resolution: "Set AUTH_SECRET to a random string before deploying to production."
      });
    }
  } else if (isProduction && authSecret.length < 32) {
    issues.push({
      key: "AUTH_SECRET",
      status: "invalid",
      message: "AUTH_SECRET must be at least 32 characters in production.",
      resolution: "Generate a strong 32+ character secret for AUTH_SECRET."
    });
  }

  const encryptionKey = read("ENCRYPTION_KEY");
  if (!encryptionKey) {
    if (isProduction) {
      issues.push({
        key: "ENCRYPTION_KEY",
        status: "missing",
        message: "ENCRYPTION_KEY is required in production to protect stored credentials.",
        resolution:
          "Set ENCRYPTION_KEY to the same durable secret used to encrypt existing provider and OAuth credentials."
      });
    } else {
      warnings.push({
        key: "ENCRYPTION_KEY",
        status: "missing",
        message: "ENCRYPTION_KEY is not set; local development uses a non-production fallback.",
        resolution:
          "Set a stable ENCRYPTION_KEY before deploying or storing credentials outside local development."
      });
    }
  } else if (isProduction && encryptionKey.length < 32) {
    issues.push({
      key: "ENCRYPTION_KEY",
      status: "invalid",
      message: "ENCRYPTION_KEY must contain at least 32 characters in production.",
      resolution:
        "Provide a strong 32-byte secret. Keep the existing key unchanged unless stored credentials are re-encrypted."
    });
  }

  const appUrl = read("NEXT_PUBLIC_APP_URL");
  if (appUrl) {
    try {
      const parsed = new URL(appUrl);
      if (isProduction && parsed.protocol !== "https:") {
        throw new Error("Production app URL must use HTTPS.");
      }
    } catch {
      issues.push({
        key: "NEXT_PUBLIC_APP_URL",
        status: "invalid",
        message: "NEXT_PUBLIC_APP_URL must be a valid HTTPS URL in production.",
        resolution: "Set NEXT_PUBLIC_APP_URL to the public HTTPS application URL."
      });
    }
  } else if (isProduction) {
    issues.push({
      key: "NEXT_PUBLIC_APP_URL",
      status: "missing",
      message:
        "NEXT_PUBLIC_APP_URL is required in production for billing redirects and public URL construction.",
      resolution: "Set NEXT_PUBLIC_APP_URL to the public HTTPS application URL."
    });
  }

  const configuredStorageDriver = read("STORAGE_DRIVER").toLowerCase();
  const storageDriver = configuredStorageDriver || "local";
  const supportedStorageDrivers = ["local", "cloudinary", "s3"];

  if (!supportedStorageDrivers.includes(storageDriver)) {
    issues.push({
      key: "STORAGE_DRIVER",
      status: "invalid",
      message: "STORAGE_DRIVER must be one of: local, cloudinary, or s3.",
      resolution: "Choose a supported storage backend and configure its credentials."
    });
  } else if (isProduction && storageDriver === "local") {
    issues.push({
      key: "STORAGE_DRIVER",
      status: configuredStorageDriver ? "invalid" : "missing",
      message:
        "Persistent media storage is required in production; local uploads are ephemeral on Vercel and are not shared with workers.",
      resolution:
        "Configure STORAGE_DRIVER=cloudinary or STORAGE_DRIVER=s3 and set the corresponding credentials."
    });
  }

  if (storageDriver === "cloudinary") {
    for (const key of [
      "CLOUDINARY_CLOUD_NAME",
      "CLOUDINARY_API_KEY",
      "CLOUDINARY_API_SECRET"
    ]) {
      if (!read(key)) {
        issues.push({
          key,
          status: "missing",
          message: `${key} is required when STORAGE_DRIVER=cloudinary.`,
          resolution: `Set ${key} in your environment variables.`
        });
      }
    }
  } else if (storageDriver === "s3") {
    for (const key of ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
      if (!read(key)) {
        issues.push({
          key,
          status: "missing",
          message: `${key} is required when STORAGE_DRIVER=s3.`,
          resolution: `Set ${key} in your environment variables.`
        });
      }
    }

    for (const key of ["S3_ENDPOINT", "S3_PUBLIC_BASE_URL"]) {
      const value = read(key);
      if (!value) continue;

      try {
        const parsed = new URL(value);
        if (
          !["http:", "https:"].includes(parsed.protocol) ||
          !parsed.hostname ||
          parsed.username ||
          parsed.password ||
          parsed.search ||
          parsed.hash ||
          (isProduction && parsed.protocol !== "https:")
        ) {
          throw new Error("Invalid S3 URL configuration");
        }
      } catch {
        issues.push({
          key,
          status: "invalid",
          message: `${key} must be a valid HTTP(S) URL without credentials, query, or fragment; production requires HTTPS.`,
          resolution: `Set ${key} to a supported storage URL. Production URLs must use HTTPS.`
        });
      }
    }
  }

  return {
    valid: issues.length === 0,
    isProduction,
    issues,
    warnings
  };
}
