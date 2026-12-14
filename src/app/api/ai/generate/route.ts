import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { GenerateAdRequestSchema } from "@/server/schemas/ai-generation";
import { createAndEnqueueAdvertisementGeneration } from "@/server/services/generation-jobs";

const IdempotencyKeySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

export async function POST(req: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      throw new AppError(
        400,
        "VALIDATION_ERROR",
        "The request body must contain valid JSON."
      );
    }

    const body = GenerateAdRequestSchema.parse(rawBody);
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );
    const headerKey = req.headers.get("Idempotency-Key");
    const idempotencyKey = headerKey
      ? IdempotencyKeySchema.parse(headerKey)
      : undefined;

    const job = await createAndEnqueueAdvertisementGeneration({
      organizationId,
      userId: auth.user.id,
      input: body,
      idempotencyKey
    });

    return NextResponse.json(
      {
        jobId: job.id,
        statusUrl: `/api/ai/generate/${encodeURIComponent(job.id)}`,
        status: job.status,
        progress: job.progress,
        message:
          "Advertisement generation has been accepted by the background worker."
      },
      {
        status: 202,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": "2"
        }
      }
    );
  } catch (err) {
    return handleApiError(err, {
      request: req,
      operation: "ai.generate.enqueue"
    });
  }
}
