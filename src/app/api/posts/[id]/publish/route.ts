import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { enqueuePersistentJob } from "@/server/queue/boss";
import {
  assertOrganicPostSandboxPublishingAllowed,
  executeContentPostPublishing
} from "@/server/services/publishing";

const PublishBodySchema = z
  .object({
    backgroundQueue: z.boolean().optional(),
    idempotencyKey: z.string().max(120).optional()
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );
    const rawJson = await req.json().catch(() => ({}));
    const body = PublishBodySchema.parse(rawJson) || {};

    if (body.backgroundQueue) {
      // Reject unapproved or live destinations before queueing. The worker
      // repeats this check immediately before execution to prevent bypasses.
      await assertOrganicPostSandboxPublishingAllowed({
        organizationId,
        contentPostId: id
      });
      const singletonKey = body.idempotencyKey || `publish-bg:${id}`;
      const jobId = await enqueuePersistentJob({
        queue: "content-publishing",
        singletonKey,
        payload: {
          organizationId,
          contentPostId: id,
          idempotencyKey: singletonKey,
          actorUserId: auth.user.id
        }
      });

      return NextResponse.json(
        {
          status: "QUEUED",
          jobId,
          message: "Queued on persistent content-publishing worker."
        },
        { status: 202 }
      );
    }

    const result = await executeContentPostPublishing({
      organizationId,
      contentPostId: id,
      idempotencyKey: body.idempotencyKey,
      actorUserId: auth.user.id
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
