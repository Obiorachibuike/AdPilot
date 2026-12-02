import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ORG_COOKIE_NAME,
  registerUser,
  SESSION_COOKIE_NAME
} from "@/server/auth/session";
import { ApplicationError, handleApiError } from "@/server/errors";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { verifyCsrfOrigin } from "@/server/security/sanitize";

const RegisterSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(2).max(100),
  organizationName: z.string().trim().max(100).optional(),
  timezone: z.string().trim().max(64).optional()
});

export async function POST(req: Request) {
  try {
    verifyCsrfOrigin(req);
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    enforceRateLimit(`register:${ip}`, 15, 60_000);

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new ApplicationError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Invalid JSON request body."
      });
    }
    const body = RegisterSchema.parse(rawBody);
    const result = await registerUser({
      ...body,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined
    });

    const isHttps =
      process.env.NODE_ENV === "production" ||
      req.headers.get("x-forwarded-proto") === "https";
    const res = NextResponse.json(
      {
        user: result.user,
        organization: result.organization,
        sessionToken: result.rawSessionToken
      },
      { status: 201 }
    );

    res.cookies.set(SESSION_COOKIE_NAME, result.rawSessionToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      path: "/",
      maxAge: 14 * 24 * 60 * 60
    });
    res.cookies.set(ORG_COOKIE_NAME, result.organization.id, {
      httpOnly: false,
      secure: isHttps,
      sameSite: isHttps ? "none" : "lax",
      path: "/",
      maxAge: 14 * 24 * 60 * 60
    });

    return res;
  } catch (err) {
    return handleApiError(err, {
      request: req,
      operation: "auth.register",
      fallbackCode: "REGISTRATION_FAILED"
    });
  }
}
