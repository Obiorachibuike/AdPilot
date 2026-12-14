import crypto from "node:crypto";
import { AppError } from "@/server/errors";
import {
  ADS_CAPABILITY_REGISTRY,
  isProviderCredentialsConfigured,
  type AdsProviderKey,
  type PlatformCapabilities
} from "@/server/providers/capabilities";
import type {
  AdAccountInfo,
  AdsConnectionResult,
  AdsValidationResult,
  AdvertisingProvider,
  CampaignChanges,
  CampaignPublishResult,
  CreativeAssetInput,
  InsightsQuery,
  NormalizedInsights,
  UnifiedCampaign,
  UploadedCreative
} from "@/server/providers/ads/types";
import { generatePkcePair } from "@/server/security/crypto";
import {
  isSandboxProviderSimulationEnabled,
  liveAdCampaignActivationUnavailable,
  liveAdCampaignPauseUnavailable,
  liveAdIntegrationUnavailable
} from "@/server/providers/integration-safety";

abstract class BaseAdvertisingAdapter implements AdvertisingProvider {
  abstract readonly providerKey: AdsProviderKey;

  async getCapabilities(): Promise<PlatformCapabilities> {
    return ADS_CAPABILITY_REGISTRY[this.providerKey];
  }

  async connect(params?: {
    redirectUri?: string;
    sandbox?: boolean;
  }): Promise<AdsConnectionResult> {
    const cap = ADS_CAPABILITY_REGISTRY[this.providerKey];
    const pkce = generatePkcePair();

    if (params?.sandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        return {
          provider: this.providerKey,
          connected: false,
          isSandbox: false,
          message:
            "Sandbox ad accounts are disabled in production. Configure an approved live integration."
        };
      }
      return {
        provider: this.providerKey,
        connected: true,
        oauthState: pkce.state,
        isSandbox: true,
        message: `Connected ${cap.displayName} in Development Sandbox mode.`
      };
    }

    if (!isProviderCredentialsConfigured(cap.requiredEnvVars)) {
      return {
        provider: this.providerKey,
        connected: false,
        isSandbox: false,
        message: `Live ${cap.displayName} account linking is unavailable until the required provider credentials and a verified OAuth flow are configured.`
      };
    }

    throw new AppError({
      statusCode: 503,
      code: "OAUTH_CALLBACK_UNAVAILABLE",
      message: `Live ${cap.displayName} account linking is unavailable because the server-side OAuth callback and token-exchange flow is not implemented.`,
      resolution:
        "Use the explicitly labelled non-production sandbox or wait until provider-specific callback handling is implemented and verified."
    });
  }

  async getAccounts(
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<AdAccountInfo[]> {
    const cap = ADS_CAPABILITY_REGISTRY[this.providerKey];
    if (isSandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        throw new AppError(
          503,
          "SANDBOX_DISABLED_IN_PRODUCTION",
          "Sandbox advertising-account discovery is disabled in this environment."
        );
      }
      const slug = this.providerKey.toLowerCase();
      return [
        {
          externalAccountId: `sbx_ad_acct_${slug}_01`,
          accountName: `${cap.displayName} [Dev Sandbox]`,
          currency: "USD",
          timezone: "UTC"
        }
      ];
    }
    void accessToken;
    throw liveAdIntegrationUnavailable(
      this.providerKey,
      "live account discovery"
    );
  }

  async validateCampaign(
    campaign: UnifiedCampaign
  ): Promise<AdsValidationResult> {
    const cap = ADS_CAPABILITY_REGISTRY[this.providerKey];
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!cap.supportedObjectives.includes(campaign.objective)) {
      errors.push(
        `${cap.displayName} does not support objective "${campaign.objective}". Supported: ${cap.supportedObjectives.join(", ")}.`
      );
    }

    if (
      campaign.budgetType === "DAILY" &&
      campaign.budgetAmountUsd < cap.minDailyBudgetUsd
    ) {
      errors.push(
        `Daily budget ($${campaign.budgetAmountUsd}) is below ${cap.displayName} minimum ($${cap.minDailyBudgetUsd}/day).`
      );
    }

    for (const placement of campaign.placements) {
      if (!cap.supportedPlacements.includes(placement)) {
        warnings.push(
          `Placement ${placement} is not native to ${cap.displayName}; platform defaults will be applied.`
        );
      }
    }

    for (const cr of campaign.creatives) {
      if (!cap.supportedCreativeTypes.includes(cr.creativeType)) {
        errors.push(
          `${cap.displayName} does not support creative type ${cr.creativeType}.`
        );
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  async uploadCreative(
    asset: CreativeAssetInput,
    _accessToken: string,
    isSandbox = false
  ): Promise<UploadedCreative> {
    if (!isSandbox) {
      throw liveAdIntegrationUnavailable(this.providerKey, "creative upload");
    }
    if (!isSandboxProviderSimulationEnabled()) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox creative simulation is disabled in this environment."
      );
    }
    return {
      externalCreativeId: `sbx_cr_${this.providerKey.toLowerCase()}_${asset.id.slice(0, 10)}`,
      provider: this.providerKey
    };
  }

  async createCampaign(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    if (!campaign.isSandbox) {
      throw liveAdCampaignActivationUnavailable(this.providerKey);
    }

    const validation = await this.validateCampaign(campaign);
    if (!validation.valid) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: "CAMPAIGN_VALIDATION_FAILED",
        errorMessage: validation.errors.join(" ")
      };
    }

    if (campaign.isSandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        return {
          success: false,
          provider: this.providerKey,
          errorCode: "SANDBOX_DISABLED_IN_PRODUCTION",
          errorMessage:
            "Sandbox advertising accounts cannot create live paid campaigns in production."
        };
      }
      const hash = crypto
        .createHash("sha256")
        .update(`${campaign.campaignId}:${this.providerKey}:${campaign.accountExternalId}`)
        .digest("hex")
        .slice(0, 10);

      return {
        success: true,
        provider: this.providerKey,
        externalCampaignId: `sbx_camp_${this.providerKey.toLowerCase()}_${hash}`,
        externalAdGroupIds: campaign.adGroups.map(
          (ag, idx) => `sbx_adgrp_${hash}_${idx + 1}`
        ),
        externalAdIds: campaign.creatives.map(
          (_cr, idx) => `sbx_ad_${hash}_${idx + 1}`
        )
      };
    }

    throw liveAdCampaignActivationUnavailable(this.providerKey);
  }

  protected abstract createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult>;

  async pauseCampaign(
    _id: string,
    _accessToken?: string,
    isSandbox = false
  ): Promise<void> {
    if (isSandbox) {
      throw new AppError(
        409,
        "SANDBOX_AD_CAMPAIGN_ACTION_UNAVAILABLE",
        "A sandbox campaign is a local simulation and has no external state to pause."
      );
    }
    throw liveAdCampaignPauseUnavailable(this.providerKey);
  }

  async resumeCampaign(
    _id: string,
    _accessToken?: string,
    isSandbox = false
  ): Promise<void> {
    if (isSandbox) {
      throw new AppError(
        409,
        "SANDBOX_AD_CAMPAIGN_ACTION_UNAVAILABLE",
        "A sandbox campaign is a local simulation and has no external state to resume."
      );
    }
    throw liveAdIntegrationUnavailable(this.providerKey, "campaign resume");
  }

  async updateCampaign(
    _id: string,
    _changes: CampaignChanges,
    _accessToken?: string,
    isSandbox = false
  ): Promise<void> {
    if (isSandbox) {
      throw new AppError(
        409,
        "SANDBOX_AD_CAMPAIGN_ACTION_UNAVAILABLE",
        "A sandbox campaign is a local simulation and has no external state to update."
      );
    }
    throw liveAdIntegrationUnavailable(this.providerKey, "campaign update");
  }

  async getInsights(query: InsightsQuery): Promise<NormalizedInsights[]> {
    if (query.isSandbox && isSandboxProviderSimulationEnabled()) return [];
    if (query.isSandbox) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox advertising insights are disabled in this environment."
      );
    }
    throw liveAdIntegrationUnavailable(this.providerKey, "campaign insights");
  }

  async disconnect(_accessToken?: string, isSandbox = false): Promise<void> {
    if (isSandbox && isSandboxProviderSimulationEnabled()) return;
    if (isSandbox) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox advertising disconnect simulation is disabled in this environment."
      );
    }
    throw liveAdIntegrationUnavailable(this.providerKey, "disconnect");
  }
}

class MetaAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "META_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const actId = campaign.accountExternalId.startsWith("act_")
      ? campaign.accountExternalId
      : `act_${campaign.accountExternalId}`;
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(actId)}/campaigns`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: campaign.name,
          objective: `OUTCOME_${campaign.objective}`,
          status: "ACTIVE",
          special_ad_categories: [],
          access_token: campaign.accessToken
        })
      }
    );
    const json = (await res.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.error?.message || "Meta Marketing API campaign creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: json.id,
      externalAdGroupIds: [],
      externalAdIds: []
    };
  }
}

class TikTokAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "TIKTOK_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const res = await fetch(
      "https://business-api.tiktok.com/open_api/v1.3/campaign/create/",
      {
        method: "POST",
        headers: {
          "Access-Token": campaign.accessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          advertiser_id: campaign.accountExternalId,
          campaign_name: campaign.name,
          objective_type: campaign.objective,
          budget_mode:
            campaign.budgetType === "DAILY" ? "BUDGET_MODE_DAY" : "BUDGET_MODE_TOTAL",
          budget: campaign.budgetAmountUsd
        })
      }
    );
    const json = (await res.json()) as {
      data?: { campaign_id?: string };
      message?: string;
    };
    if (!res.ok || !json.data?.campaign_id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.message || "TikTok Marketing API error"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: json.data.campaign_id
    };
  }
}

class GoogleAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "GOOGLE_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const customerId = campaign.accountExternalId.replace(/-/g, "");
    const res = await fetch(
      `https://googleads.googleapis.com/v18/customers/${encodeURIComponent(customerId)}/campaigns:mutate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${campaign.accessToken}`,
          "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN || "",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          operations: [
            {
              create: {
                name: campaign.name,
                status: "ENABLED",
                advertisingChannelType: campaign.placements.some((p) =>
                  p.startsWith("YOUTUBE")
                )
                  ? "VIDEO"
                  : "SEARCH"
              }
            }
          ]
        })
      }
    );
    const json = (await res.json()) as {
      results?: Array<{ resourceName?: string }>;
      error?: { message?: string };
    };
    const resourceName = json.results?.[0]?.resourceName;
    if (!res.ok || !resourceName) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.error?.message || "Google Ads API v18 mutate failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: resourceName
    };
  }
}

class LinkedInAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "LINKEDIN_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const res = await fetch("https://api.linkedin.com/rest/adCampaigns", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${campaign.accessToken}`,
        "LinkedIn-Version": "202411",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        account: campaign.accountExternalId,
        name: campaign.name,
        status: "ACTIVE"
      })
    });
    if (!res.ok) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: "LinkedIn Marketing API campaign creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId:
        res.headers.get("x-restli-id") || `urn:li:sponsoredCampaign:${Date.now()}`
    };
  }
}

class XAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "X_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const res = await fetch(
      `https://ads-api.x.com/12/accounts/${encodeURIComponent(campaign.accountExternalId)}/campaigns`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${campaign.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: campaign.name,
          daily_budget_amount_local_micro: Math.round(
            campaign.budgetAmountUsd * 1_000_000
          )
        })
      }
    );
    const json = (await res.json()) as { data?: { id?: string } };
    if (!res.ok || !json.data?.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: "X Ads API v12 campaign creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: json.data.id
    };
  }
}

class PinterestAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "PINTEREST_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const res = await fetch(
      `https://api.pinterest.com/v5/ad_accounts/${encodeURIComponent(campaign.accountExternalId)}/campaigns`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${campaign.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify([
          {
            ad_account_id: campaign.accountExternalId,
            name: campaign.name,
            status: "ACTIVE",
            objective_type: campaign.objective
          }
        ])
      }
    );
    const json = (await res.json()) as {
      items?: Array<{ data?: { id?: string } }>;
    };
    const createdId = json.items?.[0]?.data?.id;
    if (!res.ok || !createdId) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: "Pinterest Ads API v5 campaign creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: createdId
    };
  }
}

class SnapchatAdsAdapter extends BaseAdvertisingAdapter {
  readonly providerKey = "SNAPCHAT_ADS" as const;

  protected override async createCampaignLive(
    campaign: UnifiedCampaign
  ): Promise<CampaignPublishResult> {
    const res = await fetch(
      `https://adsapi.snapchat.com/v1/adaccounts/${encodeURIComponent(campaign.accountExternalId)}/campaigns`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${campaign.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          campaigns: [
            {
              name: campaign.name,
              ad_account_id: campaign.accountExternalId,
              status: "ACTIVE"
            }
          ]
        })
      }
    );
    const json = (await res.json()) as {
      campaigns?: Array<{ campaign?: { id?: string } }>;
    };
    const createdId = json.campaigns?.[0]?.campaign?.id;
    if (!res.ok || !createdId) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: "Snapchat Marketing API campaign creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalCampaignId: createdId
    };
  }
}

const ADS_ADAPTERS: Record<AdsProviderKey, AdvertisingProvider> = {
  META_ADS: new MetaAdsAdapter(),
  TIKTOK_ADS: new TikTokAdsAdapter(),
  GOOGLE_ADS: new GoogleAdsAdapter(),
  LINKEDIN_ADS: new LinkedInAdsAdapter(),
  X_ADS: new XAdsAdapter(),
  PINTEREST_ADS: new PinterestAdsAdapter(),
  SNAPCHAT_ADS: new SnapchatAdsAdapter()
};

export function getAdvertisingProvider(
  provider: AdsProviderKey
): AdvertisingProvider {
  const adapter = ADS_ADAPTERS[provider];
  if (!adapter) {
    throw new Error(`Unsupported advertising provider: ${provider}`);
  }
  return adapter;
}
