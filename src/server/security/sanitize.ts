import { AppError } from "@/server/errors";

export function sanitizePlainText(input: string, maxLength = 5000): string {
  return input
    .replace(/\u0000/g, "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .trim()
    .slice(0, maxLength);
}

export function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function verifyCsrfOrigin(req: Request): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return;
  }

  const origin = req.headers.get("origin");
  if (!origin) {
    // Non-browser API / server-to-server or same-origin requests without Origin
    return;
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new AppError(403, "CSRF_INVALID_ORIGIN", "Malformed Origin header");
  }

  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    ?.toLowerCase();
  const host = req.headers.get("host")?.trim()?.toLowerCase();

  if (
    originHost === host ||
    originHost === forwardedHost ||
    originHost.startsWith("localhost:") ||
    originHost.startsWith("127.0.0.1:")
  ) {
    return;
  }

  throw new AppError(
    403,
    "CSRF_ORIGIN_MISMATCH",
    "Cross-origin state-changing request blocked by CSRF policy"
  );
}

export interface DetectedMediaFormat {
  mimeType: string;
  extension: string;
  mediaType: "IMAGE" | "VIDEO";
}

export function verifyUploadMagicBytes(
  buffer: Buffer,
  declaredName: string
): DetectedMediaFormat {
  if (buffer.length < 12) {
    throw new AppError(
      400,
      "EMPTY_OR_CORRUPT_FILE",
      "Uploaded file is empty or too small to be a valid media file"
    );
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    const ext = declaredName.toLowerCase().endsWith(".jpeg") ? "jpeg" : "jpg";
    return { mimeType: "image/jpeg", extension: ext, mediaType: "IMAGE" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png", mediaType: "IMAGE" };
  }

  // GIF: GIF87a or GIF89a
  const gifSig = buffer.subarray(0, 6).toString("ascii");
  if (gifSig === "GIF87a" || gifSig === "GIF89a") {
    return { mimeType: "image/gif", extension: "gif", mediaType: "IMAGE" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", extension: "webp", mediaType: "IMAGE" };
  }

  // MP4 / MOV ISO BMFF: ....ftyp
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "qt  " || declaredName.toLowerCase().endsWith(".mov")) {
      return {
        mimeType: "video/quicktime",
        extension: "mov",
        mediaType: "VIDEO"
      };
    }
    return { mimeType: "video/mp4", extension: "mp4", mediaType: "VIDEO" };
  }

  throw new AppError(
    400,
    "UNSUPPORTED_MEDIA_TYPE",
    "Unsupported or unverified file signature. Allowed formats: JPG, JPEG, PNG, WebP, GIF, MP4, MOV."
  );
}
