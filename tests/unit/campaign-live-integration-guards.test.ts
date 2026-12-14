import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    organization: { findUniqueOrThrow: vi.fn() },
    campaign: { findFirst: vi.fn(), update: vi.fn() },
    platformCampaignReference: { findUnique: vi.fn() }
  },
  adapter: {
    createCampaign: vi.fn(),
    pauseCampaign: vi.fn()
  }
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/providers/ads/adapters", () => ({
  getAdvertisingProvider: () => mocks.adapter
}));

import {
  activatePaidCampaign,
  emergencyPauseCampaign
} from "@/server/services/campaigns";

const liveCampaign = {
  id: "campaign-live-1",
  organizationId: "org-a",
  name: "Live account campaign draft",
  platforms: [
    {
      id: "campaign-platform-live-1",
      provider: "META_ADS",
      advertisingAccountId: "ad-account-live-1",
      advertisingAccount: {
        id: "ad-account-live-1",
        status: "ACTIVE",
        isSandbox: false,
        encryptedAccessToken: "encrypted-token"
      },
      platformCampaignRef: null
    }
  ]
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.organization.findUniqueOrThrow.mockResolvedValue({
    id: "org-a",
    emergencyStopActive: false
  });
  mocks.prisma.campaign.findFirst.mockResolvedValue(liveCampaign);
});

describe("fail-closed live advertising operations", () => {
  it("rejects direct service activation for a live account before approval lookups or adapter calls", async () => {
    await expect(
      activatePaidCampaign({
        organizationId: "org-a",
        campaignId: "campaign-live-1",
        actorUserId: "user-a"
      })
    ).rejects.toMatchObject({
      code: "LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE",
      statusCode: 503
    });

    expect(mocks.adapter.createCampaign).not.toHaveBeenCalled();
    expect(mocks.prisma.campaign.update).not.toHaveBeenCalled();
  });

  it("does not claim a live campaign was paused when the provider pause flow is unverified", async () => {
    await expect(
      emergencyPauseCampaign({
        organizationId: "org-a",
        campaignId: "campaign-live-1",
        actorUserId: "user-a",
        reason: "Safety check"
      })
    ).rejects.toMatchObject({
      code: "LIVE_AD_CAMPAIGN_PAUSE_UNAVAILABLE",
      statusCode: 503
    });

    expect(mocks.adapter.pauseCampaign).not.toHaveBeenCalled();
    expect(mocks.prisma.campaign.update).not.toHaveBeenCalled();
  });
});
