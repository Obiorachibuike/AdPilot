import crypto from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { authenticateUser, ensureDefaultPlans } from "@/server/auth/session";
import { prisma } from "@/server/db/client";
import { hashToken, verifyPassword } from "@/server/security/crypto";

const BASE_URL = process.env.APP_URL || "http://127.0.0.1:3000";
const createdEmails: string[] = [];

afterAll(async () => {
  for (const email of createdEmails) {
    const user = await prisma.user.findUnique({
      where: { email },
      include: { memberships: true }
    });
    if (!user) continue;

    for (const membership of user.memberships) {
      await prisma.organization.deleteMany({
        where: { id: membership.organizationId }
      });
    }
    await prisma.user.deleteMany({ where: { id: user.id } });
  }
});

describe("registration and authentication persistence", () => {
  it("creates exactly one account during concurrent retries and logs in with the persisted password", async () => {
    await ensureDefaultPlans();
    const email = `registration-${crypto.randomUUID()}@adpilot-test.invalid`;
    const password = "TestPassword#2026!";
    const payload = {
      email,
      password,
      fullName: "Registration Integration Test",
      organizationName: `Registration Workspace ${crypto.randomUUID()}`,
      timezone: "Africa/Lagos"
    };
    createdEmails.push(email);

    const responses = await Promise.all([
      fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }),
      fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201,
      409
    ]);

    const successResponse = responses.find((response) => response.status === 201);
    const duplicateResponse = responses.find((response) => response.status === 409);
    expect(successResponse).toBeDefined();
    expect(duplicateResponse).toBeDefined();

    const duplicateBody = (await duplicateResponse!.json()) as {
      error: { code: string };
    };
    expect(duplicateBody.error.code).toBe("EMAIL_ALREADY_EXISTS");

    const registration = (await successResponse!.json()) as {
      user: { id: string; email: string; fullName: string };
      organization: { id: string; name: string };
      sessionToken: string;
    };
    expect(registration.user.email).toBe(email);
    expect(registration.organization.name).toBe(payload.organizationName);
    expect(registration.sessionToken).toBeTruthy();

    const persistedUser = await prisma.user.findUnique({
      where: { email },
      include: { memberships: true, sessions: true }
    });
    expect(persistedUser).not.toBeNull();
    expect(persistedUser?.passwordHash).not.toBe(password);
    expect(persistedUser?.passwordHash).toMatch(/^scrypt\$/);
    expect(verifyPassword(password, persistedUser!.passwordHash)).toBe(true);
    expect(persistedUser?.systemRole).toBe("USER");
    expect(persistedUser?.emailVerifiedAt).toBeNull();
    expect(persistedUser?.memberships).toHaveLength(1);
    expect(persistedUser?.sessions).toHaveLength(1);
    expect(
      await prisma.user.count({ where: { email } })
    ).toBe(1);

    const storedSession = await prisma.userSession.findUnique({
      where: { tokenHash: hashToken(registration.sessionToken) }
    });
    expect(storedSession?.userId).toBe(persistedUser?.id);

    const loginResponse = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    expect(loginResponse.status).toBe(200);
    const loginBody = (await loginResponse.json()) as {
      user: { id: string; email: string };
      sessionToken: string;
    };
    expect(loginBody.user.id).toBe(persistedUser?.id);
    expect(loginBody.sessionToken).toBeTruthy();

    const authenticated = await authenticateUser({ email, password });
    expect(authenticated.user.id).toBe(persistedUser?.id);
  });
});
