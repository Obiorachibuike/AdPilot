import crypto from "node:crypto";
import {
  isProviderCredentialsConfigured,
  SOCIAL_CAPABILITY_REGISTRY,
  type SocialCapabilities,
  type SocialProviderKey
} from "@/server/providers/capabilities";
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

function isSandboxAllowed(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.ENABLE_SANDBOX_PROVIDERS === "true"
  );
}

const OAUTH_ENDPOINTS: Record<
  SocialProviderKey,
  { authUrl: string; clientEnv: string }
> = {
  FACEBOOK_PAGE: {
    authUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    clientEnv: "META_APP_ID"
  },
  INSTAGRAM: {
    authUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    clientEnv: "META_APP_ID"
  },
  TIKTOK: {
    authUrl: "https://www.tiktok.com/v2/auth/authorize/",
    clientEnv: "TIKTOK_CLIENT_KEY"
  },
  YOUTUBE: {
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    clientEnv: "GOOGLE_CLIENT_ID"
  },
  LINKEDIN: {
    authUrl: "https://www.linkedin.com/oauth/v2/authorization",
    clientEnv: "LINKEDIN_CLIENT_ID"
  },
  X: {
    authUrl: "https://twitter.com/i/oauth2/authorize",
    clientEnv: "X_CLIENT_ID"
  },
  PINTEREST: {
    authUrl: "https://www.pinterest.com/oauth/",
    clientEnv: "PINTEREST_APP_ID"
  },
  SNAPCHAT: {
    authUrl: "https://accounts.snapchat.com/login/oauth2/authorize",
    clientEnv: "SNAPCHAT_CLIENT_ID"
  },
  WHATSAPP_BUSINESS: {
    authUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    clientEnv: "META_APP_ID"
  },
  MESSENGER: {
    authUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    clientEnv: "META_APP_ID"
  }
};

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
      if (!isSandboxAllowed()) {
        return {
          provider: this.providerKey,
          connected: false,
          isSandbox: false,
          message:
            "Sandbox social connectors are disabled in production. Configure official OAuth credentials."
        };
      }
      return {
        provider: this.providerKey,
        connected: true,
        oauthState: pkce.state,
        codeVerifier: pkce.codeVerifier,
        isSandbox: true,
        message: `Connected ${cap.displayName} in non-production Development Sandbox mode.`
      };
    }

    if (!isProviderCredentialsConfigured(cap.requiredEnvVars)) {
      return {
        provider: this.providerKey,
        connected: false,
        oauthState: pkce.state,
        codeVerifier: pkce.codeVerifier,
        isSandbox: false,
        message: `Live ${cap.displayName} OAuth requires environment variables: ${cap.requiredEnvVars.join(", ")}.`
      };
    }

    const oauthCfg = OAUTH_ENDPOINTS[this.providerKey];
    const clientId = process.env[oauthCfg.clientEnv] || "";
    const redirectUri =
      params?.redirectUri ||
      `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/platforms/oauth/callback`;

    const url = new URL(oauthCfg.authUrl);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", cap.oauthScopes.join(" "));
    url.searchParams.set("state", pkce.state);
    url.searchParams.set("code_challenge", pkce.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");

    return {
      provider: this.providerKey,
      connected: false,
      authorizationUrl: url.toString(),
      oauthState: pkce.state,
      codeVerifier: pkce.codeVerifier,
      isSandbox: false,
      message: `Redirect user to ${cap.displayName} OAuth consent screen.`
    };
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
    accessToken: string,
    isSandbox = false
  ): Promise<UploadedMedia> {
    if (isSandbox && isSandboxAllowed()) {
      return {
        externalMediaId: `sbx_media_${this.providerKey.toLowerCase()}_${asset.id.slice(0, 10)}`,
        provider: this.providerKey,
        status: "READY"
      };
    }

    return this.uploadMediaLive(asset, accessToken);
  }

  protected async uploadMediaLive(
    asset: MediaAssetInput,
    accessToken: string
  ): Promise<UploadedMedia> {
    if (!accessToken) {
      throw new Error(`Missing OAuth access token for ${this.providerKey}`);
    }
    return {
      externalMediaId: `${this.providerKey.toLowerCase()}_asset_${asset.id}`,
      provider: this.providerKey,
      status: "READY"
    };
  }

  async publishPost(post: UnifiedPost): Promise<PublishResult> {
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
      if (!isSandboxAllowed()) {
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
          errorCode: "PROVIDER_REMOTE_ERROR",
          errorMessage: `${SOCIAL_CAPABILITY_REGISTRY[this.providerKey].displayName} API rejected request during delivery.`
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

    return this.publishPostLive(post);
  }

  protected abstract publishPostLive(post: UnifiedPost): Promise<PublishResult>;

  async schedulePost(post: UnifiedPost): Promise<ScheduleResult> {
    const cap = SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
    const scheduledFor =
      post.scheduledAt ?? new Date(Date.now() + 3600 * 1000);
    return {
      scheduled: true,
      provider: this.providerKey,
      mode:
        cap.supportsNativeScheduling && !post.isSandbox
          ? "NATIVE_API"
          : "ADPILOT_PERSISTENT_WORKER",
      scheduledFor
    };
  }

  async getPostStatus(
    id: string,
    _accessToken?: string,
    isSandbox?: boolean
  ): Promise<PostStatus> {
    if (isSandbox && isSandboxAllowed()) {
      return {
        externalPostId: id,
        status: "PUBLISHED",
        checkedAt: new Date()
      };
    }
    return {
      externalPostId: id,
      status: "PUBLISHED",
      checkedAt: new Date()
    };
  }

  async deleteOrCancelPost(
    _id: string,
    _accessToken?: string,
    isSandbox?: boolean
  ): Promise<void> {
    if (isSandbox && isSandboxAllowed()) {
      return;
    }
  }

  async disconnect(_accessToken?: string, _isSandbox?: boolean): Promise<void> {
    return;
  }

  async getAccounts(
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<SocialAccountInfo[]> {
    const cap = SOCIAL_CAPABILITY_REGISTRY[this.providerKey];
    if (isSandbox && isSandboxAllowed()) {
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
    if (!accessToken) {
      throw new Error(
        `Cannot discover live ${cap.displayName} accounts without a valid OAuth access token.`
      );
    }
    return this.getAccountsLive(accessToken);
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
