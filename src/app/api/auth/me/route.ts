import { NextResponse } from "next/server";
import { z } from "zod";
import {
  getAuthContext,
  ORG_COOKIE_NAME,
  requireAuth,
  requireOrgAccess
} from "@/server/auth/session";
import { handleApiError } from "@/server/errors";

export async function GET(req: Request) {
  try {
    const ctx = await getAuthContext(req);
    if (!ctx) {
      return NextResponse.json({ authenticated: false, user: null });
    }
    return NextResponse.json({
      authenticated: true,
      user: ctx.user,
      activeOrganizationId: ctx.activeOrganizationId,
      memberships: ctx.memberships
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const SwitchOrgSchema = z.object({
  organizationId: z.string().min(1)
});

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth(req);
    const body = SwitchOrgSchema.parse(await req.json());
    await requireOrgAccess(ctx.user.id, body.organizationId, "CLIENT_VIEWER");

    const isHttps = req.headers.get("x-forwarded-proto") === "https";
    const res = NextResponse.json({
      ok: true,
      activeOrganizationId: body.organizationId
    });
    res.cookies.set(ORG_COOKIE_NAME, body.organizationId, {
      httpOnly: false,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      path: "/",
      maxAge: 14 * 24 * 60 * 60
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
