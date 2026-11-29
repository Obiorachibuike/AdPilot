import { NextResponse } from "next/server";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { loadMediaAssetBuffer } from "@/server/services/media";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const { asset, buffer } = await loadMediaAssetBuffer(id, organizationId);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, max-age=3600",
        "Accept-Ranges": "bytes"
      }
    });
  } catch (err) {
    return handleApiError(err);
  }
}
