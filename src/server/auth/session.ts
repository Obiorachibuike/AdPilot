import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/server/db/client";
import { AppError, ApplicationError } from "@/server/errors";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword
} from "@/server/security/crypto";
import { recordAuditLog } from "@/server/services/audit";

export const SESSION_COOKIE_NAME = "adpilot_session";
export const ORG_COOKIE_NAME = "adpilot_org";
const SESSION_TTL_DAYS = 14;

export type OrgRole =
  | "OWNER"
  | "ADMIN"
  | "APPROVER"
  | "EDITOR"
  | "ANALYST"
  | "CLIENT_VIEWER";

const ROLE_RANK: Record<OrgRole, number> = {
  OWNER: 60,
  ADMIN: 50,
  APPROVER: 40,
  EDITOR: 30,
  ANALYST: 20,
  CLIENT_VIEWER: 10
};

function isUniqueConstraintViolation(error: unknown): boolean {
  const visited = new Set<unknown>();
  let current: unknown = error;

  for (let depth = 0; depth < 6 && current && !visited.has(current); depth += 1) {
    visited.add(current);
    if (typeof current !== "object") break;

    const record = current as Record<string, unknown>;
    const meta =
      typeof record.meta === "object" && record.meta !== null
        ? (record.meta as Record<string, unknown>)
        : null;
    if (
      record.code === "P2002" ||
      record.code === "23505" ||
      meta?.code === "23505"
    ) {
      return true;
    }

    current = record.cause;
  }

  return false;
}

export interface AuthSessionContext {
  user: {
    id: string;
    email: string;
    fullName: string;
    timezone: string;
    systemRole: string;
  };
  sessionId: string;
  activeOrganizationId: string | null;
  memberships: Array<{
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
    role: OrgRole;
  }>;
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "workspace";
}

export async function ensureDefaultPlans(): Promise<void> {
  const count = await prisma.plan.count();
  if (count > 0) return;

  const plans = [
    {
      code: "FREE",
      name: "Free",
      description: "Get started with organic publishing and basic AI ad creation.",
      monthlyPriceUsd: 0,
      annualPriceUsd: 0,
      monthlyPriceNgn: 0,
      annualPriceNgn: 0,
      aiCreditsMonthly: 25,
      maxSocialAccounts: 3,
      maxAdAccounts: 1,
      maxWorkspaces: 1,
      maxTeamMembers: 2,
      storageLimitMb: 500,
      videoMinutesMonthly: 5,
      allowPaidCampaigns: true,
      allowAgencyClients: false,
      trialDays: 0,
      features: [
        "Upload & publish existing ads without AI",
        "Up to 3 connected social accounts",
        "25 monthly AI credits (strictly capped)",
        "Visual content scheduling calendar"
      ]
    },
    {
      code: "STARTER",
      name: "Starter",
      description: "For creators and small businesses scaling social ads.",
      monthlyPriceUsd: 29,
      annualPriceUsd: 290,
      monthlyPriceNgn: 45000,
      annualPriceNgn: 450000,
      aiCreditsMonthly: 250,
      maxSocialAccounts: 8,
      maxAdAccounts: 3,
      maxWorkspaces: 2,
      maxTeamMembers: 5,
      storageLimitMb: 5000,
      videoMinutesMonthly: 30,
      allowPaidCampaigns: true,
      allowAgencyClients: false,
      trialDays: 14,
      features: [
        "One-click multi-platform publishing",
        "250 monthly AI credits",
        "Creative Studio image & video tools",
        "Paid campaign launch & reporting"
      ]
    },
    {
      code: "PROFESSIONAL",
      name: "Professional",
      description: "Full AI Creative Studio, paid campaign engine & optimization.",
      monthlyPriceUsd: 79,
      annualPriceUsd: 790,
      monthlyPriceNgn: 120000,
      annualPriceNgn: 1200000,
      aiCreditsMonthly: 1000,
      maxSocialAccounts: 25,
      maxAdAccounts: 10,
      maxWorkspaces: 5,
      maxTeamMembers: 15,
      storageLimitMb: 25000,
      videoMinutesMonthly: 120,
      allowPaidCampaigns: true,
      allowAgencyClients: true,
      trialDays: 14,
      features: [
        "1,000 monthly AI credits",
        "AI Platform Adaptation & Optimization",
        "Approval chains & audit snapshots",
        "CSV & PDF analytics exports"
      ]
    },
    {
      code: "AGENCY",
      name: "Agency",
      description: "Multi-client workspaces, isolated brands, and client approvals.",
      monthlyPriceUsd: 199,
      annualPriceUsd: 1990,
      monthlyPriceNgn: 300000,
      annualPriceNgn: 3000000,
      aiCreditsMonthly: 4000,
      maxSocialAccounts: 100,
      maxAdAccounts: 40,
      maxWorkspaces: 30,
      maxTeamMembers: 50,
      storageLimitMb: 100000,
      videoMinutesMonthly: 600,
      allowPaidCampaigns: true,
      allowAgencyClients: true,
      trialDays: 14,
      features: [
        "Unlimited client brand profiles",
        "Client workspaces & approval portals",
        "4,000 monthly AI credits",
        "Dedicated agency reporting"
      ]
    },
    {
      code: "ENTERPRISE",
      name: "Enterprise",
      description: "Custom governance, high-volume queues, and dedicated support.",
      monthlyPriceUsd: 499,
      annualPriceUsd: 4990,
      monthlyPriceNgn: 750000,
      annualPriceNgn: 7500000,
      aiCreditsMonthly: 15000,
      maxSocialAccounts: 500,
      maxAdAccounts: 200,
      maxWorkspaces: 200,
      maxTeamMembers: 250,
      storageLimitMb: 500000,
      videoMinutesMonthly: 2400,
      allowPaidCampaigns: true,
      allowAgencyClients: true,
      trialDays: 30,
      features: [
        "15,000 monthly AI credits",
        "Custom budget & compliance policies",
        "Custom AI model routing",
        "SLA & enterprise audit logs"
      ]
    }
  ];

  for (const plan of plans) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: {},
      create: plan
    });
  }
}

export async function registerUser(params: {
  email: string;
  password: string;
  fullName: string;
  organizationName?: string;
  timezone?: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  rawSessionToken: string;
  user: { id: string; email: string; fullName: string; systemRole: string };
  organization: { id: string; name: string; slug: string };
}> {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim();
  if (params.password.length < 8 || params.password.length > 128) {
    throw new AppError(
      400,
      "WEAK_PASSWORD",
      "Password must be between 8 and 128 characters long"
    );
  }
  if (fullName.length < 2 || fullName.length > 100) {
    throw new AppError(
      400,
      "INVALID_FULL_NAME",
      "Full name must be between 2 and 100 characters long"
    );
  }
  if (email.length > 254) {
    throw new AppError(400, "INVALID_EMAIL", "Enter a valid email address");
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(
      409,
      "EMAIL_ALREADY_EXISTS",
      "An account with this email address already exists"
    );
  }

  await ensureDefaultPlans();
  const freePlan = await prisma.plan.findUniqueOrThrow({
    where: { code: "FREE" }
  });

  let passwordHash: string;
  try {
    passwordHash = hashPassword(params.password);
  } catch (err) {
    throw new ApplicationError({
      statusCode: 500,
      code: "PASSWORD_HASHING_FAILED",
      message: "We could not securely process your password. Please try again.",
      cause: err
    });
  }
  const orgName =
    params.organizationName?.trim() || `${fullName}'s Workspace`;
  const uniqueSuffix = randomBytes(5).toString("hex");
  const orgSlug = `${slugify(orgName)}-${uniqueSuffix}`;
  const timezone = params.timezone?.trim() || "UTC";

  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSessionToken);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  );
  const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const created = await prisma.$transaction(async (tx) => {
    let existingAdminCount = await tx.user.count({
      where: { systemRole: "SUPER_ADMIN" }
    });

    if (existingAdminCount === 0) {
      // Serialize only first-admin bootstrapping, so parallel signups cannot
      // both receive SUPER_ADMIN. PostgreSQL releases this lock at transaction end.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1094996041, 1)`;
      existingAdminCount = await tx.user.count({
        where: { systemRole: "SUPER_ADMIN" }
      });
    }

    const systemRole = existingAdminCount === 0 ? "SUPER_ADMIN" : "USER";
    const user = await tx.user
      .create({
        data: {
          email,
          passwordHash,
          fullName,
          timezone,
          systemRole,
          emailVerifiedAt: new Date(),
          lastLoginAt: new Date()
        }
      })
      .catch((error: unknown) => {
        // The preflight lookup gives a friendly response in the common case;
        // this handles the concurrent-request race at the database constraint.
        if (isUniqueConstraintViolation(error)) {
          throw new AppError(
            409,
            "EMAIL_ALREADY_EXISTS",
            "An account with this email address already exists"
          );
        }
        throw error;
      });

    const organization = await tx.organization.create({
      data: {
        name: orgName,
        slug: orgSlug,
        timezone
      }
    });

    await tx.organizationMember.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        role: "OWNER",
        status: "ACTIVE"
      }
    });

    const workspace = await tx.workspace.create({
      data: {
        organizationId: organization.id,
        name: "Main Workspace",
        slug: "main",
        timezone,
        isDefault: true
      }
    });

    await tx.brand.create({
      data: {
        organizationId: organization.id,
        workspaceId: workspace.id,
        name: orgName,
        writingTone: "Clear, helpful, action-oriented"
      }
    });

    await tx.subscription.create({
      data: {
        organizationId: organization.id,
        planId: freePlan.id,
        billingInterval: "MONTHLY",
        status: "ACTIVE",
        paymentProvider: "NONE",
        aiCreditsBalance: freePlan.aiCreditsMonthly,
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd
      }
    });

    await tx.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        expiresAt
      }
    });

    return { user, organization };
  });

  await recordAuditLog({
    organizationId: created.organization.id,
    actorUserId: created.user.id,
    actorEmail: created.user.email,
    action: "USER_REGISTERED",
    entityType: "User",
    entityId: created.user.id,
    ipAddress: params.ipAddress
  });

  return {
    rawSessionToken,
    user: {
      id: created.user.id,
      email: created.user.email,
      fullName: created.user.fullName,
      systemRole: created.user.systemRole
    },
    organization: {
      id: created.organization.id,
      name: created.organization.name,
      slug: created.organization.slug
    }
  };
}

export async function authenticateUser(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  rawSessionToken: string;
  user: { id: string; email: string; fullName: string; systemRole: string };
  defaultOrganizationId: string | null;
}> {
  const email = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      memberships: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" }
      }
    }
  });

  if (!user || !user.isActive || !verifyPassword(params.password, user.passwordHash)) {
    await recordAuditLog({
      actorEmail: email,
      action: "AUTH_LOGIN_FAILED",
      entityType: "User",
      severity: "WARN",
      ipAddress: params.ipAddress
    });
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  const rawSessionToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawSessionToken);
  const expiresAt = new Date(
    Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000
  );

  await prisma.$transaction([
    prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        expiresAt
      }
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    })
  ]);

  const defaultOrganizationId = user.memberships[0]?.organizationId ?? null;

  await recordAuditLog({
    organizationId: defaultOrganizationId,
    actorUserId: user.id,
    actorEmail: user.email,
    action: "AUTH_LOGIN_SUCCEEDED",
    entityType: "User",
    entityId: user.id,
    ipAddress: params.ipAddress
  });

  return {
    rawSessionToken,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      systemRole: user.systemRole
    },
    defaultOrganizationId
  };
}

function extractTokenFromRequest(req?: Request): {
  rawToken: string | null;
  orgHeaderOrCookie: string | null;
} {
  if (!req) return { rawToken: null, orgHeaderOrCookie: null };

  const authHeader = req.headers.get("authorization");
  let rawToken: string | null = null;
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    rawToken = authHeader.slice(7).trim();
  }

  const cookieHeader = req.headers.get("cookie") || "";
  const parsedCookies = new Map<string, string>();
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > -1) {
      parsedCookies.set(
        part.slice(0, idx).trim(),
        decodeURIComponent(part.slice(idx + 1).trim())
      );
    }
  }

  if (!rawToken) {
    rawToken = parsedCookies.get(SESSION_COOKIE_NAME) ?? null;
  }

  const orgHeaderOrCookie =
    req.headers.get("x-organization-id") ??
    parsedCookies.get(ORG_COOKIE_NAME) ??
    null;

  return { rawToken, orgHeaderOrCookie };
}

export async function getAuthContext(
  req?: Request
): Promise<AuthSessionContext | null> {
  let rawToken: string | null = null;
  let requestedOrgId: string | null = null;

  if (req) {
    const extracted = extractTokenFromRequest(req);
    rawToken = extracted.rawToken;
    requestedOrgId = extracted.orgHeaderOrCookie;
  } else {
    try {
      const store = await cookies();
      rawToken = store.get(SESSION_COOKIE_NAME)?.value ?? null;
      requestedOrgId = store.get(ORG_COOKIE_NAME)?.value ?? null;
    } catch {
      rawToken = null;
    }
  }

  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          memberships: {
            where: { status: "ACTIVE" },
            include: { organization: true },
            orderBy: { createdAt: "asc" }
          }
        }
      }
    }
  });

  if (
    !session ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now() ||
    !session.user.isActive
  ) {
    return null;
  }

  const memberships = session.user.memberships.map((m) => ({
    organizationId: m.organizationId,
    organizationName: m.organization.name,
    organizationSlug: m.organization.slug,
    role: m.role as OrgRole
  }));

  const validRequestedOrg = memberships.find(
    (m) => m.organizationId === requestedOrgId
  );

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      timezone: session.user.timezone,
      systemRole: session.user.systemRole
    },
    sessionId: session.id,
    activeOrganizationId:
      validRequestedOrg?.organizationId ?? memberships[0]?.organizationId ?? null,
    memberships
  };
}

export async function requireAuth(req?: Request): Promise<AuthSessionContext> {
  const ctx = await getAuthContext(req);
  if (!ctx) {
    throw new AppError(401, "UNAUTHENTICATED", "Authentication required");
  }
  return ctx;
}

export async function requireOrgAccess(
  userId: string,
  organizationId: string,
  minRole: OrgRole = "CLIENT_VIEWER"
): Promise<{
  membership: { id: string; role: OrgRole; organizationId: string };
  organization: {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    currency: string;
    requireApprovalForOrganic: boolean;
    requireApprovalForPaid: boolean;
    maxDailyBudget: number;
    maxCampaignBudget: number;
    emergencyStopActive: boolean;
  };
}> {
  if (!organizationId) {
    throw new AppError(
      400,
      "MISSING_ORGANIZATION",
      "Organization identifier is required"
    );
  }

  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId
      }
    },
    include: {
      organization: true
    }
  });

  if (!membership || membership.status !== "ACTIVE") {
    await recordAuditLog({
      organizationId: null,
      actorUserId: userId,
      action: "UNAUTHORIZED_TENANT_ACCESS_ATTEMPT",
      entityType: "Organization",
      entityId: organizationId,
      severity: "WARN"
    });
    throw new AppError(
      403,
      "FORBIDDEN_TENANT_ACCESS",
      "Access denied: you are not an active member of this organization"
    );
  }

  const userRank = ROLE_RANK[membership.role as OrgRole] ?? 0;
  const requiredRank = ROLE_RANK[minRole];

  if (userRank < requiredRank) {
    throw new AppError(
      403,
      "INSUFFICIENT_PERMISSIONS",
      `Role ${membership.role} does not satisfy required permission level ${minRole}`
    );
  }

  return {
    membership: {
      id: membership.id,
      role: membership.role as OrgRole,
      organizationId: membership.organizationId
    },
    organization: {
      id: membership.organization.id,
      name: membership.organization.name,
      slug: membership.organization.slug,
      timezone: membership.organization.timezone,
      currency: membership.organization.currency,
      requireApprovalForOrganic:
        membership.organization.requireApprovalForOrganic,
      requireApprovalForPaid: membership.organization.requireApprovalForPaid,
      maxDailyBudget: Number(membership.organization.maxDailyBudget),
      maxCampaignBudget: Number(membership.organization.maxCampaignBudget),
      emergencyStopActive: membership.organization.emergencyStopActive
    }
  };
}

export async function requireSuperAdmin(
  req?: Request
): Promise<AuthSessionContext> {
  const ctx = await requireAuth(req);
  if (ctx.user.systemRole !== "SUPER_ADMIN") {
    await recordAuditLog({
      actorUserId: ctx.user.id,
      actorEmail: ctx.user.email,
      action: "UNAUTHORIZED_ADMIN_ACCESS_ATTEMPT",
      entityType: "AdminDashboard",
      severity: "WARN"
    });
    throw new AppError(
      403,
      "FORBIDDEN_SUPER_ADMIN",
      "Administrator privileges are required"
    );
  }
  return ctx;
}

export async function revokeSession(params: {
  sessionId: string;
  actorUserId: string;
}): Promise<void> {
  const session = await prisma.userSession.findUnique({
    where: { id: params.sessionId }
  });
  if (!session || session.userId !== params.actorUserId) {
    throw new AppError(404, "SESSION_NOT_FOUND", "Session not found");
  }

  await prisma.userSession.update({
    where: { id: params.sessionId },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    actorUserId: params.actorUserId,
    action: "SESSION_REVOKED",
    entityType: "UserSession",
    entityId: params.sessionId
  });
}

export async function revokeAllUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<number> {
  const res = await prisma.userSession.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {})
    },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    actorUserId: userId,
    action: "ALL_SESSIONS_REVOKED",
    entityType: "User",
    entityId: userId,
    metadata: { count: res.count }
  });

  return res.count;
}
