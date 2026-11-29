import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";

export async function GET() {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const [workerSetting, providerCount] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: "worker.heartbeat" } }),
      prisma.aIProvider.count({ where: { isEnabled: true } })
    ]);

    return NextResponse.json({
      status: "healthy",
      service: "AdPilot",
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - started,
      checks: {
        database: "connected",
        storageDriver: process.env.STORAGE_DRIVER || "local",
        enabledAiProviders: providerCount,
        worker: workerSetting?.value ?? { status: "STANDALONE_NOT_STARTED_YET" }
      }
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "degraded",
        error: err instanceof Error ? err.message : "Database unreachable"
      },
      { status: 503 }
    );
  }
}
