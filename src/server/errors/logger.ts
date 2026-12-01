import type { ErrorCategory, ErrorSeverity } from "./registry";

export interface DiagnosticErrorRecord {
  referenceId: string;
  requestId: string;
  correlationId: string;
  code: string;
  category: ErrorCategory;
  severity: ErrorSeverity;
  message: string;
  operation: string;
  method?: string;
  endpoint?: string;
  statusCode: number;
  userId?: string;
  workspaceId?: string;
  jobId?: string;
  provider?: string;
  timestamp: string;
  technical?: Record<string, unknown>;
}

const MAX_RECENT_ERRORS = 200;
const recentErrors: DiagnosticErrorRecord[] = [];

export const ErrorDiagnosticsStore = {
  record(entry: DiagnosticErrorRecord): void {
    recentErrors.unshift(entry);
    if (recentErrors.length > MAX_RECENT_ERRORS) {
      recentErrors.length = MAX_RECENT_ERRORS;
    }
  },
  getRecent(limit = 50): DiagnosticErrorRecord[] {
    return recentErrors.slice(0, Math.max(1, Math.min(limit, MAX_RECENT_ERRORS)));
  },
  getSummary(): {
    totalRecorded: number;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
  } {
    const byCategory: Record<string, number> = {};
    const bySeverity: Record<string, number> = {};
    for (const err of recentErrors) {
      byCategory[err.category] = (byCategory[err.category] ?? 0) + 1;
      bySeverity[err.severity] = (bySeverity[err.severity] ?? 0) + 1;
    }
    return {
      totalRecorded: recentErrors.length,
      byCategory,
      bySeverity
    };
  },
  clear(): void {
    recentErrors.length = 0;
  }
};

export function redactSensitiveString(input: string): string {
  return input
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "postgresql://[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/(sk|pk|rk|whsec|hf)_[A-Za-z0-9_-]{8,}/gi, "$1_[REDACTED]")
    .replace(/(password|secret|token|api_key|apikey|authorization)=([^&\s]+)/gi, "$1=[REDACTED]");
}

export interface StructuredLogInput {
  level: "error" | "warn" | "info";
  code: string;
  category: ErrorCategory;
  severity: ErrorSeverity;
  referenceId: string;
  requestId: string;
  correlationId: string;
  operation: string;
  statusCode: number;
  message?: string;
  method?: string;
  endpoint?: string;
  userId?: string;
  workspaceId?: string;
  jobId?: string;
  provider?: string;
  technical?: Record<string, unknown>;
  stack?: string;
}

export const StructuredLogger = {
  logError(input: StructuredLogInput): void {
    const timestamp = new Date().toISOString();
    const payload: Record<string, unknown> = {
      level: input.level,
      code: input.code,
      category: input.category,
      severity: input.severity,
      referenceId: input.referenceId,
      requestId: input.requestId,
      correlationId: input.correlationId,
      timestamp,
      operation: input.operation,
      statusCode: input.statusCode,
      ...(input.method ? { method: input.method } : {}),
      ...(input.endpoint ? { endpoint: input.endpoint } : {}),
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      ...(input.jobId ? { jobId: input.jobId } : {}),
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.technical ? { technical: input.technical } : {}),
      ...(input.stack
        ? {
            stack: redactSensitiveString(
              input.stack
                .split("\n")
                .filter((line) => /^\s*at\s/.test(line))
                .join("\n")
            ).slice(0, 2000)
          }
        : {})
    };

    console.error(JSON.stringify(payload));

    ErrorDiagnosticsStore.record({
      referenceId: input.referenceId,
      requestId: input.requestId,
      correlationId: input.correlationId,
      code: input.code,
      category: input.category,
      severity: input.severity,
      message: input.message ?? input.code,
      operation: input.operation,
      method: input.method,
      endpoint: input.endpoint,
      statusCode: input.statusCode,
      userId: input.userId,
      workspaceId: input.workspaceId,
      jobId: input.jobId,
      provider: input.provider,
      timestamp,
      technical: input.technical
    });
  }
};
