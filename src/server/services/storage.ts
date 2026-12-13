import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/server/errors";

export interface StoredObjectResult {
  driver: "local" | "cloudinary" | "s3";
  storageKey: string;
  publicUrl: string | null;
}

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), ".storage", "uploads");

type StorageDriver = "local" | "cloudinary" | "s3";
type S3UrlSetting = "S3_ENDPOINT" | "S3_PUBLIC_BASE_URL";

function assertS3UrlSetting(key: S3UrlSetting): void {
  const value = process.env[key]?.trim();
  if (!value) return;

  try {
    const parsed = new URL(value);
    const validProtocol = parsed.protocol === "https:" || parsed.protocol === "http:";
    const valid =
      validProtocol &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash &&
      (process.env.NODE_ENV !== "production" || parsed.protocol === "https:");
    if (valid) return;
  } catch {
    // Return the same safe configuration error for malformed values.
  }

  throw new AppError({
    statusCode: 503,
    code: "STORAGE_CONFIGURATION_ERROR",
    message: "Media uploads are unavailable because S3 URL configuration is invalid.",
    resolution: `Set ${key} to a valid HTTP(S) storage URL without credentials, query, or fragment. Production URLs must use HTTPS.`,
    details: { setting: key }
  });
}

function getStorageDriver(): StorageDriver {
  const configured = (process.env.STORAGE_DRIVER || "local").trim().toLowerCase();
  if (configured !== "local" && configured !== "cloudinary" && configured !== "s3") {
    throw new AppError({
      statusCode: 503,
      code: "STORAGE_CONFIGURATION_ERROR",
      message: "Media uploads are unavailable because the configured storage driver is unsupported.",
      resolution: "Choose STORAGE_DRIVER=cloudinary or STORAGE_DRIVER=s3 for production, or local for development."
    });
  }

  if (configured === "local") {
    if (process.env.NODE_ENV === "production") {
      throw new AppError({
        statusCode: 503,
        code: "STORAGE_CONFIGURATION_ERROR",
        message: "Media uploads are unavailable because local storage is ephemeral in production.",
        resolution: "Configure persistent Cloudinary or S3-compatible storage before accepting media uploads."
      });
    }
    return "local";
  }

  const requiredKeys =
    configured === "cloudinary"
      ? ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]
      : ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
  const missingKeys = requiredKeys.filter((key) => !process.env[key]?.trim());

  if (missingKeys.length > 0) {
    throw new AppError({
      statusCode: 503,
      code: "STORAGE_CONFIGURATION_ERROR",
      message: `Media uploads are unavailable because ${configured} storage is missing required configuration.`,
      resolution: `Configure the required ${configured} storage variables and retry the upload.`,
      details: { driver: configured, missingKeys }
    });
  }

  if (configured === "s3") {
    assertS3UrlSetting("S3_ENDPOINT");
    assertS3UrlSetting("S3_PUBLIC_BASE_URL");
  }

  return configured;
}

function storageProviderFailure(provider: StorageDriver, cause: unknown): AppError {
  return new AppError({
    statusCode: 502,
    code: "MEDIA_STORAGE_FAILED",
    message: "The media file could not be persisted to the configured storage provider.",
    resolution: "Check provider availability, credentials, permissions, and storage quota, then retry the upload.",
    provider,
    cause
  });
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

export async function putMediaBuffer(params: {
  organizationId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<StoredObjectResult> {
  const driver = getStorageDriver();
  const safeBase = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `${params.organizationId}/${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeBase}`;

  if (driver === "cloudinary") {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME!;
    const apiKey = process.env.CLOUDINARY_API_KEY!;
    const apiSecret = process.env.CLOUDINARY_API_SECRET!;
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = `adpilot/${params.organizationId}`;
    const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash("sha1").update(toSign).digest("hex");

    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(params.buffer)], { type: params.mimeType }),
      safeBase
    );
    form.append("api_key", apiKey);
    form.append("timestamp", timestamp);
    form.append("folder", folder);
    form.append("signature", signature);

    let res: Response;
    try {
      res = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
        {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(30_000)
        }
      );
    } catch (error) {
      throw storageProviderFailure("cloudinary", error);
    }
    if (!res.ok) {
      throw storageProviderFailure(
        "cloudinary",
        new Error(`Provider returned HTTP ${res.status}`)
      );
    }

    let result: unknown;
    try {
      result = await res.json();
    } catch (error) {
      throw storageProviderFailure("cloudinary", error);
    }
    if (
      typeof result !== "object" ||
      result === null ||
      typeof (result as Record<string, unknown>).public_id !== "string" ||
      typeof (result as Record<string, unknown>).secure_url !== "string"
    ) {
      throw storageProviderFailure(
        "cloudinary",
        new Error("Provider returned an invalid upload result")
      );
    }

    const json = result as { public_id: string; secure_url: string };
    let publicUrl: URL;
    try {
      publicUrl = new URL(json.secure_url);
    } catch (error) {
      throw storageProviderFailure("cloudinary", error);
    }
    if (publicUrl.protocol !== "https:") {
      throw storageProviderFailure(
        "cloudinary",
        new Error("Provider returned a non-HTTPS media URL")
      );
    }

    return {
      driver: "cloudinary",
      storageKey: json.public_id,
      publicUrl: publicUrl.toString()
    };
  }

  if (driver === "s3") {
    const bucket = process.env.S3_BUCKET!;
    const region = process.env.S3_REGION || "us-east-1";
    const accessKeyId = process.env.S3_ACCESS_KEY_ID!;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!;
    const endpoint =
      process.env.S3_ENDPOINT?.trim() ||
      `https://${bucket}.s3.${region}.amazonaws.com`;
    let objectUrl: URL;
    try {
      objectUrl = new URL(`${endpoint.replace(/\/$/, "")}/${key}`);
    } catch (error) {
      throw new AppError({
        statusCode: 503,
        code: "STORAGE_CONFIGURATION_ERROR",
        message: "Media uploads are unavailable because the S3 endpoint URL is invalid.",
        resolution: "Set S3_ENDPOINT to a valid storage endpoint or leave it blank to use AWS S3.",
        cause: error
      });
    }
    if (process.env.NODE_ENV === "production" && objectUrl.protocol !== "https:") {
      throw new AppError({
        statusCode: 503,
        code: "STORAGE_CONFIGURATION_ERROR",
        message: "Media uploads are unavailable because production S3 storage must use HTTPS.",
        resolution: "Configure an HTTPS S3-compatible endpoint."
      });
    }

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = crypto
      .createHash("sha256")
      .update(params.buffer)
      .digest("hex");

    const canonicalHeaders =
      `content-type:${params.mimeType}\n` +
      `host:${objectUrl.host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = [
      "PUT",
      objectUrl.pathname,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash
    ].join("\n");

    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      crypto.createHash("sha256").update(canonicalRequest).digest("hex")
    ].join("\n");

    const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = crypto
      .createHmac("sha256", kSigning)
      .update(stringToSign)
      .digest("hex");

    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    let res: Response;
    try {
      res = await fetch(objectUrl.toString(), {
        method: "PUT",
        headers: {
          "Content-Type": params.mimeType,
          "x-amz-content-sha256": payloadHash,
          "x-amz-date": amzDate,
          Authorization: authorization
        },
        body: new Uint8Array(params.buffer),
        signal: AbortSignal.timeout(30_000)
      });
    } catch (error) {
      throw storageProviderFailure("s3", error);
    }

    if (!res.ok) {
      throw storageProviderFailure(
        "s3",
        new Error(`Provider returned HTTP ${res.status}`)
      );
    }

    const publicBase = process.env.S3_PUBLIC_BASE_URL?.trim();
    return {
      driver: "s3",
      storageKey: key,
      publicUrl: publicBase
        ? `${publicBase.replace(/\/$/, "")}/${key}`
        : objectUrl.toString()
    };
  }

  const targetPath = path.join(LOCAL_STORAGE_ROOT, key);
  try {
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, params.buffer, { flag: "wx" });
  } catch (error) {
    throw storageProviderFailure("local", error);
  }
  return {
    driver: "local",
    storageKey: key,
    publicUrl: null
  };
}

export async function readLocalMediaBuffer(storageKey: string): Promise<Buffer> {
  const resolved = path.resolve(LOCAL_STORAGE_ROOT, storageKey);
  if (!resolved.startsWith(LOCAL_STORAGE_ROOT + path.sep)) {
    throw new Error("Invalid storage key path");
  }
  return fs.readFile(resolved);
}
