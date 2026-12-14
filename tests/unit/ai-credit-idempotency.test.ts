import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = { balance: 10, used: 0, usage: null as null | Record<string, unknown> };
  const tx = {
    subscription: {
      findUnique: vi.fn(),
      updateMany: vi.fn()
    },
    usageRecord: {
      findUnique: vi.fn(),
      create: vi.fn()
    }
  };
  const prisma = {
    $transaction: vi.fn(),
    subscription: { findUnique: vi.fn() },
    usageRecord: { findUnique: vi.fn() }
  };
  return { state, tx, prisma };
});

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));

import { consumeOrganizationAiCredits } from "@/server/services/ai";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.balance = 10;
  mocks.state.used = 0;
  mocks.state.usage = null;
  mocks.prisma.$transaction.mockImplementation(
    async (callback: (tx: typeof mocks.tx) => Promise<unknown>) =>
      callback(mocks.tx)
  );
  mocks.tx.usageRecord.findUnique.mockImplementation(async () =>
    mocks.state.usage ? { id: "usage-1" } : null
  );
  mocks.tx.subscription.findUnique.mockImplementation(async () => ({
    id: "sub-1",
    aiCreditsBalance: mocks.state.balance,
    plan: { name: "Starter" }
  }));
  mocks.tx.subscription.updateMany.mockImplementation(async (args) => {
    const required = args.where.aiCreditsBalance.gte as number;
    if (mocks.state.balance < required) return { count: 0 };
    mocks.state.balance -= args.data.aiCreditsBalance.decrement as number;
    mocks.state.used += args.data.aiCreditsUsedThisPeriod.increment as number;
    return { count: 1 };
  });
  mocks.tx.usageRecord.create.mockImplementation(async ({ data }) => {
    mocks.state.usage = data;
    return { id: "usage-1", ...data };
  });
  mocks.prisma.usageRecord.findUnique.mockImplementation(async () =>
    mocks.state.usage ? { id: "usage-1" } : null
  );
});

describe("AI credit ledger idempotency", () => {
  it("charges once when the same generation job is retried", async () => {
    const params = {
      organizationId: "org-a",
      userId: "user-a",
      credits: 2,
      operation: "ad_creation",
      idempotencyKey: "ai-generation:job-1"
    };

    await consumeOrganizationAiCredits(params);
    await consumeOrganizationAiCredits(params);

    expect(mocks.state.balance).toBe(8);
    expect(mocks.state.used).toBe(2);
    expect(mocks.tx.usageRecord.create).toHaveBeenCalledTimes(1);
    expect(mocks.state.usage).toMatchObject({
      organizationId: "org-a",
      idempotencyKey: "ai-generation:job-1",
      creditsCharged: 2
    });
  });

  it("uses a conditional balance debit and rejects insufficient credits without overdraw", async () => {
    mocks.state.balance = 1;

    await expect(
      consumeOrganizationAiCredits({
        organizationId: "org-a",
        credits: 2,
        operation: "ad_creation",
        idempotencyKey: "ai-generation:job-2"
      })
    ).rejects.toMatchObject({
      code: "AI_INSUFFICIENT_CREDITS",
      statusCode: 402
    });

    expect(mocks.state.balance).toBe(1);
    expect(mocks.tx.usageRecord.create).not.toHaveBeenCalled();
    expect(mocks.tx.subscription.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "sub-1",
          aiCreditsBalance: { gte: 2 }
        }
      })
    );
  });
});
