import { NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticateUser,
  ORG_COOKIE_NAME,
  SESSION_COOKIE_NAME
} from "@/server/auth/session";
import { handleApiError } from "@/server/errors";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { verifyCsrfOrigin } from "@/server/security/sanitize";

const LoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128)
});

export async function POST(req: Request) {
  try {
    verifyCsrfOrigin(req);
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    enforceRateLimit(`login:${ip}`, 25, 60_000);

    const body = LoginSchema.parse(await req.json());
    const result = await authenticateUser({
      ...body,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined
    });

    const isHttps =
      process.env.NODE_ENV === "production" ||
      req.headers.get("x-forwarded-proto") === "https";
    const res = NextResponse.json({
      user: result.user,
      defaultOrganizationId: result.defaultOrganizationId,
      sessionToken: result.rawSessionToken
    });

    res.cookies.set(SESSION_COOKIE_NAME, result.rawSessionToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      path: "/",
      maxAge: 14 * 24 * 60 * 60
    });

    if (result.defaultOrganizationId) {
      res.cookies.set(ORG_COOKIE_NAME, result.defaultOrganizationId, {
        httpOnly: false,
        secure: isHttps,
        sameSite: isHttps ? "none" : "lax",
        path: "/",
        maxAge: 14 * 24 * 60 * 60
      });
    }

    return res;
  } catch (err) {
    return handleApiError(err, {
      request: req,
      operation: "auth.login",
      fallbackCode: "AUTHENTICATION_FAILED"
    });
  }
}
