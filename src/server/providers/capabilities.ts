export type SocialProviderKey =
  | "FACEBOOK_PAGE"
  | "INSTAGRAM"
  | "TIKTOK"
  | "YOUTUBE"
  | "LINKEDIN"
  | "X"
  | "PINTEREST"
  | "SNAPCHAT"
  | "WHATSAPP_BUSINESS"
  | "MESSENGER";

export type AdsProviderKey =
  | "META_ADS"
  | "TIKTOK_ADS"
  | "GOOGLE_ADS"
  | "LINKEDIN_ADS"
  | "X_ADS"
  | "PINTEREST_ADS"
  | "SNAPCHAT_ADS";

export interface SocialCapabilities {
  provider: SocialProviderKey;
  displayName: string;
  apiName: string;
  supportsTextOnly: boolean;
  supportsImage: boolean;
  supportsVideo: boolean;
  supportsCarousel: boolean;
  supportsNativeScheduling: boolean;
  isMessagingWorkflow: boolean;
  allowedExtensions: string[];
  recommendedAspectRatios: string[];
  supportedFormats: string[];
  maxCaptionLength: number;
  maxHashtags: number;
  maxImageSizeMb: number;
  maxVideoSizeMb: number;
  maxVideoDurationSeconds: number;
  oauthScopes: string[];
  requiredEnvVars: string[];
  restrictionsNote: string;
}

export interface PlatformCapabilities {
  provider: AdsProviderKey;
  displayName: string;
  apiName: string;
  supportedObjectives: Array<
    | "AWARENESS"
    | "TRAFFIC"
    | "ENGAGEMENT"
    | "LEADS"
    | "SALES"
    | "APP_INSTALLS"
    | "VIDEO_VIEWS"
    | "MESSAGES"
    | "CONVERSIONS"
  >;
  supportedPlacements: string[];
  supportedBidStrategies: string[];
  supportedCreativeTypes: Array<"IMAGE" | "VIDEO" | "CAROUSEL">;
  minDailyBudgetUsd: number;
  oauthScopes: string[];
  requiredEnvVars: string[];
  notes: string;
}

export const SOCIAL_CAPABILITY_REGISTRY: Record<
  SocialProviderKey,
  SocialCapabilities
> = {
  FACEBOOK_PAGE: {
    provider: "FACEBOOK_PAGE",
    displayName: "Facebook Pages",
    apiName: "Meta Graph API v21.0 (Pages)",
    supportsTextOnly: true,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: true,
    supportsNativeScheduling: true,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "webp", "gif", "mp4", "mov"],
    recommendedAspectRatios: ["1:1", "4:5", "9:16", "16:9"],
    supportedFormats: ["FEED_POST", "FEED_IMAGE", "FEED_VIDEO", "REEL"],
    maxCaptionLength: 63206,
    maxHashtags: 30,
    maxImageSizeMb: 10,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 14400,
    oauthScopes: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts"
    ],
    requiredEnvVars: ["META_APP_ID", "META_APP_SECRET"],
    restrictionsNote:
      "Requires a Facebook Page with pages_manage_posts permission; personal profiles are not supported by Meta Graph API."
  },
  INSTAGRAM: {
    provider: "INSTAGRAM",
    displayName: "Instagram Professional",
    apiName: "Instagram Graph API v21.0",
    supportsTextOnly: false,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: true,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "mp4", "mov"],
    recommendedAspectRatios: ["1:1", "4:5", "9:16"],
    supportedFormats: ["FEED_IMAGE", "REEL", "CAROUSEL"],
    maxCaptionLength: 2200,
    maxHashtags: 30,
    maxImageSizeMb: 8,
    maxVideoSizeMb: 100,
    maxVideoDurationSeconds: 900,
    oauthScopes: [
      "instagram_basic",
      "instagram_content_publish",
      "instagram_manage_insights"
    ],
    requiredEnvVars: ["META_APP_ID", "META_APP_SECRET"],
    restrictionsNote:
      "Requires an Instagram Business or Creator account. Text-only posts and raw GIF uploads are not supported."
  },
  TIKTOK: {
    provider: "TIKTOK",
    displayName: "TikTok",
    apiName: "TikTok Content Posting API v2",
    supportsTextOnly: false,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: true,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "webp", "mp4", "mov"],
    recommendedAspectRatios: ["9:16", "1:1"],
    supportedFormats: ["TIKTOK_VIDEO", "PHOTO_CAROUSEL"],
    maxCaptionLength: 2200,
    maxHashtags: 20,
    maxImageSizeMb: 20,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 600,
    oauthScopes: ["user.info.basic", "video.upload", "video.publish"],
    requiredEnvVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
    restrictionsNote:
      "Requires video or photo carousel media; text-only posts and GIFs are not supported. Direct Post requires audited TikTok app approval."
  },
  YOUTUBE: {
    provider: "YOUTUBE",
    displayName: "YouTube & Shorts",
    apiName: "YouTube Data API v3",
    supportsTextOnly: false,
    supportsImage: false,
    supportsVideo: true,
    supportsCarousel: false,
    supportsNativeScheduling: true,
    isMessagingWorkflow: false,
    allowedExtensions: ["mp4", "mov"],
    recommendedAspectRatios: ["9:16", "16:9"],
    supportedFormats: ["YOUTUBE_SHORT", "YOUTUBE_VIDEO"],
    maxCaptionLength: 5000,
    maxHashtags: 15,
    maxImageSizeMb: 0,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 43200,
    oauthScopes: [
      "https://www.googleapis.com/auth/youtube.upload",
      "https://www.googleapis.com/auth/youtube.readonly"
    ],
    requiredEnvVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    restrictionsNote:
      "Video-only destination via YouTube Data API v3. Shorts must be vertical (9:16) or square and 60 seconds or under."
  },
  LINKEDIN: {
    provider: "LINKEDIN",
    displayName: "LinkedIn",
    apiName: "LinkedIn Posts API",
    supportsTextOnly: true,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: true,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "gif", "mp4", "mov"],
    recommendedAspectRatios: ["1:1", "4:5", "16:9"],
    supportedFormats: ["FEED_POST", "FEED_IMAGE", "FEED_VIDEO"],
    maxCaptionLength: 3000,
    maxHashtags: 10,
    maxImageSizeMb: 8,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 600,
    oauthScopes: ["w_member_social", "w_organization_social", "r_organization_social"],
    requiredEnvVars: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
    restrictionsNote:
      "Company Page publishing requires w_organization_social approval from LinkedIn Marketing Developer Platform."
  },
  X: {
    provider: "X",
    displayName: "X (Twitter)",
    apiName: "X API v2",
    supportsTextOnly: true,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: false,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "webp", "gif", "mp4", "mov"],
    recommendedAspectRatios: ["16:9", "1:1", "9:16"],
    supportedFormats: ["TEXT_POST", "FEED_IMAGE", "FEED_VIDEO"],
    maxCaptionLength: 280,
    maxHashtags: 5,
    maxImageSizeMb: 5,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 140,
    oauthScopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
    requiredEnvVars: ["X_CLIENT_ID", "X_CLIENT_SECRET"],
    restrictionsNote:
      "Standard X posts enforce a 280-character limit and maximum 140-second video duration."
  },
  PINTEREST: {
    provider: "PINTEREST",
    displayName: "Pinterest",
    apiName: "Pinterest API v5",
    supportsTextOnly: false,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: true,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "mp4", "mov"],
    recommendedAspectRatios: ["2:3", "1:1", "9:16"],
    supportedFormats: ["PIN_IMAGE", "PIN_VIDEO"],
    maxCaptionLength: 500,
    maxHashtags: 20,
    maxImageSizeMb: 20,
    maxVideoSizeMb: 150,
    maxVideoDurationSeconds: 900,
    oauthScopes: ["boards:read", "pins:read", "pins:write"],
    requiredEnvVars: ["PINTEREST_APP_ID", "PINTEREST_APP_SECRET"],
    restrictionsNote:
      "Requires an image or video asset and destination Board; text-only posts are not supported."
  },
  SNAPCHAT: {
    provider: "SNAPCHAT",
    displayName: "Snapchat Public Profile",
    apiName: "Snapchat Public Profile API v1",
    supportsTextOnly: false,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: false,
    supportsNativeScheduling: false,
    isMessagingWorkflow: false,
    allowedExtensions: ["jpg", "jpeg", "png", "mp4", "mov"],
    recommendedAspectRatios: ["9:16"],
    supportedFormats: ["PUBLIC_STORY", "SPOTLIGHT_VIDEO"],
    maxCaptionLength: 160,
    maxHashtags: 5,
    maxImageSizeMb: 10,
    maxVideoSizeMb: 100,
    maxVideoDurationSeconds: 60,
    oauthScopes: ["snapchat-profile-api"],
    requiredEnvVars: ["SNAPCHAT_CLIENT_ID", "SNAPCHAT_CLIENT_SECRET"],
    restrictionsNote:
      "Requires vertical 9:16 media (<= 60s for video) and an approved Snapchat Public Business Profile."
  },
  WHATSAPP_BUSINESS: {
    provider: "WHATSAPP_BUSINESS",
    displayName: "WhatsApp Business",
    apiName: "WhatsApp Cloud API v21.0 (Messaging Workflow)",
    supportsTextOnly: true,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: false,
    supportsNativeScheduling: false,
    isMessagingWorkflow: true,
    allowedExtensions: ["jpg", "jpeg", "png", "mp4"],
    recommendedAspectRatios: ["1:1", "16:9"],
    supportedFormats: ["TEMPLATE_MESSAGE"],
    maxCaptionLength: 1024,
    maxHashtags: 0,
    maxImageSizeMb: 5,
    maxVideoSizeMb: 16,
    maxVideoDurationSeconds: 180,
    oauthScopes: ["whatsapp_business_messaging", "whatsapp_business_management"],
    requiredEnvVars: ["WHATSAPP_BUSINESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"],
    restrictionsNote:
      "Opt-in business messaging workflow only (not a public feed). Outbound promotional dispatches require Meta-approved message templates."
  },
  MESSENGER: {
    provider: "MESSENGER",
    displayName: "Messenger Business",
    apiName: "Meta Messenger Send API v21.0 (Messaging Workflow)",
    supportsTextOnly: true,
    supportsImage: true,
    supportsVideo: true,
    supportsCarousel: false,
    supportsNativeScheduling: false,
    isMessagingWorkflow: true,
    allowedExtensions: ["jpg", "jpeg", "png", "mp4"],
    recommendedAspectRatios: ["1:1", "16:9"],
    supportedFormats: ["OPT_IN_MESSAGE"],
    maxCaptionLength: 2000,
    maxHashtags: 0,
    maxImageSizeMb: 8,
    maxVideoSizeMb: 25,
    maxVideoDurationSeconds: 180,
    oauthScopes: ["pages_messaging"],
    requiredEnvVars: ["META_APP_ID", "META_APP_SECRET"],
    restrictionsNote:
      "Opt-in subscriber messaging workflow only (not a public feed); subject to Meta 24-hour messaging window or One-Time Notification rules."
  }
};

export const ADS_CAPABILITY_REGISTRY: Record<
  AdsProviderKey,
  PlatformCapabilities
> = {
  META_ADS: {
    provider: "META_ADS",
    displayName: "Meta Ads (Facebook, Instagram, Messenger, WhatsApp)",
    apiName: "Meta Marketing API v21.0",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "ENGAGEMENT",
      "LEADS",
      "SALES",
      "APP_INSTALLS",
      "VIDEO_VIEWS",
      "MESSAGES",
      "CONVERSIONS"
    ],
    supportedPlacements: [
      "FACEBOOK_FEED",
      "FACEBOOK_REELS",
      "INSTAGRAM_FEED",
      "INSTAGRAM_REELS",
      "INSTAGRAM_STORIES",
      "MESSENGER_INBOX"
    ],
    supportedBidStrategies: ["LOWEST_COST", "COST_CAP", "BID_CAP", "ROAS_GOAL"],
    supportedCreativeTypes: ["IMAGE", "VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 2,
    oauthScopes: ["ads_management", "ads_read", "business_management"],
    requiredEnvVars: ["META_ADS_APP_ID", "META_ADS_APP_SECRET"],
    notes: "Supports ODAX outcome-driven objectives across Facebook & Instagram."
  },
  TIKTOK_ADS: {
    provider: "TIKTOK_ADS",
    displayName: "TikTok Ads Manager",
    apiName: "TikTok Marketing API v1.3",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "ENGAGEMENT",
      "LEADS",
      "SALES",
      "APP_INSTALLS",
      "VIDEO_VIEWS",
      "CONVERSIONS"
    ],
    supportedPlacements: ["TIKTOK_FOR_YOU_FEED", "TIKTOK_SEARCH", "PANGLE"],
    supportedBidStrategies: ["LOWEST_COST", "COST_CAP", "MAXIMUM_DELIVERY"],
    supportedCreativeTypes: ["VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 20,
    oauthScopes: ["campaign.write", "campaign.read", "report.read"],
    requiredEnvVars: ["TIKTOK_ADS_APP_ID", "TIKTOK_ADS_SECRET"],
    notes:
      "TikTok Ads enforces a $20/day ad-group minimum budget and requires vertical video or carousel assets."
  },
  GOOGLE_ADS: {
    provider: "GOOGLE_ADS",
    displayName: "Google Ads & YouTube Advertising",
    apiName: "Google Ads API v18",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "LEADS",
      "SALES",
      "APP_INSTALLS",
      "VIDEO_VIEWS",
      "CONVERSIONS"
    ],
    supportedPlacements: [
      "GOOGLE_SEARCH",
      "GOOGLE_DISPLAY",
      "YOUTUBE_IN_STREAM",
      "YOUTUBE_SHORTS_ADS",
      "DEMAND_GEN"
    ],
    supportedBidStrategies: [
      "MAXIMIZE_CONVERSIONS",
      "TARGET_CPA",
      "TARGET_ROAS",
      "MAXIMIZE_CLICKS",
      "TARGET_CPM"
    ],
    supportedCreativeTypes: ["IMAGE", "VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 5,
    oauthScopes: ["https://www.googleapis.com/auth/adwords"],
    requiredEnvVars: [
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "GOOGLE_ADS_DEVELOPER_TOKEN"
    ],
    notes:
      "Includes YouTube In-Stream and YouTube Shorts paid campaigns via Google Ads Video Action / Reach campaigns."
  },
  LINKEDIN_ADS: {
    provider: "LINKEDIN_ADS",
    displayName: "LinkedIn Campaign Manager",
    apiName: "LinkedIn Marketing API",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "ENGAGEMENT",
      "LEADS",
      "VIDEO_VIEWS",
      "CONVERSIONS"
    ],
    supportedPlacements: ["LINKEDIN_FEED", "LINKEDIN_AUDIENCE_NETWORK"],
    supportedBidStrategies: ["MAXIMUM_DELIVERY", "COST_CAP", "MANUAL_CPC"],
    supportedCreativeTypes: ["IMAGE", "VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 10,
    oauthScopes: ["rw_ads", "r_ads_reporting"],
    requiredEnvVars: ["LINKEDIN_ADS_CLIENT_ID", "LINKEDIN_ADS_CLIENT_SECRET"],
    notes: "B2B targeting with $10/day minimum daily budget."
  },
  X_ADS: {
    provider: "X_ADS",
    displayName: "X Ads",
    apiName: "X Ads API v12",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "ENGAGEMENT",
      "APP_INSTALLS",
      "VIDEO_VIEWS",
      "SALES",
      "CONVERSIONS"
    ],
    supportedPlacements: ["X_HOME_TIMELINE", "X_PROFILES", "X_SEARCH"],
    supportedBidStrategies: ["AUTO_BID", "TARGET_COST", "MAX_BID"],
    supportedCreativeTypes: ["IMAGE", "VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 5,
    oauthScopes: ["ads.read", "ads.write"],
    requiredEnvVars: ["X_ADS_CONSUMER_KEY", "X_ADS_CONSUMER_SECRET"],
    notes: "Requires X Ads API partner access approval."
  },
  PINTEREST_ADS: {
    provider: "PINTEREST_ADS",
    displayName: "Pinterest Ads",
    apiName: "Pinterest Ads API v5",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "VIDEO_VIEWS",
      "SALES",
      "CONVERSIONS"
    ],
    supportedPlacements: ["PINTEREST_BROWSE", "PINTEREST_SEARCH"],
    supportedBidStrategies: ["AUTOMATIC_BID", "CUSTOM_BID"],
    supportedCreativeTypes: ["IMAGE", "VIDEO", "CAROUSEL"],
    minDailyBudgetUsd: 5,
    oauthScopes: ["ads:read", "ads:write"],
    requiredEnvVars: ["PINTEREST_ADS_APP_ID", "PINTEREST_ADS_APP_SECRET"],
    notes: "Supports visual discovery & catalog sales; does not support Messages objective."
  },
  SNAPCHAT_ADS: {
    provider: "SNAPCHAT_ADS",
    displayName: "Snapchat Ads Manager",
    apiName: "Snapchat Marketing API v1",
    supportedObjectives: [
      "AWARENESS",
      "TRAFFIC",
      "ENGAGEMENT",
      "LEADS",
      "APP_INSTALLS",
      "VIDEO_VIEWS",
      "SALES",
      "CONVERSIONS"
    ],
    supportedPlacements: ["SNAPCHAT_STORIES", "SNAPCHAT_SPOTLIGHT"],
    supportedBidStrategies: ["AUTO_BID", "TARGET_COST", "MAX_BID"],
    supportedCreativeTypes: ["IMAGE", "VIDEO"],
    minDailyBudgetUsd: 5,
    oauthScopes: ["snapchat-marketing-api"],
    requiredEnvVars: ["SNAPCHAT_ADS_CLIENT_ID", "SNAPCHAT_ADS_CLIENT_SECRET"],
    notes: "Requires vertical 9:16 creative assets."
  }
};

export function isProviderCredentialsConfigured(requiredVars: string[]): boolean {
  return requiredVars.every((key) => Boolean(process.env[key]?.trim()));
}

export function evaluateMultiPlatformCompatibility(params: {
  providers: SocialProviderKey[];
  mediaTypes: Array<"IMAGE" | "VIDEO">;
  extensions: string[];
  maxFileSizeMb: number;
  videoDurationSeconds?: number | null;
  captionLength: number;
}): Array<{
  provider: SocialProviderKey;
  displayName: string;
  compatible: boolean;
  recommendedFormat: string;
  recommendedAspectRatio: string;
  isMessagingWorkflow: boolean;
  reasons: string[];
  warnings: string[];
}> {
  return params.providers.map((providerKey) => {
    const cap = SOCIAL_CAPABILITY_REGISTRY[providerKey];
    const reasons: string[] = [];
    const warnings: string[] = [];

    const hasImage = params.mediaTypes.includes("IMAGE");
    const hasVideo = params.mediaTypes.includes("VIDEO");
    const hasAnyMedia = hasImage || hasVideo;

    if (!hasAnyMedia && !cap.supportsTextOnly) {
      reasons.push(
        `${cap.displayName} does not support text-only posts; upload an image or video.`
      );
    }

    if (hasImage && !hasVideo && !cap.supportsImage) {
      reasons.push(
        `${cap.displayName} does not support image posts (video required).`
      );
    }

    if (hasVideo && !cap.supportsVideo) {
      reasons.push(`${cap.displayName} does not support video posts.`);
    }

    for (const ext of params.extensions) {
      if (!cap.allowedExtensions.includes(ext.toLowerCase())) {
        reasons.push(
          `${cap.displayName} does not accept .${ext.toUpperCase()} files (allowed: ${cap.allowedExtensions.join(", ").toUpperCase()}).`
        );
      }
    }

    if (hasVideo && params.maxFileSizeMb > cap.maxVideoSizeMb) {
      reasons.push(
        `Video size (${params.maxFileSizeMb.toFixed(1)} MB) exceeds ${cap.displayName} max (${cap.maxVideoSizeMb} MB).`
      );
    } else if (hasImage && !hasVideo && params.maxFileSizeMb > cap.maxImageSizeMb) {
      reasons.push(
        `Image size (${params.maxFileSizeMb.toFixed(1)} MB) exceeds ${cap.displayName} max (${cap.maxImageSizeMb} MB).`
      );
    }

    if (
      hasVideo &&
      params.videoDurationSeconds &&
      params.videoDurationSeconds > cap.maxVideoDurationSeconds
    ) {
      reasons.push(
        `Video duration (${Math.round(params.videoDurationSeconds)}s) exceeds ${cap.displayName} limit (${cap.maxVideoDurationSeconds}s).`
      );
    }

    if (params.captionLength > cap.maxCaptionLength) {
      warnings.push(
        `Caption (${params.captionLength} chars) exceeds ${cap.displayName} limit (${cap.maxCaptionLength}); AdPilot will adapt/truncate caption for this destination.`
      );
    }

    if (cap.isMessagingWorkflow) {
      warnings.push(cap.restrictionsNote);
    }

    let recommendedFormat = cap.supportedFormats[0] || "FEED_POST";
    if (hasVideo) {
      recommendedFormat =
        cap.supportedFormats.find(
          (f) =>
            f.includes("REEL") ||
            f.includes("SHORT") ||
            f.includes("VIDEO") ||
            f.includes("SPOTLIGHT")
        ) || recommendedFormat;
    } else if (hasImage) {
      recommendedFormat =
        cap.supportedFormats.find(
          (f) => f.includes("IMAGE") || f.includes("PIN") || f.includes("STORY")
        ) || recommendedFormat;
    }

    const recommendedAspectRatio = hasVideo
      ? cap.recommendedAspectRatios.includes("9:16")
        ? "9:16"
        : cap.recommendedAspectRatios[0]
      : cap.recommendedAspectRatios[0];

    return {
      provider: providerKey,
      displayName: cap.displayName,
      compatible: reasons.length === 0,
      recommendedFormat,
      recommendedAspectRatio,
      isMessagingWorkflow: cap.isMessagingWorkflow,
      reasons,
      warnings
    };
  });
}
