import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  ErrorCodeRegistry,
  type ErrorCategory,
  type ErrorSeverity
} from "./errors/registry";
import {
  ErrorClassifier,
  getErrorChain,
  getErrorCodes
} from "./errors/classifier";
import {
  StructuredLogger,
  ErrorDiagnosticsStore,
  redactSensitiveString
} from "./errors/logger";

export {
  ErrorCodeRegistry,
  ErrorClassifier,
  StructuredLogger,
  ErrorDiagnosticsStore,
  redactSensitiveString
};
export type { ErrorCategory, ErrorSeverity };

type UnknownRecord = Record<string, unknown>;

export interface ApiErrorContext {
  request?: Request;
  operation?: string;
  fallbackCode?: string;
  userId?: string;
  workspaceId?: string;
  jobId?: string;
  provider?: string;
}

export interface ApplicationErrorOptions {
  statusCode?: number;
  code: string;
  message?: string;
  details?: unknown;
  resolution?: string;
  category?: ErrorCategory;
  severity?: ErrorSeverity;
  provider?: string;
  cause?: unknown;
}

export class ApplicationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly resolution?: string;
  public readonly category: ErrorCategory;
  public readonly severity: ErrorSeverity;
  public readonly provider?: string;
  public readonly timestamp: string;

  constructor(
    statusCodeOrOptions: number | ApplicationErrorOptions,
    code?: string,
    message?: string,
    details?: unknown
  ) {
    if (typeof statusCodeOrOptions === "number") {
      const resolvedCode = code ?? "INTERNAL_ERROR";
      const reg = ErrorCodeRegistry[resolvedCode];
      super(message ?? reg?.message ?? "An unexpected error occurred.");
      this.name = "ApplicationError";
      this.statusCode = statusCodeOrOptions;
      this.code = resolvedCode;
      this.details = details;
      this.resolution = reg?.resolution;
      this.category = reg?.category ?? "INTERNAL";
      this.severity = reg?.severity ?? "medium";
      this.timestamp = new Date().toISOString();
    } else {
      const opts = statusCodeOrOptions;
      const reg = ErrorCodeRegistry[opts.code];
      super(opts.message ?? reg?.message ?? "An unexpected error occurred.", {
        cause: opts.cause
      });
      this.name = "ApplicationError";
      this.statusCode = opts.statusCode ?? reg?.status ?? 500;
      this.code = opts.code;
      this.details = opts.details;
      this.resolution = opts.resolution ?? reg?.resolution;
      this.category = opts.category ?? reg?.category ?? "INTERNAL";
      this.severity = opts.severity ?? reg?.severity ?? "medium";
      this.provider = opts.provider;
      this.timestamp = new Date().toISOString();
    }
  }
}

// Backward-compatible alias
export class AppError extends ApplicationError {}

function getTraceIdentifiers(request?: Request): {
  requestId: string;
  correlationId: string;
} {
  const safeIdentifier = (value: string | null | undefined): string | null => {
    const candidate = value?.trim();
    return candidate &&
      candidate.length <= 128 &&
      /^[A-Za-z0-9._:-]+$/.test(candidate)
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

function getRequestMetadata(request?: Request): {
  method?: string;
  endpoint?: string;
} {
  if (!request) return {};
  try {
    const url = new URL(request.url);
    return { method: request.method, endpoint: url.pathname };
  } catch {
    return { method: request.method };
  }
}

export function createErrorResponse(
  status: number,
  code: string,
  message: string,
  details: unknown,
  requestId: string,
  correlationId: string,
  options?: {
    resolution?: string;
    category?: ErrorCategory;
  }
): NextResponse {
  const reg = ErrorCodeRegistry[code];
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        details,
        resolution: options?.resolution ?? reg?.resolution ?? null,
        category: options?.category ?? reg?.category ?? "INTERNAL",
        referenceId: requestId,
        correlationId,
        timestamp: new Date().toISOString()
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
  const { method, endpoint } = getRequestMetadata(context.request);

  if (error instanceof ApplicationError) {
    if (error.statusCode >= 500 || error.severity === "high" || error.severity === "critical") {
      StructuredLogger.logError({
        level: "error",
        code: error.code,
        category: error.category,
        severity: error.severity,
        referenceId: requestId,
        requestId,
        correlationId,
        operation: context.operation ?? "api.unknown",
        statusCode: error.statusCode,
        message: error.message,
        method,
        endpoint,
        userId: context.userId,
        workspaceId: context.workspaceId,
        jobId: context.jobId,
        provider: error.provider ?? context.provider,
        technical: getSanitizedTechnicalDetails(error),
        stack: error.stack
      });
    }

    return createErrorResponse(
      error.statusCode,
      error.code,
      error.message,
      error.details ?? null,
      requestId,
      correlationId,
      {
        resolution: error.resolution,
        category: error.category
      }
    );
  }

  if (error instanceof ZodError) {
    return createErrorResponse(
      400,
      "VALIDATION_ERROR",
      ErrorCodeRegistry.VALIDATION_ERROR.message,
      error.flatten(),
      requestId,
      correlationId,
      {
        resolution: ErrorCodeRegistry.VALIDATION_ERROR.resolution,
        category: "VALIDATION"
      }
    );
  }

  const envFailure = ErrorClassifier.classifyEnvironmentError(error);
  const databaseFailure = envFailure
    ? null
    : ErrorClassifier.classifyDatabaseFailure(error);
  const classified = envFailure ?? databaseFailure;
  const fallbackDef =
    ErrorCodeRegistry[context.fallbackCode ?? ""] ??
    ErrorCodeRegistry.INTERNAL_ERROR;

  const code =
    classified?.code ?? context.fallbackCode ?? "INTERNAL_ERROR";
  const status = classified?.status ?? fallbackDef.status ?? 500;
  const category = classified?.category ?? fallbackDef.category;
  const severity = classified?.severity ?? fallbackDef.severity;
  const resolution = classified?.resolution ?? fallbackDef.resolution;
  const message =
    classified?.message ??
    (code === "REGISTRATION_FAILED"
      ? "We could not complete registration. Please try again shortly."
      : code === "AUTHENTICATION_FAILED"
        ? "We could not complete sign-in. Please try again shortly."
        : fallbackDef.message);

  StructuredLogger.logError({
    level: "error",
    code,
    category,
    severity,
    referenceId: requestId,
    requestId,
    correlationId,
    operation: context.operation ?? "api.unknown",
    statusCode: status,
    message,
    method,
    endpoint,
    userId: context.userId,
    workspaceId: context.workspaceId,
    jobId: context.jobId,
    provider: context.provider,
    technical: getSanitizedTechnicalDetails(error),
    stack: error instanceof Error ? error.stack : undefined
  });

  return createErrorResponse(
    status,
    code,
    message,
    null,
    requestId,
    correlationId,
    {
      resolution,
      category
    }
  );
}
