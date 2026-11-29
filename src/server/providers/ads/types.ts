import type {
  AdsProviderKey,
  PlatformCapabilities
} from "@/server/providers/capabilities";

export interface AdsConnectionResult {
  provider: AdsProviderKey;
  connected: boolean;
  authorizationUrl?: string;
  oauthState?: string;
  isSandbox: boolean;
  message: string;
}

export interface AdAccountInfo {
  externalAccountId: string;
  accountName: string;
  currency: string;
  timezone: string;
}

export interface CreativeAssetInput {
  id: string;
  creativeType: "IMAGE" | "VIDEO" | "CAROUSEL";
  headline: string;
  bodyCopy: string;
  cta: string;
  landingUrl: string;
  mediaUrl?: string;
}

export interface UploadedCreative {
  externalCreativeId: string;
  provider: AdsProviderKey;
}

export interface UnifiedCampaign {
  campaignId: string;
  organizationId: string;
  accountExternalId: string;
  accessToken: string;
  isSandbox: boolean;
  name: string;
  objective:
    | "AWARENESS"
    | "TRAFFIC"
    | "ENGAGEMENT"
    | "LEADS"
    | "SALES"
    | "APP_INSTALLS"
    | "VIDEO_VIEWS"
    | "MESSAGES"
    | "CONVERSIONS";
  budgetType: "DAILY" | "LIFETIME";
  budgetAmountUsd: number;
  biddingStrategy: string;
  placements: string[];
  startDate?: Date | null;
  endDate?: Date | null;
  adGroups: Array<{
    id: string;
    name: string;
    optimizationGoal: string;
  }>;
  creatives: CreativeAssetInput[];
}

export interface AdsValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface CampaignPublishResult {
  success: boolean;
  provider: AdsProviderKey;
  externalCampaignId?: string;
  externalAdGroupIds?: string[];
  externalAdIds?: string[];
  errorCode?: string;
  errorMessage?: string;
}

export interface CampaignChanges {
  name?: string;
  budgetAmountUsd?: number;
  biddingStrategy?: string;
  endDate?: Date | null;
}

export interface InsightsQuery {
  accountExternalId: string;
  externalCampaignId?: string;
  dateFrom: Date;
  dateTo: Date;
  accessToken?: string;
  isSandbox?: boolean;
}

export interface NormalizedInsights {
  date: Date;
  provider: AdsProviderKey;
  impressions: number;
  reach: number;
  clicks: number;
  spend: number;
  conversions: number;
  leads: number;
  purchases: number;
  revenue: number;
  ctr: number;
  cpc: number;
  cpm: number;
  cpa: number;
  roas: number;
  frequency: number;
}

export interface AdvertisingProvider {
  readonly providerKey: AdsProviderKey;
  connect(params?: {
    redirectUri?: string;
    sandbox?: boolean;
  }): Promise<AdsConnectionResult>;
  getAccounts(
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<AdAccountInfo[]>;
  getCapabilities(): Promise<PlatformCapabilities>;
  validateCampaign(campaign: UnifiedCampaign): Promise<AdsValidationResult>;
  uploadCreative(
    asset: CreativeAssetInput,
    accessToken: string,
    isSandbox?: boolean
  ): Promise<UploadedCreative>;
  createCampaign(campaign: UnifiedCampaign): Promise<CampaignPublishResult>;
  pauseCampaign(
    id: string,
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<void>;
  resumeCampaign(
    id: string,
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<void>;
  updateCampaign(
    id: string,
    changes: CampaignChanges,
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<void>;
  getInsights(query: InsightsQuery): Promise<NormalizedInsights[]>;
  disconnect(accessToken?: string, isSandbox?: boolean): Promise<void>;
}
