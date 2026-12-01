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

export function validateEnvironment(): EnvValidationResult {
  const isProduction = process.env.NODE_ENV === "production";
  const issues: EnvValidationIssue[] = [];
  const warnings: EnvValidationIssue[] = [];

  const dbUrl = getEnv("DATABASE_URL");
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

  const authSecret = getEnv("AUTH_SECRET");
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
        message: "AUTH_SECRET is not set; using development fallback.",
        resolution: "Set AUTH_SECRET in .env before deploying to production."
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

  const appUrl = getEnv("NEXT_PUBLIC_APP_URL");
  if (appUrl) {
    try {
      new URL(appUrl);
    } catch {
      issues.push({
        key: "NEXT_PUBLIC_APP_URL",
        status: "invalid",
        message: "NEXT_PUBLIC_APP_URL is not a valid URL.",
        resolution: "Set NEXT_PUBLIC_APP_URL to a valid http(s) URL."
      });
    }
  } else if (isProduction) {
    warnings.push({
      key: "NEXT_PUBLIC_APP_URL",
      status: "missing",
      message: "NEXT_PUBLIC_APP_URL is not set in production.",
      resolution: "Set NEXT_PUBLIC_APP_URL to your deployed application URL."
    });
  }

  const storageDriver = getEnv("STORAGE_DRIVER", "local");
  if (storageDriver === "cloudinary") {
    for (const key of ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
      if (!getEnv(key)) {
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
      if (!getEnv(key)) {
        issues.push({
          key,
          status: "missing",
          message: `${key} is required when STORAGE_DRIVER=s3.`,
          resolution: `Set ${key} in your environment variables.`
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
