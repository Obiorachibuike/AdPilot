import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const notifications = await prisma.notification.findMany({
      where: { organizationId, channel: "IN_APP" },
      orderBy: { createdAt: "desc" },
      take: 40
    });
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const body = z
      .object({
        notificationId: z.string().optional(),
        markAllRead: z.boolean().optional()
      })
      .parse(await req.json());
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );

    if (body.markAllRead) {
      await prisma.notification.updateMany({
        where: { organizationId, isRead: false },
        data: { isRead: true, readAt: new Date() }
      });
    } else if (body.notificationId) {
      await prisma.notification.updateMany({
        where: { id: body.notificationId, organizationId },
        data: { isRead: true, readAt: new Date() }
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
