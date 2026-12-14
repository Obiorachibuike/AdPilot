import { randomUUID } from "node:crypto";
import { prisma } from "../src/server/db/client";

type BootstrapError = Error & { code?: string };

function fail(code: string, message: string): never {
  const error = new Error(message) as BootstrapError;
  error.code = code;
  throw error;
}

function readSafeError(error: unknown): { code: string; errorType: string } {
  const record =
    typeof error === "object" && error !== null
      ? (error as Record<string, unknown>)
      : null;
  const rawCode = typeof record?.code === "string" ? record.code : "";
  const rawName = typeof record?.name === "string" ? record.name : "";
  return {
    code: /^[A-Z0-9_]{2,80}$/.test(rawCode)
      ? rawCode
      : "SUPER_ADMIN_PROMOTION_FAILED",
    errorType: /^[A-Za-z0-9_.$]{1,80}$/.test(rawName)
      ? rawName
      : "UnknownError"
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((value) => value !== "--");
  const emailArg = args.find((value) => !value.startsWith("--"));
  const email = emailArg?.trim().toLowerCase();
  const productionConfirmed = args.includes("--confirm-production");

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(
      "SUPER_ADMIN_PROMOTION_USAGE",
      "Usage: npm run admin:promote-superadmin -- <email> --confirm-production"
    );
  }

  if (!productionConfirmed) {
    fail(
      "SUPER_ADMIN_PROMOTION_CONFIRMATION_REQUIRED",
      "System role changes require the explicit --confirm-production flag in every environment."
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, systemRole: true }
  });

  if (!user) {
    fail(
      "SUPER_ADMIN_PROMOTION_USER_NOT_FOUND",
      "The specified user does not exist. Register the account before promotion."
    );
  }

  if (user.systemRole === "SUPER_ADMIN") {
    console.log(
      JSON.stringify({
        level: "info",
        code: "SUPER_ADMIN_ALREADY_CONFIGURED",
        operation: "admin.promote_superadmin",
        email: user.email
      })
    );
    return;
  }

  const referenceId = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { systemRole: "SUPER_ADMIN" }
    });
    await tx.auditLog.create({
      data: {
        actorEmail: process.env.ADMIN_ACTOR_EMAIL?.trim() || "bootstrap-cli",
        action: "SUPER_ADMIN_PROMOTED",
        entityType: "User",
        entityId: user.id,
        severity: "CRITICAL",
        beforeState: { systemRole: user.systemRole },
        afterState: { systemRole: "SUPER_ADMIN" },
        metadata: {
          provisioningMethod: "explicit-cli",
          referenceId
        }
      }
    });
  });

  console.log(
    JSON.stringify({
      level: "info",
      code: "SUPER_ADMIN_PROMOTED",
      referenceId,
      operation: "admin.promote_superadmin",
      targetUserId: user.id,
      email: user.email
    })
  );
}

if (require.main === module) {
  main()
    .catch((error: unknown) => {
      const referenceId = randomUUID();
      const safe = readSafeError(error);
      const record =
        typeof error === "object" && error !== null
          ? (error as Record<string, unknown>)
          : null;
      const message =
        typeof record?.message === "string" &&
        safe.code.startsWith("SUPER_ADMIN_PROMOTION_")
          ? record.message
          : "The super-admin promotion failed. Review database connectivity and share the reference ID with support.";
      console.error(
        JSON.stringify({
          level: "error",
          code: safe.code,
          referenceId,
          operation: "admin.promote_superadmin",
          timestamp: new Date().toISOString(),
          message,
          technical: { errorType: safe.errorType }
        })
      );
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect().catch(() => {});
    });
}
