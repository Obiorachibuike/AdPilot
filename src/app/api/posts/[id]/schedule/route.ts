import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import { enqueuePersistentJob } from "@/server/queue/boss";
import {
  assertOrganicPostSandboxPublishingAllowed,
  scheduleOrganicContentPost
} from "@/server/services/publishing";

const ScheduleSchema = z.object({
  scheduledAt: z.string().datetime(),
  timezone: z.string().default("UTC"),
  recurrenceRule: z.enum(["NONE", "WEEKLY"]).optional()
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = ScheduleSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const schedule = await scheduleOrganicContentPost({
      organizationId,
      contentPostId: id,
      scheduledById: auth.user.id,
      scheduledAtIso: body.scheduledAt,
      timezone: body.timezone,
      recurrenceRule:
        body.recurrenceRule && body.recurrenceRule !== "NONE"
          ? body.recurrenceRule
          : null
    });

    const jobId = await enqueuePersistentJob({
      queue: "scheduled-publishing",
      singletonKey: `schedule:${schedule.id}`,
      startAfter: schedule.scheduledAt,
      payload: { scheduleId: schedule.id }
    });

    if (jobId) {
      await prisma.publishingSchedule.update({
        where: { id: schedule.id },
        data: { pgBossJobId: jobId }
      });
    }

    return NextResponse.json({ schedule, pgBossJobId: jobId }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = z
      .object({
        scheduleId: z.string(),
        scheduledAt: z.string().datetime(),
        timezone: z.string().optional()
      })
      .parse(await req.json());
    const { organizationId } = await resolveAuthorizedOrgRequest(req, "EDITOR");

    await assertOrganicPostSandboxPublishingAllowed({
      organizationId,
      contentPostId: id
    });

    const existing = await prisma.publishingSchedule.findFirst({
      where: {
        id: body.scheduleId,
        contentPostId: id,
        organizationId,
        status: "ACTIVE"
      }
    });
    if (!existing) {
      throw new AppError(404, "SCHEDULE_NOT_FOUND", "Active schedule not found");
    }
    if (existing.recurrenceRule) {
      throw new AppError(
        409,
        "SANDBOX_RECURRENCE_UNAVAILABLE",
        "Recurring schedules are disabled. Cancel this schedule and create a one-time sandbox test instead."
      );
    }

    const nextUtc = new Date(body.scheduledAt);
    const updated = await prisma.publishingSchedule.update({
      where: { id: existing.id },
      data: {
        scheduledAt: nextUtc,
        ...(body.timezone ? { timezone: body.timezone } : {})
      }
    });

    return NextResponse.json({ schedule: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { organizationId } = await resolveAuthorizedOrgRequest(req, "EDITOR");
    const url = new URL(req.url);
    const scheduleId = url.searchParams.get("scheduleId");

    await prisma.publishingSchedule.updateMany({
      where: {
        contentPostId: id,
        organizationId,
        status: "ACTIVE",
        ...(scheduleId ? { id: scheduleId } : {})
      },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date()
      }
    });

    await prisma.contentPost.updateMany({
      where: { id, organizationId, status: "SCHEDULED" },
      data: { status: "APPROVED" }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
