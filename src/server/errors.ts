import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

type UnknownRecord = Record<string, unknown>;

export interface ApiErrorContext {
  request?: Request;
  operation?: string;
  fallbackCode?: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;
}

function getErrorChain(error: unknown): UnknownRecord[] {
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

function getErrorCodes(chain: UnknownRecord[]): Set<string> {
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

interface DatabaseFailure {
  code: string;
  status: number;
  message: string;
}

function classifyDatabaseFailure(error: unknown): DatabaseFailure | null {
  const chain = getErrorChain(error);
  const codes = getErrorCodes(chain);
  const errorText = getErrorText(chain);
  const normalizedText = errorText.toLowerCase();

  if (
    codes.has("P3005") ||
    codes.has("P3006") ||
    codes.has("P3009") ||
    codes.has("P3014") ||
    codes.has("P3018") ||
    codes.has("P3020") ||
    codes.has("P3021")
  ) {
    return {
      code: "DATABASE_MIGRATION_ERROR",
      status: 503,
      message:
        "A required database update is incomplete. Please try again later."
    };
  }

  if (
    (codes.has("P2021") || codes.has("42P01")) &&
    hasUserTableReference(chain, errorText)
  ) {
    return {
      code: "USER_TABLE_NOT_FOUND",
      status: 503,
      message:
        "Account access is temporarily unavailable while database setup is completed. Please try again shortly."
    };
  }

  if (
    codes.has("P2021") ||
    codes.has("P2022") ||
    codes.has("42P01") ||
    codes.has("42703") ||
    /(?:table|relation)\s+[`"'(]*(?:public\.)?[`"']?User[`"']?[^\n]*does not exist/i.test(
      errorText
    )
  ) {
    return {
      code: "DATABASE_SCHEMA_ERROR",
      status: 503,
      message:
        "The service is temporarily unavailable while a database update is completed. Please try again shortly."
    };
  }

  const connectionCodes = [
    "P1000",
    "P1001",
    "P1002",
    "P1008",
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
    [...codes].some(
      (code) => code.startsWith("08") || code.startsWith("28") || code === "57P01"
    ) ||
    [
      "connect econnrefused",
      "connection terminated unexpectedly",
      "connection timeout",
      "could not connect to server"
    ].some((phrase) => normalizedText.includes(phrase))
  ) {
    return {
      code: "DATABASE_CONNECTION_ERROR",
      status: 503,
      message:
        "We are temporarily unable to reach the database. Please try again shortly."
    };
  }

  return null;
}

function getTraceIdentifiers(request?: Request): {
  requestId: string;
  correlationId: string;
} {
  const safeIdentifier = (value: string | null | undefined): string | null => {
    const candidate = value?.trim();
    return candidate && candidate.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(candidate)
      ? candidate
      : null;
  };

  const requestId =
    safeIdentifier(request?.headers.get("x-request-id")) ??
    safeIdentifier(request?.headers.get("x-correlation-id")) ??
    randomUUID();
  const correlationId =
    safeIdentifier(request?.headers.get("x-correlation-id")) ?? requestId;

  return { requestId, correlationId };
}

function getSanitizedTechnicalDetails(error: unknown): UnknownRecord {
  const chain = getErrorChain(error);
  const codes = getErrorCodes(chain);
  const prismaCode = [...codes].find((code) => /^P\d{4}$/.test(code));
  const sqlState = [...codes].find((code) => /^[0-9A-Z]{5}$/.test(code));
  const driverCode = [...codes].find((code) =>
    /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN)$/.test(
      code
    )
  );
  const rawName = chain.find((item) => typeof item.name === "string")?.name;
  const errorType =
    typeof rawName === "string" && /^[A-Za-z0-9_.$]{1,80}$/.test(rawName)
      ? rawName
      : "UnknownError";

  return {
    errorType,
    ...(prismaCode ? { prismaCode } : {}),
    ...(sqlState ? { sqlState } : {}),
    ...(driverCode ? { driverCode } : {})
  };
}

function createErrorResponse(
  status: number,
  code: string,
  message: string,
  details: unknown,
  requestId: string,
  correlationId: string
): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        details,
        referenceId: requestId,
        correlationId
      }
    },
    {
      status,
      headers: {
        "x-request-id": requestId,
        "x-correlation-id": correlationId
      }
    }
  );
}

export function handleApiError(
  error: unknown,
  context: ApiErrorContext = {}
): NextResponse {
  const { requestId, correlationId } = getTraceIdentifiers(context.request);

  if (error instanceof AppError) {
    return createErrorResponse(
      error.statusCode,
      error.code,
      error.message,
      error.details ?? null,
      requestId,
      correlationId
    );
  }

  if (error instanceof ZodError) {
    return createErrorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid request payload",
      error.flatten(),
      requestId,
      correlationId
    );
  }

  const databaseFailure = classifyDatabaseFailure(error);
  const code =
    databaseFailure?.code ?? context.fallbackCode ?? "INTERNAL_ERROR";
  const message =
    databaseFailure?.message ??
    (code === "REGISTRATION_FAILED"
      ? "We could not complete registration. Please try again shortly."
      : code === "AUTHENTICATION_FAILED"
        ? "We could not complete sign-in. Please try again shortly."
        : "An unexpected error occurred. Please try again shortly.");

  console.error(
    JSON.stringify({
      level: "error",
      code,
      referenceId: requestId,
      requestId,
      correlationId,
      timestamp: new Date().toISOString(),
      operation: context.operation ?? "api.unknown",
      technical: getSanitizedTechnicalDetails(error)
    })
  );

  return createErrorResponse(
    databaseFailure?.status ?? 500,
    code,
    message,
    null,
    requestId,
    correlationId
  );
}
