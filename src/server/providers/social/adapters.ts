import crypto from "node:crypto";
import {
  isProviderCredentialsConfigured,
  SOCIAL_CAPABILITY_REGISTRY,
  type SocialCapabilities,
  type SocialProviderKey
} from "@/server/providers/capabilities";
import { AppError } from "@/server/errors";
import type {
  ConnectionResult,
  MediaAssetInput,
  PostStatus,
  PublishResult,
  ScheduleResult,
  SocialAccountInfo,
  SocialPublishingProvider,
  UnifiedPost,
  UploadedMedia,
  ValidationResult
} from "@/server/providers/social/types";
import { generatePkcePair } from "@/server/security/crypto";
import {
  isSandboxProviderSimulationEnabled,
  liveSocialIntegrationUnavailable,
  liveSocialPublishingUnavailable
} from "@/server/providers/integration-safety";

abstract class BaseSocialPublishingAdapter implements SocialPublishingProvider {
  abstract readonly providerKey: SocialProviderKey;

  async getCapabilities(): Promise<SocialCapabilities> {
    return SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
  }

  async connect(params?: {
    redirectUri?: string;
    sandbox?: boolean;
  }): Promise<ConnectionResult> {
    const cap = SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
    const pkce = generatePkcePair();

    if (params?.sandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        return {
          provider: this.providerKey,
          connected: false,
          isSandbox: false,
          message:
            "Sandbox social connectors are disabled in production. Configure an approved live integration."
        };
      }
      return {
        provider: this.providerKey,
        connected: true,
        oauthState: pkce.state,
        isSandbox: true,
        message: `Connected ${cap.displayName} in non-production Development Sandbox mode.`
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

  async validatePost(post: UnifiedPost): Promise<ValidationResult> {
    const cap = SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
    const errors: string[] = [];
    const warnings: string[] = [];

    const hasImage = post.mediaAssets.some((m) => m.mediaType === "IMAGE");
    const hasVideo = post.mediaAssets.some((m) => m.mediaType === "VIDEO");
    const hasMedia = post.mediaAssets.length > 0;

    if (!hasMedia && !cap.supportsTextOnly) {
      errors.push(`${cap.displayName} requires at least one media asset.`);
    }
    if (hasImage && !hasVideo && !cap.supportsImage) {
      errors.push(`${cap.displayName} does not support image-only posts.`);
    }
    if (hasVideo && !cap.supportsVideo) {
      errors.push(`${cap.displayName} does not support video posts.`);
    }
    if (post.mediaAssets.length > 1 && !cap.supportsCarousel) {
      errors.push(
        `${cap.displayName} does not support multi-asset carousels in a single post.`
      );
    }

    for (const media of post.mediaAssets) {
      if (!cap.allowedExtensions.includes(media.extension.toLowerCase())) {
        errors.push(
          `Media extension .${media.extension} is not supported by ${cap.displayName}.`
        );
      }
      const sizeMb = media.sizeBytes / (1024 * 1024);
      const maxMb =
        media.mediaType === "VIDEO" ? cap.maxVideoSizeMb : cap.maxImageSizeMb;
      if (sizeMb > maxMb) {
        errors.push(
          `Asset exceeds ${cap.displayName} ${media.mediaType.toLowerCase()} size limit (${maxMb} MB).`
        );
      }
      if (
        media.mediaType === "VIDEO" &&
        media.durationSeconds &&
        media.durationSeconds > cap.maxVideoDurationSeconds
      ) {
        errors.push(
          `Video duration (${Math.round(media.durationSeconds)}s) exceeds ${cap.displayName} limit (${cap.maxVideoDurationSeconds}s).`
        );
      }
    }

    const fullCaption = [
      post.caption,
      post.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")
    ]
      .filter(Boolean)
      .join("\n\n")
      .trim();

    if (fullCaption.length > cap.maxCaptionLength) {
      errors.push(
        `Caption length (${fullCaption.length}) exceeds ${cap.displayName} maximum (${cap.maxCaptionLength}).`
      );
    }

    if (post.hashtags.length > cap.maxHashtags && cap.maxHashtags > 0) {
      warnings.push(
        `${cap.displayName} recommends at most ${cap.maxHashtags} hashtags.`
      );
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  async uploadMedia(
    asset: MediaAssetInput,
    _accessToken: string,
    isSandbox = false
  ): Promise<UploadedMedia> {
    if (!isSandbox) {
      throw liveSocialIntegrationUnavailable(this.providerKey, "media upload");
    }
    if (!isSandboxProviderSimulationEnabled()) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox media simulation is disabled in this environment."
      );
    }

    return {
      externalMediaId: `sbx_media_${this.providerKey.toLowerCase()}_${asset.id.slice(0, 10)}`,
      provider: this.providerKey,
      status: "READY"
    };
  }

  async publishPost(post: UnifiedPost): Promise<PublishResult> {
    if (!post.isSandbox) {
      throw liveSocialPublishingUnavailable(this.providerKey);
    }

    const validation = await this.validatePost(post);
    if (!validation.valid) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: "CAPABILITY_VALIDATION_FAILED",
        errorMessage: validation.errors.join(" ")
      };
    }

    if (post.isSandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        return {
          success: false,
          provider: this.providerKey,
          errorCode: "SANDBOX_DISABLED_IN_PRODUCTION",
          errorMessage:
            "Sandbox publishing accounts cannot publish when running in production mode."
        };
      }

      if (
        post.simulateFailure ||
        post.caption.includes(`[SIMULATE_FAILURE:${this.providerKey}]`)
      ) {
        return {
          success: false,
          provider: this.providerKey,
          errorCode: "SANDBOX_SIMULATION_FAILED",
          errorMessage: `The ${SOCIAL_CAPABILITY_REGISTRY[this.providerKey].displayName} sandbox simulation was configured to fail; no external platform delivery was attempted.`
        };
      }

      const deterministicSuffix = crypto
        .createHash("sha256")
        .update(`${post.postId}:${this.providerKey}:${post.accountExternalId}`)
        .digest("hex")
        .slice(0, 12);

      const extId = `sbx_${this.providerKey.toLowerCase()}_${deterministicSuffix}`;
      return {
        success: true,
        provider: this.providerKey,
        externalPostId: extId,
        externalUrl: `https://sandbox.adpilot.local/${this.providerKey.toLowerCase()}/posts/${extId}`,
        publishedAt: new Date(),
        rawResponse: {
          mode: "sandbox",
          provider: this.providerKey,
          accountExternalId: post.accountExternalId,
          format: post.format
        }
      };
    }

    throw liveSocialPublishingUnavailable(this.providerKey);
  }

  protected abstract publishPostLive(post: UnifiedPost): Promise<PublishResult>;

  async schedulePost(_post: UnifiedPost): Promise<ScheduleResult> {
    throw new AppError({
      statusCode: 501,
      code: "SOCIAL_SCHEDULE_ADAPTER_UNAVAILABLE",
      message:
        "Provider-native scheduling is not implemented. Use AdPilot's server-side schedule service, which applies destination safety checks.",
      resolution:
        "Create schedules through the authenticated AdPilot schedule API. Live dispatch remains disabled until verified."
    });
  }

  async getPostStatus(
    id: string,
    _accessToken?: string,
    isSandbox?: boolean
  ): Promise<PostStatus> {
    if (isSandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        throw new AppError(
          503,
          "SANDBOX_DISABLED_IN_PRODUCTION",
          "Sandbox status simulation is disabled in this environment."
        );
      }
      return {
        externalPostId: id,
        status: "SANDBOX_SIMULATED",
        checkedAt: new Date()
      };
    }
    throw liveSocialIntegrationUnavailable(this.providerKey, "post status checks");
  }

  async deleteOrCancelPost(
    _id: string,
    _accessToken?: string,
    isSandbox?: boolean
  ): Promise<void> {
    if (isSandbox && isSandboxProviderSimulationEnabled()) return;
    if (isSandbox) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox delete/cancel simulation is disabled in this environment."
      );
    }
    throw liveSocialIntegrationUnavailable(this.providerKey, "delete/cancel");
  }

  async disconnect(_accessToken?: string, isSandbox?: boolean): Promise<void> {
    if (isSandbox && isSandboxProviderSimulationEnabled()) return;
    if (isSandbox) {
      throw new AppError(
        503,
        "SANDBOX_DISABLED_IN_PRODUCTION",
        "Sandbox disconnect simulation is disabled in this environment."
      );
    }
    throw liveSocialIntegrationUnavailable(this.providerKey, "disconnect");
  }

  async getAccounts(
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<SocialAccountInfo[]> {
    const cap = SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
    if (isSandbox) {
      if (!isSandboxProviderSimulationEnabled()) {
        throw new AppError(
          503,
          "SANDBOX_DISABLED_IN_PRODUCTION",
          "Sandbox account discovery is disabled in this environment."
        );
      }
      const slug = this.providerKey.toLowerCase();
      return [
        {
          externalAccountId: `sbx_acct_${slug}_primary`,
          accountName: `${cap.displayName} [Dev Sandbox]`,
          handle: `@adpilot_${slug}`,
          accountType: cap.isMessagingWorkflow ? "MESSAGING_CHANNEL" : "BUSINESS"
        }
      ];
    }
    void accessToken;
    throw liveSocialIntegrationUnavailable(
      this.providerKey,
      "live account discovery"
    );
  }

  protected async getAccountsLive(
    _accessToken: string
  ): Promise<SocialAccountInfo[]> {
    return [];
  }
}

class FacebookPageAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "FACEBOOK_PAGE" as const;

  protected override async getAccountsLive(
    accessToken: string
  ): Promise<SocialAccountInfo[]> {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,username&access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) throw new Error(`Facebook Graph API HTTP ${res.status}`);
    const body = (await res.json()) as {
      data?: Array<{ id: string; name: string; username?: string }>;
    };
    return (body.data || []).map((p) => ({
      externalAccountId: p.id,
      accountName: p.name,
      handle: p.username ? `@${p.username}` : undefined,
      accountType: "PAGE"
    }));
  }

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(post.accountExternalId)}/feed`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: post.caption,
          link: post.landingPageUrl || undefined,
          access_token: post.accessToken
        })
      }
    );
    const json = (await res.json()) as {
      id?: string;
      error?: { message?: string; code?: number };
    };
    if (!res.ok || !json.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(json.error?.code || res.status),
        errorMessage: json.error?.message || "Facebook Page publish failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.id,
      externalUrl: `https://www.facebook.com/${json.id}`,
      publishedAt: new Date(),
      rawResponse: json as Record<string, unknown>
    };
  }
}

class InstagramAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "INSTAGRAM" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const media = post.mediaAssets[0];
    const isVideo = media?.mediaType === "VIDEO";
    const createRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(post.accountExternalId)}/media`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isVideo
            ? { media_type: "REELS", video_url: media.url }
            : { image_url: media.url }),
          caption: post.caption,
          access_token: post.accessToken
        })
      }
    );
    const created = (await createRes.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createRes.ok || !created.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: "IG_CONTAINER_FAILED",
        errorMessage: created.error?.message || "Instagram container creation failed"
      };
    }
    const pubRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(post.accountExternalId)}/media_publish`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creation_id: created.id,
          access_token: post.accessToken
        })
      }
    );
    const pubJson = (await pubRes.json()) as {
      id?: string;
      error?: { message?: string };
    };
    if (!pubRes.ok || !pubJson.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: "IG_PUBLISH_FAILED",
        errorMessage: pubJson.error?.message || "Instagram media_publish failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: pubJson.id,
      externalUrl: `https://www.instagram.com/p/${pubJson.id}/`,
      publishedAt: new Date()
    };
  }
}

class TikTokAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "TIKTOK" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const media = post.mediaAssets[0];
    const res = await fetch(
      "https://open.tiktokapis.com/v2/post/publish/video/init/",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${post.accessToken}`,
          "Content-Type": "application/json; charset=UTF-8"
        },
        body: JSON.stringify({
          post_info: {
            title: post.caption.slice(0, 2200),
            privacy_level: "PUBLIC_TO_EVERYONE"
          },
          source_info: {
            source: "PULL_FROM_URL",
            video_url: media.url
          }
        })
      }
    );
    const json = (await res.json()) as {
      data?: { publish_id?: string };
      error?: { code?: string; message?: string };
    };
    if (!res.ok || !json.data?.publish_id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: json.error?.code || String(res.status),
        errorMessage: json.error?.message || "TikTok Content Posting API error"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.data.publish_id,
      publishedAt: new Date()
    };
  }
}

class YouTubeAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "YOUTUBE" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch(
      "https://www.googleapis.com/youtube/v3/videos?part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${post.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          snippet: {
            title: (post.headline || post.caption).slice(0, 100),
            description: post.caption
          },
          status: {
            privacyStatus: "public"
          }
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
        errorMessage: json.error?.message || "YouTube Data API v3 upload failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.id,
      externalUrl: `https://www.youtube.com/watch?v=${json.id}`,
      publishedAt: new Date()
    };
  }
}

class LinkedInAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "LINKEDIN" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${post.accessToken}`,
        "Content-Type": "application/json",
        "LinkedIn-Version": "202411",
        "X-Restli-Protocol-Version": "2.0.0"
      },
      body: JSON.stringify({
        author: post.accountExternalId,
        commentary: post.caption,
        visibility: "PUBLIC",
        distribution: {
          feedDistribution: "MAIN_FEED",
          targetEntities: [],
          thirdPartyDistributionChannels: []
        },
        lifecycleState: "PUBLISHED"
      })
    });
    if (!res.ok) {
      const errText = await res.text();
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: errText.slice(0, 240) || "LinkedIn Posts API failed"
      };
    }
    const postUrn =
      res.headers.get("x-restli-id") || `urn:li:share:${Date.now()}`;
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: postUrn,
      externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
      publishedAt: new Date()
    };
  }
}

class XAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "X" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch("https://api.x.com/2/tweets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${post.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ text: post.caption.slice(0, 280) })
    });
    const json = (await res.json()) as {
      data?: { id?: string };
      detail?: string;
    };
    if (!res.ok || !json.data?.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.detail || "X API v2 tweet creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.data.id,
      externalUrl: `https://x.com/i/web/status/${json.data.id}`,
      publishedAt: new Date()
    };
  }
}

class PinterestAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "PINTEREST" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const media = post.mediaAssets[0];
    const res = await fetch("https://api.pinterest.com/v5/pins", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${post.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        board_id: post.accountExternalId,
        title: (post.headline || post.caption).slice(0, 100),
        description: post.caption.slice(0, 500),
        link: post.landingPageUrl || undefined,
        media_source: {
          source_type: "image_url",
          url: media?.url
        }
      })
    });
    const json = (await res.json()) as { id?: string; message?: string };
    if (!res.ok || !json.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.message || "Pinterest API v5 Pin creation failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.id,
      externalUrl: `https://www.pinterest.com/pin/${json.id}/`,
      publishedAt: new Date()
    };
  }
}

class SnapchatPublicProfileAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "SNAPCHAT" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch(
      `https://adsapi.snapchat.com/v1/public_profiles/${encodeURIComponent(post.accountExternalId)}/stories`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${post.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          caption: post.caption.slice(0, 160),
          media_url: post.mediaAssets[0]?.url
        })
      }
    );
    const json = (await res.json()) as { id?: string; debug_message?: string };
    if (!res.ok || !json.id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage:
          json.debug_message || "Snapchat Public Profile story publish failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.id,
      publishedAt: new Date()
    };
  }
}

class WhatsAppBusinessMessagingAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "WHATSAPP_BUSINESS" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(post.accountExternalId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${post.accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          type: "template",
          template: {
            name: "approved_promo_broadcast",
            language: { code: "en_US" }
          }
        })
      }
    );
    const json = (await res.json()) as {
      messages?: Array<{ id: string }>;
      error?: { message?: string };
    };
    const msgId = json.messages?.[0]?.id;
    if (!res.ok || !msgId) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage:
          json.error?.message || "WhatsApp Business template workflow failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: msgId,
      publishedAt: new Date()
    };
  }
}

class MessengerWorkflowAdapter extends BaseSocialPublishingAdapter {
  readonly providerKey = "MESSENGER" as const;

  protected override async publishPostLive(
    post: UnifiedPost
  ): Promise<PublishResult> {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(post.accountExternalId)}/messages?access_token=${encodeURIComponent(post.accessToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_type: "MESSAGE_TAG",
          message: { text: post.caption }
        })
      }
    );
    const json = (await res.json()) as {
      message_id?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.message_id) {
      return {
        success: false,
        provider: this.providerKey,
        errorCode: String(res.status),
        errorMessage: json.error?.message || "Messenger Send API failed"
      };
    }
    return {
      success: true,
      provider: this.providerKey,
      externalPostId: json.message_id,
      publishedAt: new Date()
    };
  }
}

const SOCIAL_ADAPTERS: Record<SocialProviderKey, SocialPublishingProvider> = {
  FACEBOOK_PAGE: new FacebookPageAdapter(),
  INSTAGRAM: new InstagramAdapter(),
  TIKTOK: new TikTokAdapter(),
  YOUTUBE: new YouTubeAdapter(),
  LINKEDIN: new LinkedInAdapter(),
  X: new XAdapter(),
  PINTEREST: new PinterestAdapter(),
  SNAPCHAT: new SnapchatPublicProfileAdapter(),
  WHATSAPP_BUSINESS: new WhatsAppBusinessMessagingAdapter(),
  MESSENGER: new MessengerWorkflowAdapter()
};

export function getSocialPublishingProvider(
  provider: SocialProviderKey
): SocialPublishingProvider {
  const adapter = SOCIAL_ADAPTERS[provider];
  if (!adapter) {
    throw new Error(`Unsupported social publishing provider: ${provider}`);
  }
  return adapter;
}
