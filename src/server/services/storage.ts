import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface StoredObjectResult {
  driver: "local" | "cloudinary" | "s3";
  storageKey: string;
  publicUrl: string | null;
}

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), ".storage", "uploads");

function getStorageDriver(): "local" | "cloudinary" | "s3" {
  const configured = (process.env.STORAGE_DRIVER || "local").toLowerCase();
  if (
    configured === "cloudinary" &&
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ) {
    return "cloudinary";
  }
  if (
    configured === "s3" &&
    process.env.S3_BUCKET &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY
  ) {
    return "s3";
  }
  return "local";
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

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`,
      { method: "POST", body: form }
    );
    if (!res.ok) {
      throw new Error(`Cloudinary upload failed with HTTP ${res.status}`);
    }
    const json = (await res.json()) as { public_id: string; secure_url: string };
    return {
      driver: "cloudinary",
      storageKey: json.public_id,
      publicUrl: json.secure_url
    };
  }

  if (driver === "s3") {
    const bucket = process.env.S3_BUCKET!;
    const region = process.env.S3_REGION || "us-east-1";
    const accessKeyId = process.env.S3_ACCESS_KEY_ID!;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY!;
    const endpoint =
      process.env.S3_ENDPOINT || `https://${bucket}.s3.${region}.amazonaws.com`;
    const objectUrl = new URL(`${endpoint.replace(/\/$/, "")}/${key}`);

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

    const res = await fetch(objectUrl.toString(), {
      method: "PUT",
      headers: {
        "Content-Type": params.mimeType,
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        Authorization: authorization
      },
      body: new Uint8Array(params.buffer)
    });

    if (!res.ok) {
      throw new Error(`S3 upload failed with HTTP ${res.status}`);
    }

    const publicBase = process.env.S3_PUBLIC_BASE_URL;
    return {
      driver: "s3",
      storageKey: key,
      publicUrl: publicBase
        ? `${publicBase.replace(/\/$/, "")}/${key}`
        : objectUrl.toString()
    };
  }

  const targetPath = path.join(LOCAL_STORAGE_ROOT, key);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, params.buffer);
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
