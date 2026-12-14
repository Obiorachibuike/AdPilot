import "@/server/env";
import { PgBoss } from "pg-boss";

export const AI_GENERATION_JOB_EXPIRE_SECONDS = 900;

export const ADPILOT_QUEUES = [
  "ai-generation",
  "creative-generation",
  "media-processing",
  "content-adaptation",
  "content-publishing",
  "scheduled-publishing",
  "campaign-validation",
  "campaign-publishing",
  "campaign-monitoring",
  "analytics-sync",
  "optimization",
  "billing",
  "notifications",
  "maintenance"
] as const;

export type AdPilotQueueName = (typeof ADPILOT_QUEUES)[number];

const globalBoss = globalThis as unknown as {
  pgBossInstance?: PgBoss;
  pgBossStarted?: Promise<PgBoss>;
};

export async function getPgBoss(): Promise<PgBoss> {
  if (globalBoss.pgBossStarted) {
    return globalBoss.pgBossStarted;
  }

  const connectionString =
    process.env.DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:5433/adpilot";

  globalBoss.pgBossStarted = (async () => {
    const boss = new PgBoss({
      connectionString,
      schema: "pgboss"
    });
    boss.on("error", (err) => {
      console.error("[AdPilot pg-boss Error]", err);
    });
    await boss.start();

    for (const queueName of ADPILOT_QUEUES) {
      const dlqName = `${queueName}-dlq`;
      await boss.createQueue(dlqName).catch(() => {});
      await boss
        .createQueue(queueName, {
          retryLimit: 3,
          retryDelay: 5,
          retryBackoff: true,
          deadLetter: dlqName
        })
        .catch(() => {});
    }

    globalBoss.pgBossInstance = boss;
    return boss;
  })();

  return globalBoss.pgBossStarted;
}

export async function enqueuePersistentJob<T extends object>(params: {
  queue: AdPilotQueueName;
  payload: T;
  singletonKey?: string;
  startAfter?: Date;
}): Promise<string | null> {
  const boss = await getPgBoss();
  const options = {
    singletonKey: params.singletonKey,
    retryLimit: 3,
    retryDelay: 5,
    retryBackoff: true,
    ...(params.queue === "ai-generation"
      ? { expireInSeconds: AI_GENERATION_JOB_EXPIRE_SECONDS }
      : {}),
    ...(params.startAfter ? { startAfter: params.startAfter } : {})
  };

  if (params.queue === "ai-generation" && params.singletonKey) {
    // Use pg-boss's upsert path for pending queue-level dedupe. The database job
    // key and worker compare-and-set claim remain the authoritative safeguards.
    const result = await boss.upsert(params.queue, params.payload, options);
    return result.jobs[0] ?? null;
  }

  if (params.startAfter) {
    return boss.sendAfter(
      params.queue,
      params.payload,
      options,
      params.startAfter
    );
  }
  return boss.send(params.queue, params.payload, options);
}
