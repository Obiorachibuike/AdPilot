import crypto from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp, { type OverlayOptions } from "sharp";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import {
  escapeXml,
  sanitizePlainText,
  verifyUploadMagicBytes
} from "@/server/security/sanitize";
import {
  putMediaBuffer,
  readLocalMediaBuffer
} from "@/server/services/storage";
import type { Prisma } from "@prisma/client";

const execFileAsync = promisify(execFile);

export const ASPECT_DIMENSIONS: Record<
  string,
  { width: number; height: number }
> = {
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "2:3": { width: 1000, height: 1500 }
};

function computeAspectLabel(width?: number | null, height?: number | null): string {
  if (!width || !height) return "1:1";
  const ratio = width / height;
  if (Math.abs(ratio - 1) < 0.06) return "1:1";
  if (Math.abs(ratio - 0.8) < 0.06) return "4:5";
  if (Math.abs(ratio - 9 / 16) < 0.06) return "9:16";
  if (Math.abs(ratio - 16 / 9) < 0.08) return "16:9";
  if (Math.abs(ratio - 2 / 3) < 0.06) return "2:3";
  return `${width}:${height}`;
}

async function probeVideoMetadata(buffer: Buffer, ext: string): Promise<{
  width: number;
  height: number;
  durationSeconds: number;
}> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "adpilot-probe-"));
  const inputPath = path.join(tmpDir, `input.${ext}`);
  try {
    await fs.writeFile(inputPath, buffer);
    let stderr = "";
    try {
      await execFileAsync(ffmpegInstaller.path, ["-i", inputPath]);
    } catch (err) {
      stderr = String((err as { stderr?: string }).stderr || "");
    }
    const dimMatch = stderr.match(/,\s*(\d{2,5})x(\d{2,5})[\s,]/);
    const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    const width = dimMatch ? Number(dimMatch[1]) : 1080;
    const height = dimMatch ? Number(dimMatch[2]) : 1920;
    const durationSeconds = durMatch
      ? Number(durMatch[1]) * 3600 +
        Number(durMatch[2]) * 60 +
        Number(durMatch[3])
      : 5;
    return { width, height, durationSeconds };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

export async function ingestUploadedMedia(params: {
  organizationId: string;
  uploadedById?: string | null;
  workspaceId?: string | null;
  clientId?: string | null;
  brandId?: string | null;
  generationJobId?: string | null;
  originalFileName: string;
  buffer: Buffer;
  parentAssetId?: string | null;
  isOriginal?: boolean;
  variantLabel?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const maxBytes = 150 * 1024 * 1024;
  if (params.buffer.length > maxBytes) {
    throw new AppError(
      413,
      "FILE_TOO_LARGE",
      "Uploaded file exceeds the 150 MB maximum upload size"
    );
  }

  const detected = verifyUploadMagicBytes(
    params.buffer,
    params.originalFileName
  );

  const sub = await prisma.subscription.findUnique({
    where: { organizationId: params.organizationId },
    include: { plan: true }
  });

  if (sub) {
    const limitBytes = BigInt(sub.plan.storageLimitMb) * BigInt(1024 * 1024);
    if (sub.storageBytesUsed + BigInt(params.buffer.length) > limitBytes) {
      throw new AppError(
        402,
        "STORAGE_LIMIT_REACHED",
        `Organization storage limit (${sub.plan.storageLimitMb} MB on ${sub.plan.name} plan) reached. Upgrade your plan in Billing.`
      );
    }
  }

  let width: number | null = null;
  let height: number | null = null;
  let durationSeconds: number | null = null;

  if (detected.mediaType === "IMAGE") {
    const meta = await sharp(params.buffer).metadata();
    width = meta.width ?? null;
    height = meta.height ?? null;
  } else {
    const probed = await probeVideoMetadata(params.buffer, detected.extension);
    width = probed.width;
    height = probed.height;
    durationSeconds = probed.durationSeconds;
  }

  const checksumSha256 = crypto
    .createHash("sha256")
    .update(params.buffer)
    .digest("hex");

  const stored = await putMediaBuffer({
    organizationId: params.organizationId,
    fileName: params.originalFileName,
    mimeType: detected.mimeType,
    buffer: params.buffer
  });

  const placeholderId = crypto.randomUUID().replace(/-/g, "").slice(0, 24);
  const resolvedUrl = stored.publicUrl || `/api/media/${placeholderId}/file`;

  const asset = await prisma.mediaAsset.create({
    data: {
      id: placeholderId,
      organizationId: params.organizationId,
      generationJobId: params.generationJobId ?? null,
      workspaceId: params.workspaceId ?? null,
      clientId: params.clientId ?? null,
      brandId: params.brandId ?? null,
      uploadedById: params.uploadedById ?? null,
      parentAssetId: params.parentAssetId ?? null,
      fileName: path.basename(stored.storageKey),
      originalFileName: sanitizePlainText(params.originalFileName, 200),
      mimeType: detected.mimeType,
      mediaType: detected.mediaType,
      extension: detected.extension,
      sizeBytes: params.buffer.length,
      width,
      height,
      durationSeconds,
      aspectRatio: computeAspectLabel(width, height),
      storageDriver: stored.driver,
      storageKey: stored.storageKey,
      url: resolvedUrl,
      checksumSha256,
      isOriginal: params.isOriginal ?? true,
      variantLabel: params.variantLabel ?? null,
      processingStatus: "READY",
      metadata: (params.metadata ?? undefined) as
        | Prisma.InputJsonValue
        | undefined
    }
  });

  if (sub) {
    await prisma.$transaction([
      prisma.subscription.update({
        where: { id: sub.id },
        data: {
          storageBytesUsed: { increment: BigInt(params.buffer.length) }
        }
      }),
      prisma.usageRecord.create({
        data: {
          organizationId: params.organizationId,
          subscriptionId: sub.id,
          userId: params.uploadedById ?? null,
          category: "STORAGE",
          quantity: Math.max(1, Math.ceil(params.buffer.length / 1024)),
          unit: "KB",
          creditsCharged: 0
        }
      })
    ]);
  }

  return asset;
}

export async function loadMediaAssetBuffer(
  mediaAssetId: string,
  organizationId: string
): Promise<{
  asset: Awaited<ReturnType<typeof prisma.mediaAsset.findFirstOrThrow>>;
  buffer: Buffer;
}> {
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: mediaAssetId, organizationId }
  });
  if (!asset) {
    throw new AppError(404, "MEDIA_NOT_FOUND", "Media asset not found");
  }

  if (asset.storageDriver === "local") {
    const buffer = await readLocalMediaBuffer(asset.storageKey);
    return { asset, buffer };
  }

  const res = await fetch(asset.url);
  if (!res.ok) {
    throw new AppError(
      502,
      "STORAGE_READ_FAILED",
      "Unable to retrieve media from remote object storage"
    );
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { asset, buffer };
}

export async function transformImageWithSharp(params: {
  organizationId: string;
  userId?: string | null;
  sourceAssetId: string;
  aspectRatio?: "1:1" | "4:5" | "9:16" | "16:9" | "2:3";
  width?: number;
  height?: number;
  headlineOverlay?: string;
  ctaOverlay?: string;
  brandColor?: string;
  logoAssetId?: string | null;
  variantLabel?: string;
}) {
  const { asset: source, buffer: sourceBuf } = await loadMediaAssetBuffer(
    params.sourceAssetId,
    params.organizationId
  );

  if (source.mediaType !== "IMAGE") {
    throw new AppError(
      400,
      "INVALID_MEDIA_TYPE",
      "Sharp image transform requires an IMAGE asset"
    );
  }

  const ratioDims = params.aspectRatio
    ? ASPECT_DIMENSIONS[params.aspectRatio]
    : undefined;
  const targetWidth = params.width ?? ratioDims?.width ?? source.width ?? 1080;
  const targetHeight =
    params.height ?? ratioDims?.height ?? source.height ?? 1080;
  const brandHex = /^#[0-9a-fA-F]{6}$/.test(params.brandColor || "")
    ? params.brandColor!
    : "#10B981";

  let pipeline = sharp(sourceBuf).resize(targetWidth, targetHeight, {
    fit: "cover",
    position: "centre"
  });

  const composites: OverlayOptions[] = [];

  if (params.headlineOverlay || params.ctaOverlay) {
    const headline = escapeXml(
      sanitizePlainText(params.headlineOverlay || "", 90)
    );
    const cta = escapeXml(sanitizePlainText(params.ctaOverlay || "", 32));
    const bannerHeight = Math.round(targetHeight * 0.28);
    const fontSize = Math.max(24, Math.round(targetWidth * 0.042));
    const ctaSize = Math.max(18, Math.round(targetWidth * 0.026));

    const overlaySvg = Buffer.from(
      `<svg width="${targetWidth}" height="${bannerHeight}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#090B0E" stop-opacity="0.0"/>
            <stop offset="35%" stop-color="#090B0E" stop-opacity="0.82"/>
            <stop offset="100%" stop-color="#090B0E" stop-opacity="0.96"/>
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="${targetWidth}" height="${bannerHeight}" fill="url(#fade)"/>
        <rect x="48" y="${Math.round(bannerHeight * 0.34)}" width="6" height="${Math.round(bannerHeight * 0.48)}" rx="3" fill="${brandHex}"/>
        ${
          headline
            ? `<text x="72" y="${Math.round(bannerHeight * 0.54)}" fill="#F8FAFC" font-family="sans-serif" font-size="${fontSize}" font-weight="700">${headline}</text>`
            : ""
        }
        ${
          cta
            ? `<rect x="72" y="${Math.round(bannerHeight * 0.66)}" width="${Math.max(180, cta.length * (ctaSize * 0.72) + 48)}" height="${ctaSize * 2}" rx="10" fill="${brandHex}"/>
               <text x="96" y="${Math.round(bannerHeight * 0.66 + ctaSize * 1.35)}" fill="#052E16" font-family="sans-serif" font-size="${ctaSize}" font-weight="700">${cta}</text>`
            : ""
        }
      </svg>`
    );

    composites.push({
      input: overlaySvg,
      top: targetHeight - bannerHeight,
      left: 0
    });
  }

  if (params.logoAssetId) {
    const { buffer: logoBuf } = await loadMediaAssetBuffer(
      params.logoAssetId,
      params.organizationId
    );
    const resizedLogo = await sharp(logoBuf)
      .resize(Math.round(targetWidth * 0.14), Math.round(targetWidth * 0.14), {
        fit: "inside"
      })
      .png()
      .toBuffer();
    composites.push({
      input: resizedLogo,
      top: 36,
      left: 36
    });
  }

  if (composites.length > 0) {
    pipeline = pipeline.composite(composites);
  }

  const outputBuffer = await pipeline.png({ quality: 92 }).toBuffer();

  return ingestUploadedMedia({
    organizationId: params.organizationId,
    uploadedById: params.userId ?? null,
    brandId: source.brandId,
    clientId: source.clientId,
    workspaceId: source.workspaceId,
    originalFileName: `${path.parse(source.originalFileName).name}-${params.aspectRatio?.replace(":", "x") || `${targetWidth}x${targetHeight}`}.png`,
    buffer: outputBuffer,
    parentAssetId: source.id,
    isOriginal: false,
    variantLabel:
      params.variantLabel ||
      `Adapted ${params.aspectRatio || `${targetWidth}x${targetHeight}`}`,
    metadata: {
      sourceAssetId: source.id,
      operation: "sharp-transform",
      targetWidth,
      targetHeight
    }
  });
}

export async function renderStudioAdvertisementImage(params: {
  organizationId: string;
  userId?: string | null;
  brandId?: string | null;
  generationJobId?: string | null;
  templateType:
    | "PRODUCT_SHOWCASE"
    | "PROMO_DISCOUNT"
    | "SOCIAL_BANNER"
    | "LIFESTYLE_CARD"
    | "BRAND_AWARENESS";
  aspectRatio: "1:1" | "4:5" | "9:16" | "16:9";
  brandName: string;
  headline: string;
  subheadline: string;
  cta: string;
  primaryColor?: string;
  secondaryColor?: string;
  productImageAssetId?: string | null;
}) {
  if (params.generationJobId) {
    const existingAsset = await prisma.mediaAsset.findFirst({
      where: {
        generationJobId: params.generationJobId,
        organizationId: params.organizationId
      }
    });
    if (existingAsset) return existingAsset;
  }

  const dims = ASPECT_DIMENSIONS[params.aspectRatio] ?? ASPECT_DIMENSIONS["1:1"];
  const primary = /^#[0-9a-fA-F]{6}$/.test(params.primaryColor || "")
    ? params.primaryColor!
    : "#10B981";
  const secondary = /^#[0-9a-fA-F]{6}$/.test(params.secondaryColor || "")
    ? params.secondaryColor!
    : "#0B0F17";

  const brandLabel = escapeXml(sanitizePlainText(params.brandName, 40).toUpperCase());
  const headText = sanitizePlainText(params.headline, 96);
  const subText = sanitizePlainText(params.subheadline, 160);
  const ctaText = escapeXml(sanitizePlainText(params.cta, 28));

  const words = headText.split(/\s+/);
  const line1 = escapeXml(words.slice(0, 5).join(" "));
  const line2 = escapeXml(words.slice(5, 11).join(" "));
  const subLine1 = escapeXml(subText.slice(0, 58));
  const subLine2 = escapeXml(subText.slice(58, 118));

  const w = dims.width;
  const h = dims.height;
  const titleSize = Math.round(w * 0.056);
  const subSize = Math.round(w * 0.028);

  const svg = Buffer.from(
    `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${w}" height="${h}" fill="${secondary}"/>
      <circle cx="${Math.round(w * 0.86)}" cy="${Math.round(h * 0.14)}" r="${Math.round(w * 0.34)}" fill="${primary}" fill-opacity="0.14"/>
      <rect x="64" y="64" width="${w - 128}" height="${h - 128}" rx="28" fill="#111827" fill-opacity="0.72" stroke="${primary}" stroke-opacity="0.32" stroke-width="2"/>
      <rect x="108" y="116" width="14" height="14" rx="7" fill="${primary}"/>
      <text x="136" y="130" fill="${primary}" font-family="sans-serif" font-size="${Math.round(w * 0.022)}" font-weight="700" letter-spacing="2">${brandLabel}</text>
      <text x="108" y="${Math.round(h * 0.36)}" fill="#F8FAFC" font-family="sans-serif" font-size="${titleSize}" font-weight="800">${line1}</text>
      ${
        line2
          ? `<text x="108" y="${Math.round(h * 0.36 + titleSize * 1.22)}" fill="#F8FAFC" font-family="sans-serif" font-size="${titleSize}" font-weight="800">${line2}</text>`
          : ""
      }
      <text x="108" y="${Math.round(h * 0.56)}" fill="#CBD5E1" font-family="sans-serif" font-size="${subSize}" font-weight="500">${subLine1}</text>
      ${
        subLine2
          ? `<text x="108" y="${Math.round(h * 0.56 + subSize * 1.45)}" fill="#CBD5E1" font-family="sans-serif" font-size="${subSize}" font-weight="500">${subLine2}</text>`
          : ""
      }
      <rect x="108" y="${Math.round(h * 0.76)}" width="${Math.max(260, ctaText.length * 22 + 90)}" height="78" rx="16" fill="${primary}"/>
      <text x="150" y="${Math.round(h * 0.76 + 50)}" fill="#042F2E" font-family="sans-serif" font-size="${Math.round(w * 0.028)}" font-weight="800">${ctaText} →</text>
    </svg>`
  );

  let base = sharp(svg);

  if (params.productImageAssetId) {
    const { buffer: prodBuf } = await loadMediaAssetBuffer(
      params.productImageAssetId,
      params.organizationId
    );
    const boxSize = Math.round(Math.min(w, h) * 0.32);
    const inset = await sharp(prodBuf)
      .resize(boxSize, boxSize, { fit: "cover" })
      .png()
      .toBuffer();
    base = base.composite([
      {
        input: inset,
        left: w - boxSize - 112,
        top: h - boxSize - 112
      }
    ]);
  }

  const pngBuffer = await base.png().toBuffer();

  return ingestUploadedMedia({
    organizationId: params.organizationId,
    uploadedById: params.userId ?? null,
    brandId: params.brandId ?? null,
    generationJobId: params.generationJobId ?? null,
    originalFileName: `creative-${params.templateType.toLowerCase()}-${params.aspectRatio.replace(":", "x")}.png`,
    buffer: pngBuffer,
    isOriginal: true,
    variantLabel: `${params.templateType} (${params.aspectRatio})`,
    metadata: {
      generatedBy: "CreativeStudio",
      templateType: params.templateType,
      aspectRatio: params.aspectRatio
    }
  });
}

export async function processVideoWithFfmpeg(params: {
  organizationId: string;
  userId?: string | null;
  sourceAssetId: string;
  startSeconds?: number;
  durationSeconds?: number;
  aspectRatio?: "9:16" | "1:1" | "16:9";
  variantLabel?: string;
}) {
  const { asset: source, buffer: sourceBuf } = await loadMediaAssetBuffer(
    params.sourceAssetId,
    params.organizationId
  );

  if (source.mediaType !== "VIDEO") {
    throw new AppError(
      400,
      "INVALID_MEDIA_TYPE",
      "FFmpeg video processing requires a VIDEO asset"
    );
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "adpilot-video-"));
  const inputPath = path.join(tmpDir, `input.${source.extension}`);
  const outputPath = path.join(tmpDir, "output.mp4");

  try {
    await fs.writeFile(inputPath, sourceBuf);
    const dims = params.aspectRatio
      ? ASPECT_DIMENSIONS[params.aspectRatio]
      : { width: source.width || 1080, height: source.height || 1920 };

    // Ensure even dimensions for yuv420p H.264
    const targetW = Math.min(1080, Math.floor(dims.width / 2) * 2);
    const targetH = Math.min(1920, Math.floor(dims.height / 2) * 2);

    const args: string[] = ["-y"];
    if (params.startSeconds && params.startSeconds > 0) {
      args.push("-ss", String(params.startSeconds));
    }
    args.push("-i", inputPath);
    if (params.durationSeconds && params.durationSeconds > 0) {
      args.push("-t", String(params.durationSeconds));
    }

    const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black`;
    args.push(
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outputPath
    );

    await execFileAsync(ffmpegInstaller.path, args, { timeout: 90_000 });
    const outBuffer = await fs.readFile(outputPath);

    return ingestUploadedMedia({
      organizationId: params.organizationId,
      uploadedById: params.userId ?? null,
      brandId: source.brandId,
      clientId: source.clientId,
      workspaceId: source.workspaceId,
      originalFileName: `${path.parse(source.originalFileName).name}-${(params.aspectRatio || "edited").replace(":", "x")}.mp4`,
      buffer: outBuffer,
      parentAssetId: source.id,
      isOriginal: false,
      variantLabel:
        params.variantLabel || `Video ${params.aspectRatio || "Trimmed"}`,
      metadata: {
        sourceAssetId: source.id,
        operation: "ffmpeg-transcode",
        aspectRatio: params.aspectRatio ?? source.aspectRatio
      }
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

export async function renderStoryboardVideoWithFfmpeg(params: {
  organizationId: string;
  userId?: string | null;
  brandId?: string | null;
  brandName: string;
  primaryColor?: string;
  aspectRatio?: "9:16" | "1:1" | "16:9";
  scenes: Array<{ headline: string; subtext: string; durationSec?: number }>;
}) {
  const ratio = params.aspectRatio || "9:16";
  const dims =
    ratio === "16:9"
      ? { width: 960, height: 540 }
      : ratio === "1:1"
        ? { width: 720, height: 720 }
        : { width: 540, height: 960 };

  const primary = /^#[0-9a-fA-F]{6}$/.test(params.primaryColor || "")
    ? params.primaryColor!
    : "#10B981";

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "adpilot-story-"));
  try {
    const scenes = params.scenes.slice(0, 5);
    if (scenes.length === 0) {
      throw new AppError(400, "EMPTY_STORYBOARD", "At least one scene is required");
    }

    const concatLines: string[] = [];
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const framePath = path.join(tmpDir, `scene-${i}.png`);
      const svg = Buffer.from(
        `<svg width="${dims.width}" height="${dims.height}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${dims.width}" height="${dims.height}" fill="#0B0F17"/>
          <rect x="32" y="32" width="${dims.width - 64}" height="${dims.height - 64}" rx="20" fill="#111827" stroke="${primary}" stroke-opacity="0.45" stroke-width="2"/>
          <text x="64" y="88" fill="${primary}" font-family="sans-serif" font-size="18" font-weight="700">${escapeXml(params.brandName.toUpperCase())}</text>
          <text x="64" y="${Math.round(dims.height * 0.44)}" fill="#F8FAFC" font-family="sans-serif" font-size="30" font-weight="800">${escapeXml(sanitizePlainText(s.headline, 42))}</text>
          <text x="64" y="${Math.round(dims.height * 0.56)}" fill="#94A3B8" font-family="sans-serif" font-size="20" font-weight="500">${escapeXml(sanitizePlainText(s.subtext, 56))}</text>
        </svg>`
      );
      const png = await sharp(svg).png().toBuffer();
      await fs.writeFile(framePath, png);
      const dur = Math.min(6, Math.max(1, s.durationSec ?? 2));
      concatLines.push(`file '${framePath}'`);
      concatLines.push(`duration ${dur}`);
      if (i === scenes.length - 1) {
        concatLines.push(`file '${framePath}'`);
      }
    }

    const listPath = path.join(tmpDir, "scenes.txt");
    const outputPath = path.join(tmpDir, "promo.mp4");
    await fs.writeFile(listPath, concatLines.join("\n"));

    await execFileAsync(
      ffmpegInstaller.path,
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        listPath,
        "-vf",
        "fps=24,format=yuv420p",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-movflags",
        "+faststart",
        outputPath
      ],
      { timeout: 90_000 }
    );

    const mp4Buffer = await fs.readFile(outputPath);
    return ingestUploadedMedia({
      organizationId: params.organizationId,
      uploadedById: params.userId ?? null,
      brandId: params.brandId ?? null,
      originalFileName: `storyboard-promo-${ratio.replace(":", "x")}.mp4`,
      buffer: mp4Buffer,
      isOriginal: true,
      variantLabel: `Storyboard Video (${ratio})`,
      metadata: {
        generatedBy: "StoryboardVideoEngine",
        scenesCount: scenes.length,
        aspectRatio: ratio
      }
    });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
