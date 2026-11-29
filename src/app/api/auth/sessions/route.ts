import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import {
  requireAuth,
  revokeAllUserSessions,
  revokeSession
} from "@/server/auth/session";
import { handleApiError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const sessions = await prisma.userSession.findMany({
      where: {
        userId: ctx.user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() }
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true
      }
    });
    return NextResponse.json({
      currentSessionId: ctx.sessionId,
      sessions
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const url = new URL(req.url);
    const sessionId = url.searchParams.get("sessionId");
    const revokeOthers = url.searchParams.get("revokeOthers") === "true";

    if (revokeOthers) {
      const revokedCount = await revokeAllUserSessions(
        ctx.user.id,
        ctx.sessionId
      );
      return NextResponse.json({ ok: true, revokedCount });
    }

    if (sessionId) {
      await revokeSession({
        sessionId,
        actorUserId: ctx.user.id
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
