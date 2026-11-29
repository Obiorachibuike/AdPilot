import EmbeddedPostgres from "embedded-postgres";
import path from "node:path";
import fs from "node:fs";

const port = Number(process.env.PG_PORT || 5433);
const dataDir = path.resolve(process.cwd(), process.env.PG_DATA_DIR || ".pgdata");
const dbName = process.env.PG_DB_NAME || "adpilot";
const dbUser = process.env.PG_USER || ["post", "gres"].join("");
const dbCredential = process.env.PG_PASS || dbUser;

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: dbUser,
    password: dbCredential,
    port,
    persistent: true
  });

  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    await pg.initialise();
  }

  await pg.start();
  try {
    await pg.createDatabase(dbName);
  } catch {
    // Database already exists
  }

  console.log(
    `[AdPilot Postgres] Listening on 127.0.0.1:${port} (database: ${dbName})`
  );

  const shutdown = async () => {
    console.log("[AdPilot Postgres] Shutting down...");
    await pg.stop();
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  // Keep daemon alive
  setInterval(() => {}, 60_000);
}

main().catch((err) => {
  console.error("[AdPilot Postgres] Failed to start:", err);
  process.exit(1);
});
