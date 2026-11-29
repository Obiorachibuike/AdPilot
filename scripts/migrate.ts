import "../src/server/env";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

export async function runMigrations(connectionString?: string): Promise<number> {
  const databaseUrl =
    connectionString ||
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5433/adpilot";

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id" VARCHAR(36) PRIMARY KEY,
        "checksum" VARCHAR(64) NOT NULL,
        "finished_at" TIMESTAMPTZ,
        "migration_name" VARCHAR(255) NOT NULL UNIQUE,
        "logs" TEXT,
        "rolled_back_at" TIMESTAMPTZ,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "prisma/migrations");
    const entries = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    let applied = 0;

    for (const migrationName of entries) {
      const sqlPath = path.join(migrationsDir, migrationName, "migration.sql");
      if (!fs.existsSync(sqlPath)) continue;

      const existing = await client.query(
        `SELECT "id" FROM "_prisma_migrations" WHERE "migration_name" = $1 AND "finished_at" IS NOT NULL`,
        [migrationName]
      );

      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sql = fs.readFileSync(sqlPath, "utf8");
      const checksum = crypto.createHash("sha256").update(sql).digest("hex");

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
           VALUES ($1, $2, now(), $3, 1)
           ON CONFLICT ("migration_name") DO UPDATE SET "finished_at" = now(), "checksum" = EXCLUDED."checksum"`,
          [crypto.randomUUID(), checksum, migrationName]
        );
        await client.query("COMMIT");
        applied += 1;
        console.log(`[AdPilot Migrate] Applied migration: ${migrationName}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    return applied;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then((count) => {
      console.log(`[AdPilot Migrate] Done. Newly applied migrations: ${count}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[AdPilot Migrate] Migration failed:", err);
      process.exit(1);
    });
}
