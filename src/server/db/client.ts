import "@/server/env";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prismaPool?: Pool;
  prisma?: PrismaClient;
};

function getRuntimeDatabaseUrl(): string {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (connectionString) return connectionString;

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required for the production runtime.");
  }

  return "postgresql://postgres:postgres@127.0.0.1:5433/adpilot";
}

function createPrismaClient(): PrismaClient {
  const connectionString = getRuntimeDatabaseUrl();

  const pool =
    globalForPrisma.prismaPool ??
    new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000
    });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prismaPool = pool;
  }

  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
