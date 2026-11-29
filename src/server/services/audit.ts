import { randomUUID } from "node:crypto";
import { prisma } from "@/server/db/client";
import type { Prisma } from "@prisma/client";

export interface RecordAuditParams {
  organizationId?: string | null;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  severity?: "INFO" | "WARN" | "CRITICAL";
  beforeState?: unknown;
  afterState?: unknown;
  metadata?: unknown;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId ?? null,
        actorUserId: params.actorUserId ?? null,
        actorEmail: params.actorEmail ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        ipAddress: params.ipAddress ?? null,
        userAgent: params.userAgent ?? null,
        severity: params.severity ?? "INFO",
        beforeState: (params.beforeState ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        afterState: (params.afterState ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
        metadata: (params.metadata ?? undefined) as
          | Prisma.InputJsonValue
          | undefined
      }
    });
  } catch (error) {
    const referenceId = randomUUID();
    const record =
      typeof error === "object" && error !== null
        ? (error as Record<string, unknown>)
        : null;
    const rawCode = typeof record?.code === "string" ? record.code : undefined;
    const errorType =
      typeof record?.name === "string" &&
      /^[A-Za-z0-9_.$]{1,80}$/.test(record.name)
        ? record.name
        : "UnknownError";

    console.error(
      JSON.stringify({
        level: "error",
        code: "AUDIT_LOG_PERSISTENCE_ERROR",
        referenceId,
        requestId: null,
        correlationId: referenceId,
        timestamp: new Date().toISOString(),
        operation: "audit.persist",
        technical: {
          errorType,
          ...(rawCode && /^(P\d{4}|[0-9A-Z]{5})$/.test(rawCode)
            ? { databaseCode: rawCode }
            : {})
        }
      })
    );
  }
}
