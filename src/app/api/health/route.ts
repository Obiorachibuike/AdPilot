import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { validateEnvironment } from "@/server/env";
import { ErrorClassifier } from "@/server/errors";

export async function GET() {
  const started = Date.now();
  const envCheck = validateEnvironment();

  try {
    await prisma.$queryRaw`SELECT 1`;
    const [workerSetting, providerCount] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: "worker.heartbeat" } }),
      prisma.aIProvider.count({ where: { isEnabled: true } })
    ]);

    return NextResponse.json({
      status: envCheck.valid ? "healthy" : "degraded",
      service: "AdPilot",
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - started,
      checks: {
        database: "connected",
        environment: envCheck.valid ? "valid" : "issues_detected",
        envIssuesCount: envCheck.issues.length,
        storageDriver: process.env.STORAGE_DRIVER || "local",
        enabledAiProviders: providerCount,
        worker: workerSetting?.value ?? { status: "STANDALONE_NOT_STARTED_YET" }
      }
    });
  } catch (err) {
    const classified = ErrorClassifier.classifyDatabaseFailure(err);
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
          resolution: classified?.resolution
        },
        checks: {
          database: "disconnected",
          environment: envCheck.valid ? "valid" : "issues_detected",
          envIssuesCount: envCheck.issues.length
        }
      },
      { status: 503 }
    );
  }
}
