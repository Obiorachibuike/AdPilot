import "../src/server/env";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";

type MigrationCommand = "deploy" | "status";

function reportMigrationFailure(
  command: MigrationCommand,
  details: Record<string, unknown>
): void {
  const referenceId = randomUUID();
  console.error(
    JSON.stringify({
      level: "error",
      code: "DATABASE_MIGRATION_ERROR",
      referenceId,
      requestId: null,
      correlationId: referenceId,
      timestamp: new Date().toISOString(),
      operation: `prisma.migrate.${command}`,
      technical: details
    })
  );
}

function executeMigrationCommand(
  command: MigrationCommand,
  connectionString?: string
): number {
  const env = { ...process.env };
  if (connectionString) {
    env.DIRECT_DATABASE_URL = connectionString;
  }

  const migrationUrl =
    env.DIRECT_DATABASE_URL ||
    env.PRISMA_DATABASE_URL ||
    env.DATABASE_URL;
  if (!migrationUrl) {
    reportMigrationFailure(command, {
      reason: "MIGRATION_DATABASE_URL_NOT_CONFIGURED"
    });
    return 1;
  }

  const prismaCli = path.resolve(
    process.cwd(),
    "node_modules/prisma/build/index.js"
  );
  const result = spawnSync(
    process.execPath,
    [prismaCli, "migrate", command],
    { cwd: process.cwd(), env, stdio: "inherit" }
  );

  if (result.error || result.status !== 0) {
    reportMigrationFailure(command, {
      exitCode: result.status,
      signal: result.signal,
      errorType: result.error?.name
    });
    return result.status ?? 1;
  }

  return 0;
}

/** Apply the committed Prisma migration history using Prisma's migration engine. */
export async function runMigrations(connectionString?: string): Promise<number> {
  return executeMigrationCommand("deploy", connectionString);
}

if (require.main === module) {
  const args = process.argv.slice(2).filter((arg) => arg !== "--");
  const command = args[0] || "deploy";

  if (args.length > 1 || (command !== "deploy" && command !== "status")) {
    console.error(
      "Usage: npm run db:migrate [deploy|status] (default: deploy)"
    );
    process.exit(2);
  }

  const exitCode = executeMigrationCommand(command, process.env.DIRECT_DATABASE_URL);
  process.exit(exitCode);
}
