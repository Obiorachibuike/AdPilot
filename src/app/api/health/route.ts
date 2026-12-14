import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { validateEnvironment } from "@/server/env";
import { ErrorClassifier, ErrorCodeRegistry } from "@/server/errors";

export async function GET() {
  const started = Date.now();
  const envCheck = validateEnvironment();
  const configurationFailure =
    envCheck.isProduction && !envCheck.valid
      ? {
          code: "ENV_CONFIGURATION_ERROR",
          referenceId: randomUUID(),
          message: ErrorCodeRegistry.ENV_CONFIGURATION_ERROR.message,
          resolution: ErrorCodeRegistry.ENV_CONFIGURATION_ERROR.resolution
        }
      : null;

  if (configurationFailure) {
    console.error(
      JSON.stringify({
        level: "error",
        code: configurationFailure.code,
        referenceId: configurationFailure.referenceId,
        operation: "health.environment",
        timestamp: new Date().toISOString(),
        technical: {
          issueCount: envCheck.issues.length,
          settingKeys: envCheck.issues.map((issue) => issue.key)
        }
      })
    );
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    const [workerSetting, providerCount] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: "worker.heartbeat" } }),
      prisma.aIProvider.count({ where: { isEnabled: true } })
    ]);

    return NextResponse.json(
      {
        status: envCheck.valid ? "healthy" : "degraded",
        service: "AdPilot",
        timestamp: new Date().toISOString(),
        latencyMs: Date.now() - started,
        checks: {
          database: "connected",
          environment: envCheck.valid ? "valid" : "issues_detected",
          envIssuesCount: envCheck.issues.length,
          envWarningsCount: envCheck.warnings.length,
          storageDriver: process.env.STORAGE_DRIVER || "local",
          enabledAiProviders: providerCount,
          worker: workerSetting?.value ?? { status: "STANDALONE_NOT_STARTED_YET" }
        },
        ...(configurationFailure
          ? {
              error: {
                code: configurationFailure.code,
                message: configurationFailure.message,
                resolution: configurationFailure.resolution,
                referenceId: configurationFailure.referenceId
              }
            }
          : {})
      },
      {
        status: configurationFailure ? 503 : 200,
        ...(configurationFailure
          ? { headers: { "x-request-id": configurationFailure.referenceId } }
          : {})
      }
    );
  } catch (err) {
    const classified = ErrorClassifier.classifyDatabaseFailure(err);
    const referenceId = randomUUID();
    const record =
      typeof err === "object" && err !== null
        ? (err as Record<string, unknown>)
        : null;
    const rawCode = typeof record?.code === "string" ? record.code : "";
    const rawName = typeof record?.name === "string" ? record.name : "";
    const errorType = /^[A-Za-z0-9_.$]{1,80}$/.test(rawName)
      ? rawName
      : "UnknownError";
    console.error(
      JSON.stringify({
        level: "error",
        code: classified?.code ?? "DATABASE_CONNECTION_ERROR",
        referenceId,
        operation: "health.probe",
        timestamp: new Date().toISOString(),
        technical: {
          errorType,
          ...(/^(P\d{4}|[0-9A-Z]{5})$/.test(rawCode)
            ? { databaseCode: rawCode }
            : {})
        }
      })
    );

    return NextResponse.json(
      {
        status: "degraded",
        service: "AdPilot",
        timestamp: new Date().toISOString(),
        latencyMs: Date.now() - started,
        error: {
          code: classified?.code ?? "DATABASE_CONNECTION_ERROR",
          message:
            classified?.message ??
            "We are temporarily unable to reach the database.",
          resolution: classified?.resolution,
          referenceId
        },
        checks: {
          database: "disconnected",
          environment: envCheck.valid ? "valid" : "issues_detected",
          envIssuesCount: envCheck.issues.length,
          envWarningsCount: envCheck.warnings.length
        }
      },
      { status: 503, headers: { "x-request-id": referenceId } }
    );
  }
}
