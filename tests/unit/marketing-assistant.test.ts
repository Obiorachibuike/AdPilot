import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    brand: { findMany: vi.fn() },
    socialAccount: { findMany: vi.fn() },
    contentPost: { count: vi.fn() },
    campaign: { findMany: vi.fn() },
    performanceMetric: { findMany: vi.fn() },
    subscription: { updateMany: vi.fn() },
    usageRecord: { create: vi.fn() },
    aIModel: { findMany: vi.fn() }
  },
  requestAiProviderJson: vi.fn()
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/services/ai-provider-gateway", () => ({
  requestAiProviderJson: mocks.requestAiProviderJson
}));

import { runMarketingAssistantTurn } from "@/server/services/ai";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.brand.findMany.mockResolvedValue([{ name: "Acme Studio" }]);
  mocks.prisma.socialAccount.findMany.mockResolvedValue([
    { accountName: "Acme Instagram" }
  ]);
  mocks.prisma.contentPost.count.mockResolvedValue(2);
  mocks.prisma.campaign.findMany.mockResolvedValue([{ id: "campaign-1" }]);
  mocks.prisma.performanceMetric.findMany.mockResolvedValue([]);
});

describe("workspace-backed marketing assistant", () => {
  it("summarizes only recorded organization data and does not call AI or debit credits", async () => {
    const result = await runMarketingAssistantTurn({
      organizationId: "org-a",
      message: "Analyze my campaign performance"
    });

    expect(result.reply).toContain("Acme Studio's workspace");
    expect(result.reply).toContain("no platform-reported or verified attribution metrics");
    expect(result.reply).toContain("1 campaign(s) and 2 post(s)");
    expect(result.suggestedAction).toMatchObject({
      type: "REVIEW_ANALYTICS",
      href: "/dashboard/analytics",
      requiresApproval: true
    });
    expect(mocks.prisma.brand.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org-a" } })
    );
    expect(mocks.prisma.socialAccount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: "org-a", isSelected: true }
      })
    );
    expect(mocks.prisma.contentPost.count).toHaveBeenCalledWith({
      where: { organizationId: "org-a" }
    });
    expect(mocks.prisma.campaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org-a" } })
    );
    expect(mocks.prisma.performanceMetric.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: "org-a" } })
    );
    expect(mocks.prisma.subscription.updateMany).not.toHaveBeenCalled();
    expect(mocks.prisma.usageRecord.create).not.toHaveBeenCalled();
    expect(mocks.prisma.aIModel.findMany).not.toHaveBeenCalled();
    expect(mocks.requestAiProviderJson).not.toHaveBeenCalled();
  });

  it("labels its generic responses as fixed-rule guidance rather than free-form AI", async () => {
    const result = await runMarketingAssistantTurn({
      organizationId: "org-a",
      message: "What can you do?"
    });

    expect(result.reply).toContain("fixed workflow rules");
    expect(result.reply).toContain("does not perform free-form AI generation");
    expect(result.contextSummary).toMatchObject({
      brandName: "Acme Studio",
      connectedSocialAccounts: 1,
      existingPosts: 2,
      campaigns: 1
    });
  });
});
