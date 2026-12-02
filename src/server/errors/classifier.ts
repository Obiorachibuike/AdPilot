import { ErrorCodeRegistry, type ErrorCategory, type ErrorSeverity } from "./registry";

type UnknownRecord = Record<string, unknown>;

export interface ClassifiedError {
  code: string;
  status: number;
  category: ErrorCategory;
  severity: ErrorSeverity;
  message: string;
  resolution?: string;
}

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;
}

export function getErrorChain(error: unknown): UnknownRecord[] {
  const chain: UnknownRecord[] = [];
  const visited = new Set<unknown>();
  let current: unknown = error;

  for (let depth = 0; depth < 6 && current && !visited.has(current); depth += 1) {
    visited.add(current);
    const record = asRecord(current);
    if (!record) break;
    chain.push(record);
    current = record.cause;
  }

  return chain;
}

export function getErrorCodes(chain: UnknownRecord[]): Set<string> {
  const codes = new Set<string>();

  for (const error of chain) {
    if (typeof error.code === "string") codes.add(error.code.toUpperCase());

    const meta = asRecord(error.meta);
    if (typeof meta?.code === "string") codes.add(meta.code.toUpperCase());
    if (typeof meta?.sqlState === "string") {
      codes.add(meta.sqlState.toUpperCase());
    }
  }

  return codes;
}

function getErrorText(chain: UnknownRecord[]): string {
  return chain
    .flatMap((error) => {
      const message = typeof error.message === "string" ? error.message : "";
      const meta = asRecord(error.meta);
      const metaMessage = typeof meta?.message === "string" ? meta.message : "";
      return [message, metaMessage];
    })
    .filter(Boolean)
    .join(" ");
}

function hasUserTableReference(chain: UnknownRecord[], errorText: string): boolean {
  const userTableMetadata = chain.some((error) => {
    const meta = asRecord(error.meta);
    const modelName = typeof meta?.modelName === "string" ? meta.modelName : "";
    const table = typeof meta?.table === "string" ? meta.table : "";
    return (
      modelName === "User" ||
      /(?:^|[.\s"`])User(?:$|[\s"`])/i.test(table)
    );
  });

  return (
    userTableMetadata ||
    /(?:table|relation)\s+[`"'(]*(?:public\.)?[`"']?User[`"']?(?:[`"')\s]|$)[^\n]*does not exist/i.test(
      errorText
    )
  );
}

function fromRegistry(code: string): ClassifiedError {
  const def = ErrorCodeRegistry[code] ?? ErrorCodeRegistry.INTERNAL_ERROR;
  return {
    code: def.code,
    status: def.status,
    category: def.category,
    severity: def.severity,
    message: def.message,
    resolution: def.resolution
  };
}

export const ErrorClassifier = {
  classifyDatabaseFailure(error: unknown): ClassifiedError | null {
    const chain = getErrorChain(error);
    const codes = getErrorCodes(chain);
    const errorText = getErrorText(chain);
    const normalizedText = errorText.toLowerCase();

    // Migration errors
    if (
      codes.has("P3005") ||
      codes.has("P3006") ||
      codes.has("P3009") ||
      codes.has("P3014") ||
      codes.has("P3018") ||
      codes.has("P3020") ||
      codes.has("P3021")
    ) {
      return fromRegistry("DATABASE_MIGRATION_ERROR");
    }

    // Missing User table (auth-critical)
    if (
      (codes.has("P2021") || codes.has("42P01")) &&
      hasUserTableReference(chain, errorText)
    ) {
      return fromRegistry("USER_TABLE_NOT_FOUND");
    }

    // Missing table or column
    if (
      codes.has("P2021") ||
      codes.has("42P01") ||
      /(?:table|relation)\s+[`"'(]*(?:public\.)?[`"']?User[`"']?[^\n]*does not exist/i.test(
        errorText
      )
    ) {
      return fromRegistry("DATABASE_SCHEMA_ERROR");
    }

    if (codes.has("P2022") || codes.has("42703")) {
      return fromRegistry("DATABASE_COLUMN_MISSING");
    }

    // Unique constraint violation
    if (codes.has("P2002") || codes.has("23505")) {
      return fromRegistry("DATABASE_UNIQUE_CONSTRAINT");
    }

    // Foreign key constraint violation
    if (codes.has("P2003") || codes.has("23503")) {
      return fromRegistry("DATABASE_FOREIGN_KEY_CONSTRAINT");
    }

    // Record not found
    if (codes.has("P2025")) {
      return fromRegistry("DATABASE_RECORD_NOT_FOUND");
    }

    // Pool exhaustion
    if (codes.has("P2024") || codes.has("53300") || normalizedText.includes("too many clients")) {
      return fromRegistry("DATABASE_POOL_EXHAUSTED");
    }

    // Query/connection timeout
    if (codes.has("P1008") || codes.has("57014") || normalizedText.includes("statement timeout")) {
      return fromRegistry("DATABASE_TIMEOUT");
    }

    // Auth failed
    if (codes.has("P1000") || [...codes].some((c) => c.startsWith("28"))) {
      return fromRegistry("DATABASE_AUTH_FAILED");
    }

    // Connection errors
    const connectionCodes = [
      "P1001",
      "P1002",
      "P1011",
      "P1017",
      "ECONNREFUSED",
      "ECONNRESET",
      "ETIMEDOUT",
      "EHOSTUNREACH",
      "ENOTFOUND",
      "EAI_AGAIN"
    ];
    if (
      connectionCodes.some((code) => codes.has(code)) ||
      [...codes].some((code) => code.startsWith("08") || code === "57P01") ||
      [
        "connect econnrefused",
        "connection terminated unexpectedly",
        "connection timeout",
        "could not connect to server"
      ].some((phrase) => normalizedText.includes(phrase))
    ) {
      return fromRegistry("DATABASE_CONNECTION_ERROR");
    }

    return null;
  },

  classifyEnvironmentError(error: unknown): ClassifiedError | null {
    const chain = getErrorChain(error);
    const errorText = getErrorText(chain);
    const normalized = errorText.toLowerCase();

    if (
      normalized.includes("database_url is required") ||
      normalized.includes("missing database_url") ||
      normalized.includes("database_url is not set")
    ) {
      return fromRegistry("DATABASE_URL_MISSING");
    }

    if (
      normalized.includes("invalid database_url") ||
      normalized.includes("database_url") && normalized.includes("invalid")
    ) {
      return fromRegistry("DATABASE_URL_INVALID");
    }

    if (
      normalized.includes("auth_secret is required") ||
      normalized.includes("missing auth_secret") ||
      normalized.includes("auth_secret is not set")
    ) {
      return fromRegistry("AUTH_SECRET_MISSING");
    }

    if (
      normalized.includes("auth_secret") &&
      (normalized.includes("invalid") || normalized.includes("at least 32"))
    ) {
      return fromRegistry("AUTH_SECRET_INVALID");
    }

    return null;
  }
};
