import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { Pool } from "pg";

const root = process.cwd();
const vercelEnvironment = process.env.VERCEL_ENV;
const shouldMigrateProduction = vercelEnvironment === "production";
const shouldMigratePreview =
  vercelEnvironment === "preview" &&
  process.env.VERCEL_MIGRATE_PREVIEW === "true";

function logFailure(code, operation, technical) {
  const referenceId = randomUUID();
  console.error(
    JSON.stringify({
      level: "error",
      code,
      referenceId,
      requestId: null,
      correlationId: referenceId,
      timestamp: new Date().toISOString(),
      operation,
      technical
    })
  );
}

function logMigrationFailure(operation, technical) {
  logFailure("DATABASE_MIGRATION_ERROR", operation, technical);
}

function runNodeScript(script, args = [], operation, errorCode) {
  const result = spawnSync(
    process.execPath,
    [path.resolve(root, script), ...args],
    { cwd: root, env: process.env, stdio: "inherit" }
  );

  if (result.error || result.status !== 0) {
    logFailure(errorCode, operation, {
      exitCode: result.status,
      signal: result.signal,
      errorType: result.error?.name
    });
    process.exit(result.status ?? 1);
  }
}

function runPrisma(args, operation) {
  const prismaCli = path.resolve(root, "node_modules/prisma/build/index.js");
  const result = spawnSync(
    process.execPath,
    [prismaCli, ...args],
    { cwd: root, env: process.env, stdio: "inherit" }
  );

  if (result.error || result.status !== 0) {
    logMigrationFailure(operation, {
      exitCode: result.status,
      signal: result.signal,
      errorType: result.error?.name
    });
    process.exit(result.status ?? 1);
  }
}

function getSafePgErrorDetails(error) {
  const record =
    typeof error === "object" && error !== null
      ? error
      : null;
  const rawCode = typeof record?.code === "string" ? record.code.toUpperCase() : "";
  const rawName = typeof record?.name === "string" ? record.name : "";

  return {
    ...(rawCode && /^(P\d{4}|[0-9A-Z]{5}|ECONN[A-Z]+|EHOSTUNREACH|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)$/.test(rawCode)
      ? { databaseCode: rawCode }
      : {}),
    errorType: /^[A-Za-z0-9_.$]{1,80}$/.test(rawName) ? rawName : "UnknownError"
  };
}

async function verifyRuntimeUserTable() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000
  });

  try {
    const result = await pool.query(
      `SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_class AS relation
        JOIN pg_catalog.pg_namespace AS namespace
          ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname = 'public'
          AND relation.relname = 'User'
          AND relation.relkind IN ('r', 'p')
      ) AS user_table_exists`
    );
    if (result.rows[0]?.user_table_exists === true) {
      console.log(
        JSON.stringify({
          level: "info",
          code: "DATABASE_SCHEMA_VERIFIED",
          timestamp: new Date().toISOString(),
          operation: "vercel.build.verify_user_table",
          table: "public.User"
        })
      );
      return true;
    }

    logFailure("USER_TABLE_NOT_FOUND", "vercel.build.verify_user_table", {
      reason: "PUBLIC_USER_TABLE_NOT_FOUND"
    });
    return false;
  } catch (error) {
    const details = getSafePgErrorDetails(error);
    const rawCode =
      typeof details.databaseCode === "string" ? details.databaseCode : "";
    const isConnectionError =
      rawCode.startsWith("08") ||
      rawCode.startsWith("28") ||
      rawCode.startsWith("ECONN") ||
      ["EHOSTUNREACH", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "57P01"].includes(rawCode);

    logFailure(
      isConnectionError ? "DATABASE_CONNECTION_ERROR" : "DATABASE_SCHEMA_ERROR",
      "vercel.build.verify_user_table",
      details
    );
    return false;
  } finally {
    await pool.end().catch(() => {});
  }
}

if (shouldMigrateProduction || shouldMigratePreview) {
  const migrationUrl =
    process.env.DIRECT_DATABASE_URL ||
    process.env.PRISMA_DATABASE_URL ||
    process.env.DATABASE_URL;

  if (!process.env.DATABASE_URL?.trim() || !migrationUrl?.trim()) {
    logMigrationFailure("vercel.build.database.preflight", {
      reason: "DATABASE_URL_OR_DIRECT_MIGRATION_URL_NOT_CONFIGURED"
    });
    process.exit(1);
  }

  // Prisma's PostgreSQL migration engine takes a database advisory lock, so
  // parallel Vercel builds targeting the same database cannot apply DDL at once.
  runPrisma(["migrate", "deploy"], "prisma.migrate.deploy");
  runPrisma(["migrate", "status"], "prisma.migrate.status");

  // Confirm the runtime URL resolves to the schema just migrated by the CLI URL.
  if (!(await verifyRuntimeUserTable())) process.exit(1);
} else if (vercelEnvironment === "preview") {
  console.log(
    JSON.stringify({
      level: "info",
      code: "DATABASE_MIGRATIONS_SKIPPED",
      timestamp: new Date().toISOString(),
      operation: "vercel.build.preview",
      reason: "Set VERCEL_MIGRATE_PREVIEW=true only after configuring an isolated preview database."
    })
  );
}

// Generate against the checked-in schema before Next.js compiles any server code.
runNodeScript(
  "scripts/prisma-generate.mjs",
  [],
  "prisma.generate",
  "PRISMA_CLIENT_GENERATION_ERROR"
);
runNodeScript(
  "node_modules/next/dist/bin/next",
  ["build"],
  "next.build",
  "BUILD_FAILED"
);
