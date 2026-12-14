import "@/server/env";
import os from "node:os";
import { prisma } from "@/server/db/client";
import { ADPILOT_QUEUES, getPgBoss } from "@/server/queue/boss";
import {
  generateAiAdvertisementPackage,
  generateOptimizationRecommendations,
  generatePlatformAdaptations,
  type GenerateAiAdsInput
} from "@/server/services/ai";
import { processAdvertisementGenerationJob } from "@/server/services/generation-jobs";
import {
  processVideoWithFfmpeg,
  renderStoryboardVideoWithFfmpeg,
  renderStudioAdvertisementImage,
  transformImageWithSharp
} from "@/server/services/media";
import {
  executeContentPostPublishing,
  processDueScheduledPosts
} from "@/server/services/publishing";
import { activatePaidCampaign } from "@/server/services/campaigns";
import { createNotification } from "@/server/services/notifications";
import type { SocialProviderKey } from "@/server/providers/capabilities";

async function recordWorkerHeartbeat(status: string) {
  try {
    await prisma.systemSetting.upsert({
      where: { key: "worker.heartbeat" },
      update: {
        value: {
          hostname: os.hostname(),
          pid: process.pid,
          status,
          queues: [...ADPILOT_QUEUES],
          updatedAt: new Date().toISOString()
        }
      },
      create: {
        key: "worker.heartbeat",
        category: "WORKER",
        description: "Dedicated pg-boss worker heartbeat",
        value: {
          hostname: os.hostname(),
          pid: process.pid,
          status,
          queues: [...ADPILOT_QUEUES],
          updatedAt: new Date().toISOString()
        }
      }
    });
  } catch (err) {
    console.error("[AdPilot Worker] Heartbeat write warning:", err);
  }
}

export async function startWorker() {
  const boss = await getPgBoss();

  await boss.work<{
    generationJobId?: string;
    input?: GenerateAiAdsInput;
  }>("ai-generation", async (jobs) => {
    for (const job of jobs) {
      if (job.data.generationJobId) {
        await processAdvertisementGenerationJob({
          generationJobId: job.data.generationJobId,
          pgBossJobId: job.id,
          retryCount: job.retryCount,
          retryLimit: 3
        });
        continue;
      }

      // Preserve queued payloads created before the shared generation-job migration.
      if (job.data.input) {
        const result = await generateAiAdvertisementPackage(job.data.input);
        await createNotification({
          organizationId: job.data.input.organizationId,
          userId: job.data.input.userId,
          type: "AI_COMPLETE",
          title: "AI advertisement generation complete",
          message: `Generated ${result.adPackage.variations.length} variations ready for review.`,
          actionUrl: "/dashboard/create-ad"
        });
      }
    }
  });

  await boss.work<{
    kind: "STUDIO_IMAGE" | "STORYBOARD_VIDEO";
    payload: Record<string, unknown>;
  }>("creative-generation", async (jobs) => {
    for (const job of jobs) {
      if (job.data.kind === "STUDIO_IMAGE") {
        await renderStudioAdvertisementImage(
          job.data.payload as Parameters<typeof renderStudioAdvertisementImage>[0]
        );
      } else if (job.data.kind === "STORYBOARD_VIDEO") {
        await renderStoryboardVideoWithFfmpeg(
          job.data.payload as Parameters<typeof renderStoryboardVideoWithFfmpeg>[0]
        );
      }
    }
  });

  await boss.work<{
    kind: "IMAGE_SHARP" | "VIDEO_FFMPEG";
    payload: Record<string, unknown>;
  }>("media-processing", async (jobs) => {
    for (const job of jobs) {
      if (job.data.kind === "IMAGE_SHARP") {
        await transformImageWithSharp(
          job.data.payload as Parameters<typeof transformImageWithSharp>[0]
        );
      } else if (job.data.kind === "VIDEO_FFMPEG") {
        await processVideoWithFfmpeg(
          job.data.payload as Parameters<typeof processVideoWithFfmpeg>[0]
        );
      }
    }
  });

  await boss.work<{
    organizationId: string;
    userId: string;
    caption: string;
    headline?: string;
    platforms: SocialProviderKey[];
  }>("content-adaptation", async (jobs) => {
    for (const job of jobs) {
      await generatePlatformAdaptations(job.data);
    }
  });

  await boss.work<{
    organizationId: string;
    contentPostId: string;
    idempotencyKey?: string;
    actorUserId?: string;
  }>("content-publishing", async (jobs) => {
    for (const job of jobs) {
      await executeContentPostPublishing(job.data);
    }
  });

  await boss.work<{
    scheduleId?: string;
  }>("scheduled-publishing", async () => {
    await processDueScheduledPosts(new Date());
  });

  await boss.work<{ organizationId: string; campaignId: string }>(
    "campaign-validation",
    async () => {
      // Validated through provider capabilities
    }
  );

  await boss.work<{
    organizationId: string;
    campaignId: string;
    actorUserId?: string;
  }>("campaign-publishing", async (jobs) => {
    for (const job of jobs) {
      await activatePaidCampaign(job.data);
    }
  });

  await boss.work<{ organizationId: string }>(
    "campaign-monitoring",
    async (jobs) => {
      for (const job of jobs) {
        const budgets = await prisma.campaignBudget.findMany({
          where: { organizationId: job.data.organizationId },
          include: { campaign: true }
        });
        for (const b of budgets) {
          if (Number(b.spentAmount) >= Number(b.amount) * 0.9) {
            await createNotification({
              organizationId: job.data.organizationId,
              type: "BUDGET_LIMIT",
              title: `Budget threshold alert: ${b.campaign.name}`,
              message: `Campaign "${b.campaign.name}" has reached 90% of its configured ${b.budgetType.toLowerCase()} budget.`,
              actionUrl: "/dashboard/campaigns"
            });
          }
        }
      }
    }
  );

  await boss.work<{ organizationId: string }>("analytics-sync", async (jobs) => {
    for (const job of jobs) {
      await createNotification({
        organizationId: job.data.organizationId,
        type: "ANALYTICS_READY",
        title: "Analytics synchronized",
        message: "Latest organic and paid performance reports are ready.",
        actionUrl: "/dashboard/analytics"
      });
    }
  });

  await boss.work<{ organizationId: string }>("optimization", async (jobs) => {
    for (const job of jobs) {
      await generateOptimizationRecommendations(job.data.organizationId);
    }
  });

  await boss.work<{ organizationId: string }>("billing", async () => {
    // Subscription renewal & failed payment retry hook
  });

  await boss.work<{
    organizationId: string;
    title: string;
    message: string;
  }>("notifications", async (jobs) => {
    for (const job of jobs) {
      await createNotification({
        organizationId: job.data.organizationId,
        type: "AD_READY",
        title: job.data.title,
        message: job.data.message
      });
    }
  });

  await boss.work("maintenance", async () => {
    await prisma.userSession.deleteMany({
      where: { expiresAt: { lt: new Date() } }
    });
  });

  await recordWorkerHeartbeat("ONLINE");

  const pollIntervalMs =
    Math.max(1, Number(process.env.WORKER_POLL_INTERVAL_SECONDS || 2)) * 1000;

  const timer = setInterval(async () => {
    try {
      await processDueScheduledPosts(new Date());
      await recordWorkerHeartbeat("ONLINE");
    } catch (err) {
      console.error("[AdPilot Worker] Schedule sweep error:", err);
    }
  }, pollIntervalMs);

  console.log(
    `[AdPilot Worker] Online. Listening on ${ADPILOT_QUEUES.length} persistent pg-boss queues.`
  );

  const shutdown = async () => {
    clearInterval(timer);
    await recordWorkerHeartbeat("OFFLINE");
    await boss.stop();
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  return { boss, shutdown };
}

if (require.main === module) {
  startWorker().catch((err) => {
    console.error("[AdPilot Worker] Fatal startup error:", err);
    process.exit(1);
  });
}
