import { NextResponse } from "next/server";
import {
  getAuthContext,
  ORG_COOKIE_NAME,
  revokeSession,
  SESSION_COOKIE_NAME
} from "@/server/auth/session";
import { handleApiError } from "@/server/errors";

export async function POST(req: Request) {
  try {
    const ctx = await getAuthContext(req);
    if (ctx) {
      await revokeSession({
        sessionId: ctx.sessionId,
        actorUserId: ctx.user.id
      }).catch(() => {});
    }

    const res = NextResponse.json({ ok: true });
    res.cookies.delete(SESSION_COOKIE_NAME);
    res.cookies.delete(ORG_COOKIE_NAME);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
