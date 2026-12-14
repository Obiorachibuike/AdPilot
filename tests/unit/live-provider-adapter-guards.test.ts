import { afterEach, describe, expect, it, vi } from "vitest";
import { getAdvertisingProvider } from "@/server/providers/ads/adapters";
import { getSocialPublishingProvider } from "@/server/providers/social/adapters";
import type { UnifiedCampaign } from "@/server/providers/ads/types";
import type { UnifiedPost } from "@/server/providers/social/types";

const livePost: UnifiedPost = {
  postId: "post-live",
  organizationId: "org-a",
  accountExternalId: "account-live",
  accessToken: "test-token",
  isSandbox: false,
  caption: "A prepared post",
  hashtags: [],
  format: "TEXT_POST",
  mediaAssets: []
};

const liveCampaign: UnifiedCampaign = {
  campaignId: "campaign-live",
  organizationId: "org-a",
  accountExternalId: "ad-account-live",
  accessToken: "test-token",
  isSandbox: false,
  name: "Prepared campaign",
  objective: "SALES",
  budgetType: "DAILY",
  budgetAmountUsd: 50,
  biddingStrategy: "LOWEST_COST",
  placements: [],
  adGroups: [],
  creatives: []
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("provider adapter fail-closed boundary", () => {
  it("does not call a social provider for a live post", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getSocialPublishingProvider("LINKEDIN").publishPost(livePost)
    ).rejects.toMatchObject({ code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not call an advertising provider for a live campaign", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getAdvertisingProvider("META_ADS").createCampaign(liveCampaign)
    ).rejects.toMatchObject({
      code: "LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE"
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not fabricate a live post-status response", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      getSocialPublishingProvider("LINKEDIN").getPostStatus("live-post-id")
    ).rejects.toMatchObject({ code: "LIVE_SOCIAL_INTEGRATION_UNAVAILABLE" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not return an empty live-account discovery as if the provider returned no accounts", async () => {
    await expect(
      getAdvertisingProvider("META_ADS").getAccounts("test-token", false)
    ).rejects.toMatchObject({ code: "LIVE_AD_INTEGRATION_UNAVAILABLE" });
  });

  it("does not report empty live analytics or a successful no-op disconnect", async () => {
    const adapter = getAdvertisingProvider("META_ADS");
    await expect(
      adapter.getInsights({
        accountExternalId: "live-account",
        dateFrom: new Date("2026-01-01T00:00:00.000Z"),
        dateTo: new Date("2026-01-02T00:00:00.000Z"),
        accessToken: "test-token",
        isSandbox: false
      })
    ).rejects.toMatchObject({ code: "LIVE_AD_INTEGRATION_UNAVAILABLE" });
    await expect(adapter.disconnect("test-token", false)).rejects.toMatchObject({
      code: "LIVE_AD_INTEGRATION_UNAVAILABLE"
    });
  });

  it("labels sandbox status as simulation instead of external publication", async () => {
    const status = await getSocialPublishingProvider("LINKEDIN").getPostStatus(
      "sbx_linkedin_123",
      undefined,
      true
    );

    expect(status.status).toBe("SANDBOX_SIMULATED");
  });

  it("disables sandbox simulations in production even when the flag is set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_SANDBOX_PROVIDERS", "true");

    expect(
      await getSocialPublishingProvider("LINKEDIN").connect({ sandbox: true })
    ).toMatchObject({ connected: false, isSandbox: false });
    await expect(
      getSocialPublishingProvider("LINKEDIN").getPostStatus(
        "sbx_linkedin_123",
        undefined,
        true
      )
    ).rejects.toMatchObject({ code: "SANDBOX_DISABLED_IN_PRODUCTION" });
  });
});
