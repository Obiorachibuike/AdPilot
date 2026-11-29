import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { ingestUploadedMedia } from "@/server/services/media";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const url = new URL(req.url);
    const mediaType = url.searchParams.get("mediaType");

    const assets = await prisma.mediaAsset.findMany({
      where: {
        organizationId,
        ...(mediaType === "IMAGE" || mediaType === "VIDEO" ? { mediaType } : {})
      },
      orderBy: { createdAt: "desc" },
      take: 80
    });
    return NextResponse.json({ assets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const formData = await req.formData();
    const files = formData.getAll("files");
    const singleFile = formData.get("file");
    const brandId = (formData.get("brandId") as string | null) || null;
    const clientId = (formData.get("clientId") as string | null) || null;

    const uploadTargets: File[] = [];
    for (const item of files) {
      if (item instanceof File) uploadTargets.push(item);
    }
    if (singleFile instanceof File && uploadTargets.length === 0) {
      uploadTargets.push(singleFile);
    }

    if (uploadTargets.length === 0) {
      throw new AppError(400, "NO_FILES_UPLOADED", "Provide at least one media file");
    }

    const uploaded = [];
    for (const file of uploadTargets) {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const asset = await ingestUploadedMedia({
        organizationId,
        uploadedById: auth.user.id,
        brandId,
        clientId,
        originalFileName: file.name || "uploaded-media",
        buffer,
        isOriginal: true
      });
      uploaded.push(asset);
    }

    return NextResponse.json({ assets: uploaded }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
