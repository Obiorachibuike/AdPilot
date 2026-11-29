import "./src/server/env";
import { defineConfig } from "prisma/config";

const localDatabaseUrl = "postgresql://postgres:postgres@127.0.0.1:5433/adpilot";
const migrationDatabaseUrl =
  process.env.DIRECT_DATABASE_URL ||
  process.env.PRISMA_DATABASE_URL ||
  process.env.DATABASE_URL ||
  (process.env.NODE_ENV === "production" ? undefined : localDatabaseUrl);

if (!migrationDatabaseUrl) {
  throw new Error(
    "A PostgreSQL migration URL is required. Configure DIRECT_DATABASE_URL, PRISMA_DATABASE_URL, or DATABASE_URL."
  );
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations"
  },
  datasource: {
    // Prefer a direct, non-pooled connection for DDL. Vercel Postgres exposes
    // PRISMA_DATABASE_URL; other providers can set DIRECT_DATABASE_URL.
    url: migrationDatabaseUrl
  }
});
