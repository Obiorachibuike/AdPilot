import type {
  SocialCapabilities,
  SocialProviderKey
} from "@/server/providers/capabilities";

export interface ConnectionResult {
  provider: SocialProviderKey;
  connected: boolean;
  authorizationUrl?: string;
  oauthState?: string;
  codeVerifier?: string;
  isSandbox: boolean;
  message: string;
}

export interface SocialAccountInfo {
  externalAccountId: string;
  accountName: string;
  handle?: string;
  accountType: string;
  avatarUrl?: string;
}

export interface MediaAssetInput {
  id: string;
  mediaType: "IMAGE" | "VIDEO";
  extension: string;
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSeconds?: number | null;
  url: string;
}

export interface UploadedMedia {
  externalMediaId: string;
  provider: SocialProviderKey;
  status: "READY" | "PROCESSING";
}

export interface UnifiedPost {
  postId: string;
  organizationId: string;
  accountExternalId: string;
  accessToken: string;
  isSandbox: boolean;
  caption: string;
  headline?: string | null;
  hashtags: string[];
  landingPageUrl?: string | null;
  format: string;
  scheduledAt?: Date | null;
  mediaAssets: MediaAssetInput[];
  simulateFailure?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export interface PublishResult {
  success: boolean;
  provider: SocialProviderKey;
  externalPostId?: string;
  externalUrl?: string;
  publishedAt?: Date;
  errorCode?: string;
  errorMessage?: string;
  rawResponse?: Record<string, unknown>;
}

export interface ScheduleResult {
  scheduled: boolean;
  provider: SocialProviderKey;
  mode: "NATIVE_API" | "ADPILOT_PERSISTENT_WORKER";
  scheduledFor: Date;
  externalScheduleId?: string;
}

export interface PostStatus {
  externalPostId: string;
  status: "PUBLISHED" | "SCHEDULED" | "PROCESSING" | "DELETED" | "FAILED";
  checkedAt: Date;
}

export interface SocialPublishingProvider {
  readonly providerKey: SocialProviderKey;
  connect(params?: {
    redirectUri?: string;
    sandbox?: boolean;
  }): Promise<ConnectionResult>;
  getAccounts(
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<SocialAccountInfo[]>;
  getCapabilities(): Promise<SocialCapabilities>;
  validatePost(post: UnifiedPost): Promise<ValidationResult>;
  uploadMedia(
    asset: MediaAssetInput,
    accessToken: string,
    isSandbox?: boolean
  ): Promise<UploadedMedia>;
  publishPost(post: UnifiedPost): Promise<PublishResult>;
  schedulePost(post: UnifiedPost): Promise<ScheduleResult>;
  getPostStatus(
    id: string,
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<PostStatus>;
  deleteOrCancelPost(
    id: string,
    accessToken?: string,
    isSandbox?: boolean
  ): Promise<void>;
  disconnect(accessToken?: string, isSandbox?: boolean): Promise<void>;
}
