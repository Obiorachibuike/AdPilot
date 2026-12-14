import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { ErrorCodeRegistry } from "@/server/errors/registry";

const JobIdSchema = z.string().min(1).max(64);

export async function GET(
  req: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId: rawJobId } = await context.params;
    const jobId = JobIdSchema.parse(rawJobId);
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );
    const job = await prisma.generationJob.findFirst({
      where: { id: jobId, organizationId },
      select: {
        id: true,
        operation: true,
        status: true,
        progress: true,
        resultPayload: true,
        errorCode: true,
        errorReferenceId: true,
        errorMessage: true,
        createdAt: true,
        startedAt: true,
        completedAt: true
      }
    });

    if (!job) {
      throw new AppError(
        404,
        "RESOURCE_NOT_FOUND",
        "The generation job could not be found."
      );
    }

    const definition = job.errorCode
      ? ErrorCodeRegistry[job.errorCode]
      : undefined;
    const isTerminal = job.status === "SUCCEEDED" || job.status === "FAILED";
    return NextResponse.json(
      {
        jobId: job.id,
        operation: job.operation,
        status: job.status,
        progress: job.progress,
        result: job.status === "SUCCEEDED" ? job.resultPayload : null,
        error:
          job.status === "FAILED"
            ? {
                code: job.errorCode ?? "AI_GENERATION_FAILED",
                message:
                  job.errorMessage ??
                  definition?.message ??
                  ErrorCodeRegistry.AI_GENERATION_FAILED.message,
                resolution: definition?.resolution ?? null,
                statusCode: definition?.status ?? 502,
                referenceId: job.errorReferenceId
              }
            : null,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          ...(isTerminal ? {} : { "Retry-After": "2" })
        }
      }
    );
  } catch (err) {
    return handleApiError(err, {
      request: req,
      operation: "ai.generate.status"
    });
  }
}
