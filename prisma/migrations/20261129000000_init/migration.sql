-- AdPilot Initial PostgreSQL Schema Migration (48 Entities)

-- Generated from prisma/schema.prisma



CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "systemRole" TEXT NOT NULL DEFAULT 'USER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "emailVerifiedAt" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "requireApprovalForOrganic" BOOLEAN NOT NULL DEFAULT true,
    "requireApprovalForPaid" BOOLEAN NOT NULL DEFAULT true,
    "maxDailyBudget" DECIMAL(18,4) NOT NULL DEFAULT 5000.0000,
    "maxCampaignBudget" DECIMAL(18,4) NOT NULL DEFAULT 50000.0000,
    "emergencyStopActive" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationMember" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'EDITOR',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "invitedEmail" TEXT,
    "permissions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrganizationMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "contactName" TEXT,
    "contactEmail" TEXT,
    "website" TEXT,
    "industry" TEXT,
    "inviteToken" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "approvalPolicy" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "website" TEXT,
    "description" TEXT,
    "industry" TEXT,
    "logoUrl" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#10B981',
    "secondaryColor" TEXT NOT NULL DEFAULT '#0F172A',
    "accentColor" TEXT NOT NULL DEFAULT '#34D399',
    "typography" JSONB,
    "guidelines" TEXT,
    "writingTone" TEXT NOT NULL DEFAULT 'Clear, trustworthy, customer-focused',
    "targetAudience" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BrandAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "mediaAssetId" TEXT,
    "name" TEXT NOT NULL,
    "assetType" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BrandAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialConnection" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "encryptedAccessToken" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "scopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "oauthState" TEXT,
    "pkceVerifierHash" TEXT,
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "externalUserId" TEXT,
    "externalUserName" TEXT,
    "metadata" JSONB,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SocialConnection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SocialAccount" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "socialConnectionId" TEXT NOT NULL,
    "clientId" TEXT,
    "brandId" TEXT,
    "provider" TEXT NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "handle" TEXT,
    "accountType" TEXT NOT NULL DEFAULT 'BUSINESS',
    "avatarUrl" TEXT,
    "isSelected" BOOLEAN NOT NULL DEFAULT true,
    "capabilities" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SocialAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvertisingAccount" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "brandId" TEXT,
    "provider" TEXT NOT NULL,
    "externalAccountId" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "encryptedAccessToken" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "dailySpendLimit" DECIMAL(18,4),
    "isSandbox" BOOLEAN NOT NULL DEFAULT false,
    "capabilities" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdvertisingAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlatformPermission" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "socialConnectionId" TEXT,
    "advertisingAccountId" TEXT,
    "provider" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformPermission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "brandId" TEXT,
    "createdById" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "biddingStrategy" TEXT NOT NULL DEFAULT 'LOWEST_COST',
    "bidAmount" DECIMAL(18,4),
    "contentHash" TEXT NOT NULL,
    "approvedContentHash" TEXT,
    "finalConfirmedAt" TIMESTAMP(3),
    "finalConfirmedById" TEXT,
    "finalConfirmationHash" TEXT,
    "emergencyPausedAt" TIMESTAMP(3),
    "emergencyPauseReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CampaignPlatform" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "advertisingAccountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "placements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "platformConfig" JSONB,
    "validationErrors" JSONB,
    "lastError" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CampaignPlatform_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CampaignAudience" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "locations" JSONB NOT NULL,
    "ageMin" INTEGER NOT NULL DEFAULT 18,
    "ageMax" INTEGER NOT NULL DEFAULT 65,
    "genders" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "interests" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "behaviors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "customAudiences" JSONB,
    "exclusions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CampaignAudience_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CampaignBudget" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "budgetType" TEXT NOT NULL DEFAULT 'DAILY',
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "spentAmount" DECIMAL(18,4) NOT NULL DEFAULT 0.0000,
    "pacingStrategy" TEXT NOT NULL DEFAULT 'STANDARD',
    "capAmount" DECIMAL(18,4),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CampaignBudget_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdGroup" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignPlatformId" TEXT,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "optimizationGoal" TEXT NOT NULL DEFAULT 'CONVERSIONS',
    "billingEvent" TEXT NOT NULL DEFAULT 'IMPRESSIONS',
    "bidAmount" DECIMAL(18,4),
    "placements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "scheduleStart" TIMESTAMP(3),
    "scheduleEnd" TIMESTAMP(3),
    "targetingOverride" JSONB,
    "externalAdGroupId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Advertisement" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "brandId" TEXT,
    "campaignId" TEXT,
    "adGroupId" TEXT,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'AI_GENERATED',
    "category" TEXT NOT NULL DEFAULT 'PRODUCT',
    "objective" TEXT NOT NULL DEFAULT 'SALES',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "originalHeadline" TEXT,
    "originalPrimaryText" TEXT,
    "originalDescription" TEXT,
    "originalCta" TEXT,
    "originalHashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "headline" TEXT NOT NULL,
    "primaryText" TEXT NOT NULL,
    "description" TEXT,
    "cta" TEXT NOT NULL DEFAULT 'Learn More',
    "hashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "hooks" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "landingPageUrl" TEXT,
    "tone" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "targetAudience" TEXT,
    "contentHash" TEXT NOT NULL,
    "approvedContentHash" TEXT,
    "platformVariations" JSONB,
    "videoScript" JSONB,
    "storyboard" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Advertisement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdCreative" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "advertisementId" TEXT,
    "brandId" TEXT,
    "mediaAssetId" TEXT,
    "name" TEXT NOT NULL,
    "creativeType" TEXT NOT NULL DEFAULT 'IMAGE',
    "format" TEXT NOT NULL DEFAULT 'SQUARE',
    "aspectRatio" TEXT NOT NULL DEFAULT '1:1',
    "width" INTEGER,
    "height" INTEGER,
    "durationSeconds" DOUBLE PRECISION,
    "headline" TEXT,
    "bodyCopy" TEXT,
    "cta" TEXT,
    "landingUrl" TEXT,
    "overlayConfig" JSONB,
    "templateKey" TEXT,
    "externalCreativeId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdCreative_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreativeGeneration" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "advertisementId" TEXT,
    "brandId" TEXT,
    "aiProviderId" TEXT,
    "aiModelId" TEXT,
    "createdById" TEXT,
    "promptInput" JSONB NOT NULL,
    "outputPayload" JSONB NOT NULL,
    "generationType" TEXT NOT NULL,
    "variationsCount" INTEGER NOT NULL DEFAULT 1,
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "estimatedCost" DECIMAL(18,6) NOT NULL DEFAULT 0.000000,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CreativeGeneration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CreativeVersion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "advertisementId" TEXT,
    "contentPostId" TEXT,
    "adCreativeId" TEXT,
    "versionNumber" INTEGER NOT NULL,
    "versionType" TEXT NOT NULL,
    "platform" TEXT,
    "headline" TEXT,
    "caption" TEXT,
    "description" TEXT,
    "cta" TEXT,
    "hashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "mediaAssetId" TEXT,
    "dimensions" JSONB,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CreativeVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContentPost" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "brandId" TEXT,
    "advertisementId" TEXT,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'UPLOADED_EXISTING',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "originalCaption" TEXT NOT NULL,
    "originalHeadline" TEXT,
    "caption" TEXT NOT NULL,
    "headline" TEXT,
    "description" TEXT,
    "cta" TEXT,
    "hashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "landingPageUrl" TEXT,
    "mediaAssetIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "contentHash" TEXT NOT NULL,
    "approvedContentHash" TEXT,
    "aiUsed" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContentPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ContentPostPlatform" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contentPostId" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'FEED_POST',
    "adaptedCaption" TEXT NOT NULL,
    "adaptedHeadline" TEXT,
    "adaptedHashtags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "adaptedMediaAssetId" TEXT,
    "aspectRatio" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "validationWarnings" JSONB,
    "errorMessage" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContentPostPlatform_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "brandId" TEXT,
    "uploadedById" TEXT,
    "parentAssetId" TEXT,
    "fileName" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "extension" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSeconds" DOUBLE PRECISION,
    "aspectRatio" TEXT,
    "storageDriver" TEXT NOT NULL DEFAULT 'local',
    "storageKey" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "checksumSha256" TEXT NOT NULL,
    "isOriginal" BOOLEAN NOT NULL DEFAULT true,
    "variantLabel" TEXT,
    "processingStatus" TEXT NOT NULL DEFAULT 'READY',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublishingJob" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contentPostId" TEXT,
    "campaignId" TEXT,
    "queueName" TEXT NOT NULL,
    "pgBossJobId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "payload" JSONB NOT NULL,
    "resultSummary" JSONB,
    "lastError" TEXT,
    "scheduledFor" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PublishingJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublishingResult" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "publishingJobId" TEXT NOT NULL,
    "contentPostId" TEXT,
    "contentPostPlatformId" TEXT,
    "campaignPlatformId" TEXT,
    "provider" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "externalId" TEXT,
    "externalUrl" TEXT,
    "requestSnapshot" JSONB,
    "responseSnapshot" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PublishingResult_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PublishingSchedule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contentPostId" TEXT NOT NULL,
    "scheduledById" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "recurrenceRule" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "pgBossJobId" TEXT,
    "executedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PublishingSchedule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "clientId" TEXT,
    "targetType" TEXT NOT NULL,
    "contentPostId" TEXT,
    "advertisementId" TEXT,
    "campaignId" TEXT,
    "requestedById" TEXT NOT NULL,
    "assignedApproverId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "stepNumber" INTEGER NOT NULL DEFAULT 1,
    "totalSteps" INTEGER NOT NULL DEFAULT 1,
    "contentHash" TEXT NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "notes" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "invalidatedAt" TIMESTAMP(3),
    "invalidationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApprovalEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "approvalRequestId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "comment" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApprovalEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlatformPostReference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "contentPostId" TEXT NOT NULL,
    "contentPostPlatformId" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalPostId" TEXT NOT NULL,
    "externalUrl" TEXT,
    "platformStatus" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "rawMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformPostReference_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlatformCampaignReference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignPlatformId" TEXT NOT NULL,
    "advertisingAccountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalCampaignId" TEXT NOT NULL,
    "externalAdGroupIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "externalAdIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "platformStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pausedAt" TIMESTAMP(3),
    "rawMetadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PlatformCampaignReference_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PerformanceMetric" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "clientId" TEXT,
    "channelType" TEXT NOT NULL,
    "sourceTruth" TEXT NOT NULL DEFAULT 'PLATFORM_REPORTED',
    "provider" TEXT NOT NULL,
    "metricDate" TIMESTAMP(3) NOT NULL,
    "contentPostId" TEXT,
    "campaignId" TEXT,
    "adCreativeId" TEXT,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "engagements" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "shares" INTEGER NOT NULL DEFAULT 0,
    "videoViews" INTEGER NOT NULL DEFAULT 0,
    "watchTimeSeconds" INTEGER,
    "followerGrowth" INTEGER,
    "linkClicks" INTEGER,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "spend" DECIMAL(18,4) NOT NULL DEFAULT 0.0000,
    "conversions" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,
    "purchases" INTEGER NOT NULL DEFAULT 0,
    "revenue" DECIMAL(18,4) NOT NULL DEFAULT 0.0000,
    "ctr" DECIMAL(10,4),
    "cpc" DECIMAL(18,4),
    "cpm" DECIMAL(18,4),
    "cpa" DECIMAL(18,4),
    "roas" DECIMAL(10,4),
    "frequency" DECIMAL(10,4),
    "rawMetrics" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PerformanceMetric_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AttributionEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "trackingIntegrationId" TEXT,
    "campaignId" TEXT,
    "contentPostId" TEXT,
    "eventName" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "sourcePlatform" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmContent" TEXT,
    "value" DECIMAL(18,4) NOT NULL DEFAULT 0.0000,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AttributionEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OptimizationRecommendation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "campaignId" TEXT,
    "contentPostId" TEXT,
    "scope" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "supportingData" JSONB NOT NULL,
    "suggestedAction" JSONB NOT NULL,
    "impactScore" INTEGER NOT NULL DEFAULT 75,
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OptimizationRecommendation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OptimizationExperiment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "recommendationId" TEXT,
    "campaignId" TEXT,
    "name" TEXT NOT NULL,
    "hypothesis" TEXT NOT NULL,
    "variantAConfig" JSONB NOT NULL,
    "variantBConfig" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "winnerVariant" TEXT,
    "results" JSONB,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OptimizationExperiment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrackingIntegration" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "brandId" TEXT,
    "name" TEXT NOT NULL,
    "integrationType" TEXT NOT NULL,
    "pixelId" TEXT,
    "encryptedSecret" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "verifiedAt" TIMESTAMP(3),
    "config" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrackingIntegration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "monthlyPriceUsd" DECIMAL(18,2) NOT NULL,
    "annualPriceUsd" DECIMAL(18,2) NOT NULL,
    "monthlyPriceNgn" DECIMAL(18,2) NOT NULL,
    "annualPriceNgn" DECIMAL(18,2) NOT NULL,
    "aiCreditsMonthly" INTEGER NOT NULL,
    "maxSocialAccounts" INTEGER NOT NULL,
    "maxAdAccounts" INTEGER NOT NULL,
    "maxWorkspaces" INTEGER NOT NULL,
    "maxTeamMembers" INTEGER NOT NULL,
    "storageLimitMb" INTEGER NOT NULL,
    "videoMinutesMonthly" INTEGER NOT NULL,
    "allowPaidCampaigns" BOOLEAN NOT NULL DEFAULT false,
    "allowAgencyClients" BOOLEAN NOT NULL DEFAULT false,
    "trialDays" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "features" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "billingInterval" TEXT NOT NULL DEFAULT 'MONTHLY',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "paymentProvider" TEXT NOT NULL DEFAULT 'NONE',
    "externalCustomerId" TEXT,
    "externalSubscriptionId" TEXT,
    "aiCreditsBalance" INTEGER NOT NULL DEFAULT 50,
    "aiCreditsUsedThisPeriod" INTEGER NOT NULL DEFAULT 0,
    "storageBytesUsed" BIGINT NOT NULL DEFAULT 0,
    "videoSecondsUsed" INTEGER NOT NULL DEFAULT 0,
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "failedPaymentCount" INTEGER NOT NULL DEFAULT 0,
    "lastPaymentError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UsageRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "userId" TEXT,
    "category" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'count',
    "creditsCharged" INTEGER NOT NULL DEFAULT 0,
    "unitCostUsd" DECIMAL(18,6) NOT NULL DEFAULT 0.000000,
    "metadata" JSONB,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UsageRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "invoiceNumber" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "billingReason" TEXT NOT NULL DEFAULT 'SUBSCRIPTION',
    "provider" TEXT NOT NULL DEFAULT 'STRIPE',
    "externalInvoiceId" TEXT,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "lineItems" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "provider" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "externalTransactionId" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "purpose" TEXT NOT NULL DEFAULT 'SUBSCRIPTION',
    "creditsAdded" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "rawResponse" JSONB,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "type" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "actionUrl" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "deliveryStatus" TEXT NOT NULL DEFAULT 'DELIVERED',
    "readAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "signatureValid" BOOLEAN NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "payload" JSONB NOT NULL,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "actorUserId" TEXT,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "beforeState" JSONB,
    "afterState" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "APIUsageLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "aiProviderId" TEXT,
    "aiModelId" TEXT,
    "service" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "costUsd" DECIMAL(18,6) NOT NULL DEFAULT 0.000000,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "APIUsageLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AIProvider" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "providerType" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "encryptedApiKey" TEXT,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "fallbackProviderSlug" TEXT,
    "capabilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "healthStatus" TEXT NOT NULL DEFAULT 'UNCONFIGURED',
    "lastTestedAt" TIMESTAMP(3),
    "config" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AIProvider_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AIModel" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "modelIdentifier" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "capabilities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "inputCostPer1k" DECIMAL(18,6) NOT NULL DEFAULT 0.001000,
    "outputCostPer1k" DECIMAL(18,6) NOT NULL DEFAULT 0.003000,
    "maxTokens" INTEGER NOT NULL DEFAULT 4096,
    "fallbackModelId" TEXT,
    "config" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AIModel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SystemSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "description" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("id")
);



-- Indexes & Unique Constraints

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE INDEX "User_systemRole_idx" ON "User"("systemRole");

CREATE UNIQUE INDEX "UserSession_tokenHash_key" ON "UserSession"("tokenHash");

CREATE INDEX "UserSession_userId_revokedAt_idx" ON "UserSession"("userId", "revokedAt");

CREATE INDEX "UserSession_expiresAt_idx" ON "UserSession"("expiresAt");

CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

CREATE UNIQUE INDEX "OrganizationMember_organizationId_userId_key" ON "OrganizationMember"("organizationId", "userId");

CREATE INDEX "OrganizationMember_userId_idx" ON "OrganizationMember"("userId");

CREATE INDEX "OrganizationMember_organizationId_role_idx" ON "OrganizationMember"("organizationId", "role");

CREATE UNIQUE INDEX "Workspace_organizationId_slug_key" ON "Workspace"("organizationId", "slug");

CREATE INDEX "Workspace_organizationId_idx" ON "Workspace"("organizationId");

CREATE UNIQUE INDEX "Client_inviteToken_key" ON "Client"("inviteToken");

CREATE UNIQUE INDEX "Client_organizationId_slug_key" ON "Client"("organizationId", "slug");

CREATE INDEX "Client_organizationId_status_idx" ON "Client"("organizationId", "status");

CREATE INDEX "Brand_organizationId_idx" ON "Brand"("organizationId");

CREATE INDEX "Brand_organizationId_clientId_idx" ON "Brand"("organizationId", "clientId");

CREATE INDEX "BrandAsset_brandId_idx" ON "BrandAsset"("brandId");

CREATE INDEX "BrandAsset_organizationId_idx" ON "BrandAsset"("organizationId");

CREATE INDEX "SocialConnection_organizationId_provider_status_idx" ON "SocialConnection"("organizationId", "provider", "status");

CREATE UNIQUE INDEX "SocialAccount_organizationId_provider_externalAccountId_key" ON "SocialAccount"("organizationId", "provider", "externalAccountId");

CREATE INDEX "SocialAccount_organizationId_provider_idx" ON "SocialAccount"("organizationId", "provider");

CREATE UNIQUE INDEX "AdvertisingAccount_organizationId_provider_externalAccountId_key" ON "AdvertisingAccount"("organizationId", "provider", "externalAccountId");

CREATE INDEX "AdvertisingAccount_organizationId_provider_status_idx" ON "AdvertisingAccount"("organizationId", "provider", "status");

CREATE INDEX "PlatformPermission_organizationId_provider_idx" ON "PlatformPermission"("organizationId", "provider");

CREATE INDEX "Campaign_organizationId_status_idx" ON "Campaign"("organizationId", "status");

CREATE INDEX "Campaign_organizationId_clientId_idx" ON "Campaign"("organizationId", "clientId");

CREATE UNIQUE INDEX "CampaignPlatform_campaignId_advertisingAccountId_key" ON "CampaignPlatform"("campaignId", "advertisingAccountId");

CREATE INDEX "CampaignPlatform_organizationId_provider_idx" ON "CampaignPlatform"("organizationId", "provider");

CREATE INDEX "CampaignAudience_campaignId_idx" ON "CampaignAudience"("campaignId");

CREATE INDEX "CampaignBudget_campaignId_idx" ON "CampaignBudget"("campaignId");

CREATE INDEX "AdGroup_campaignId_idx" ON "AdGroup"("campaignId");

CREATE INDEX "Advertisement_organizationId_status_idx" ON "Advertisement"("organizationId", "status");

CREATE INDEX "Advertisement_organizationId_sourceType_idx" ON "Advertisement"("organizationId", "sourceType");

CREATE INDEX "AdCreative_organizationId_idx" ON "AdCreative"("organizationId");

CREATE INDEX "AdCreative_advertisementId_idx" ON "AdCreative"("advertisementId");

CREATE INDEX "CreativeGeneration_organizationId_generationType_idx" ON "CreativeGeneration"("organizationId", "generationType");

CREATE INDEX "CreativeVersion_advertisementId_versionNumber_idx" ON "CreativeVersion"("advertisementId", "versionNumber");

CREATE INDEX "CreativeVersion_contentPostId_versionNumber_idx" ON "CreativeVersion"("contentPostId", "versionNumber");

CREATE INDEX "ContentPost_organizationId_status_idx" ON "ContentPost"("organizationId", "status");

CREATE INDEX "ContentPost_organizationId_clientId_idx" ON "ContentPost"("organizationId", "clientId");

CREATE UNIQUE INDEX "ContentPostPlatform_contentPostId_socialAccountId_key" ON "ContentPostPlatform"("contentPostId", "socialAccountId");

CREATE INDEX "ContentPostPlatform_organizationId_status_idx" ON "ContentPostPlatform"("organizationId", "status");

CREATE INDEX "MediaAsset_organizationId_mediaType_idx" ON "MediaAsset"("organizationId", "mediaType");

CREATE INDEX "MediaAsset_parentAssetId_idx" ON "MediaAsset"("parentAssetId");

CREATE UNIQUE INDEX "PublishingJob_idempotencyKey_key" ON "PublishingJob"("idempotencyKey");

CREATE INDEX "PublishingJob_organizationId_status_idx" ON "PublishingJob"("organizationId", "status");

CREATE INDEX "PublishingJob_queueName_status_idx" ON "PublishingJob"("queueName", "status");

CREATE INDEX "PublishingResult_publishingJobId_idx" ON "PublishingResult"("publishingJobId");

CREATE INDEX "PublishingResult_contentPostId_status_idx" ON "PublishingResult"("contentPostId", "status");

CREATE INDEX "PublishingSchedule_status_scheduledAt_idx" ON "PublishingSchedule"("status", "scheduledAt");

CREATE INDEX "PublishingSchedule_organizationId_scheduledAt_idx" ON "PublishingSchedule"("organizationId", "scheduledAt");

CREATE INDEX "ApprovalRequest_organizationId_status_idx" ON "ApprovalRequest"("organizationId", "status");

CREATE INDEX "ApprovalRequest_contentPostId_status_idx" ON "ApprovalRequest"("contentPostId", "status");

CREATE INDEX "ApprovalRequest_campaignId_status_idx" ON "ApprovalRequest"("campaignId", "status");

CREATE INDEX "ApprovalEvent_approvalRequestId_idx" ON "ApprovalEvent"("approvalRequestId");

CREATE INDEX "ApprovalEvent_organizationId_createdAt_idx" ON "ApprovalEvent"("organizationId", "createdAt");

CREATE UNIQUE INDEX "PlatformPostReference_contentPostPlatformId_key" ON "PlatformPostReference"("contentPostPlatformId");

CREATE UNIQUE INDEX "PlatformPostReference_provider_externalPostId_key" ON "PlatformPostReference"("provider", "externalPostId");

CREATE INDEX "PlatformPostReference_organizationId_provider_idx" ON "PlatformPostReference"("organizationId", "provider");

CREATE UNIQUE INDEX "PlatformCampaignReference_campaignPlatformId_key" ON "PlatformCampaignReference"("campaignPlatformId");

CREATE UNIQUE INDEX "PlatformCampaignReference_provider_externalCampaignId_key" ON "PlatformCampaignReference"("provider", "externalCampaignId");

CREATE INDEX "PlatformCampaignReference_organizationId_provider_idx" ON "PlatformCampaignReference"("organizationId", "provider");

CREATE INDEX "PerformanceMetric_organizationId_channelType_metricDate_idx" ON "PerformanceMetric"("organizationId", "channelType", "metricDate");

CREATE INDEX "PerformanceMetric_campaignId_idx" ON "PerformanceMetric"("campaignId");

CREATE INDEX "PerformanceMetric_contentPostId_idx" ON "PerformanceMetric"("contentPostId");

CREATE UNIQUE INDEX "AttributionEvent_eventId_key" ON "AttributionEvent"("eventId");

CREATE INDEX "AttributionEvent_organizationId_occurredAt_idx" ON "AttributionEvent"("organizationId", "occurredAt");

CREATE INDEX "OptimizationRecommendation_organizationId_scope_status_idx" ON "OptimizationRecommendation"("organizationId", "scope", "status");

CREATE INDEX "OptimizationExperiment_organizationId_status_idx" ON "OptimizationExperiment"("organizationId", "status");

CREATE INDEX "TrackingIntegration_organizationId_idx" ON "TrackingIntegration"("organizationId");

CREATE UNIQUE INDEX "Plan_code_key" ON "Plan"("code");

CREATE UNIQUE INDEX "Subscription_organizationId_key" ON "Subscription"("organizationId");

CREATE INDEX "UsageRecord_organizationId_category_recordedAt_idx" ON "UsageRecord"("organizationId", "category", "recordedAt");

CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");

CREATE INDEX "Invoice_organizationId_status_idx" ON "Invoice"("organizationId", "status");

CREATE UNIQUE INDEX "PaymentTransaction_reference_key" ON "PaymentTransaction"("reference");

CREATE INDEX "PaymentTransaction_organizationId_status_idx" ON "PaymentTransaction"("organizationId", "status");

CREATE INDEX "Notification_organizationId_isRead_createdAt_idx" ON "Notification"("organizationId", "isRead", "createdAt");

CREATE INDEX "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");

CREATE UNIQUE INDEX "WebhookEvent_provider_externalEventId_key" ON "WebhookEvent"("provider", "externalEventId");

CREATE INDEX "WebhookEvent_provider_status_idx" ON "WebhookEvent"("provider", "status");

CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

CREATE INDEX "APIUsageLog_organizationId_service_createdAt_idx" ON "APIUsageLog"("organizationId", "service", "createdAt");

CREATE UNIQUE INDEX "AIProvider_slug_key" ON "AIProvider"("slug");

CREATE INDEX "AIProvider_isEnabled_priority_idx" ON "AIProvider"("isEnabled", "priority");

CREATE UNIQUE INDEX "AIModel_providerId_modelIdentifier_key" ON "AIModel"("providerId", "modelIdentifier");

CREATE INDEX "AIModel_isEnabled_priority_idx" ON "AIModel"("isEnabled", "priority");

CREATE UNIQUE INDEX "SystemSetting_key_key" ON "SystemSetting"("key");



-- Foreign Keys

ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Client" ADD CONSTRAINT "Client_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Brand" ADD CONSTRAINT "Brand_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Brand" ADD CONSTRAINT "Brand_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Brand" ADD CONSTRAINT "Brand_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BrandAsset" ADD CONSTRAINT "BrandAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BrandAsset" ADD CONSTRAINT "BrandAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BrandAsset" ADD CONSTRAINT "BrandAsset_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SocialConnection" ADD CONSTRAINT "SocialConnection_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_socialConnectionId_fkey" FOREIGN KEY ("socialConnectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SocialAccount" ADD CONSTRAINT "SocialAccount_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdvertisingAccount" ADD CONSTRAINT "AdvertisingAccount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdvertisingAccount" ADD CONSTRAINT "AdvertisingAccount_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdvertisingAccount" ADD CONSTRAINT "AdvertisingAccount_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdvertisingAccount" ADD CONSTRAINT "AdvertisingAccount_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PlatformPermission" ADD CONSTRAINT "PlatformPermission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformPermission" ADD CONSTRAINT "PlatformPermission_socialConnectionId_fkey" FOREIGN KEY ("socialConnectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformPermission" ADD CONSTRAINT "PlatformPermission_advertisingAccountId_fkey" FOREIGN KEY ("advertisingAccountId") REFERENCES "AdvertisingAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_finalConfirmedById_fkey" FOREIGN KEY ("finalConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CampaignPlatform" ADD CONSTRAINT "CampaignPlatform_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignPlatform" ADD CONSTRAINT "CampaignPlatform_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignPlatform" ADD CONSTRAINT "CampaignPlatform_advertisingAccountId_fkey" FOREIGN KEY ("advertisingAccountId") REFERENCES "AdvertisingAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignAudience" ADD CONSTRAINT "CampaignAudience_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignAudience" ADD CONSTRAINT "CampaignAudience_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignBudget" ADD CONSTRAINT "CampaignBudget_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CampaignBudget" ADD CONSTRAINT "CampaignBudget_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdGroup" ADD CONSTRAINT "AdGroup_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdGroup" ADD CONSTRAINT "AdGroup_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdGroup" ADD CONSTRAINT "AdGroup_campaignPlatformId_fkey" FOREIGN KEY ("campaignPlatformId") REFERENCES "CampaignPlatform"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_adGroupId_fkey" FOREIGN KEY ("adGroupId") REFERENCES "AdGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Advertisement" ADD CONSTRAINT "Advertisement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeGeneration" ADD CONSTRAINT "CreativeGeneration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreativeGeneration" ADD CONSTRAINT "CreativeGeneration_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeGeneration" ADD CONSTRAINT "CreativeGeneration_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeGeneration" ADD CONSTRAINT "CreativeGeneration_aiProviderId_fkey" FOREIGN KEY ("aiProviderId") REFERENCES "AIProvider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeGeneration" ADD CONSTRAINT "CreativeGeneration_aiModelId_fkey" FOREIGN KEY ("aiModelId") REFERENCES "AIModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeVersion" ADD CONSTRAINT "CreativeVersion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreativeVersion" ADD CONSTRAINT "CreativeVersion_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreativeVersion" ADD CONSTRAINT "CreativeVersion_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CreativeVersion" ADD CONSTRAINT "CreativeVersion_adCreativeId_fkey" FOREIGN KEY ("adCreativeId") REFERENCES "AdCreative"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CreativeVersion" ADD CONSTRAINT "CreativeVersion_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ContentPost" ADD CONSTRAINT "ContentPost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContentPostPlatform" ADD CONSTRAINT "ContentPostPlatform_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContentPostPlatform" ADD CONSTRAINT "ContentPostPlatform_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContentPostPlatform" ADD CONSTRAINT "ContentPostPlatform_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ContentPostPlatform" ADD CONSTRAINT "ContentPostPlatform_adaptedMediaAssetId_fkey" FOREIGN KEY ("adaptedMediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_parentAssetId_fkey" FOREIGN KEY ("parentAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublishingJob" ADD CONSTRAINT "PublishingJob_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingJob" ADD CONSTRAINT "PublishingJob_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingJob" ADD CONSTRAINT "PublishingJob_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingResult" ADD CONSTRAINT "PublishingResult_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingResult" ADD CONSTRAINT "PublishingResult_publishingJobId_fkey" FOREIGN KEY ("publishingJobId") REFERENCES "PublishingJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingResult" ADD CONSTRAINT "PublishingResult_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingResult" ADD CONSTRAINT "PublishingResult_contentPostPlatformId_fkey" FOREIGN KEY ("contentPostPlatformId") REFERENCES "ContentPostPlatform"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublishingResult" ADD CONSTRAINT "PublishingResult_campaignPlatformId_fkey" FOREIGN KEY ("campaignPlatformId") REFERENCES "CampaignPlatform"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PublishingSchedule" ADD CONSTRAINT "PublishingSchedule_scheduledById_fkey" FOREIGN KEY ("scheduledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_advertisementId_fkey" FOREIGN KEY ("advertisementId") REFERENCES "Advertisement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_assignedApproverId_fkey" FOREIGN KEY ("assignedApproverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ApprovalEvent" ADD CONSTRAINT "ApprovalEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalEvent" ADD CONSTRAINT "ApprovalEvent_approvalRequestId_fkey" FOREIGN KEY ("approvalRequestId") REFERENCES "ApprovalRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ApprovalEvent" ADD CONSTRAINT "ApprovalEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PlatformPostReference" ADD CONSTRAINT "PlatformPostReference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformPostReference" ADD CONSTRAINT "PlatformPostReference_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformPostReference" ADD CONSTRAINT "PlatformPostReference_contentPostPlatformId_fkey" FOREIGN KEY ("contentPostPlatformId") REFERENCES "ContentPostPlatform"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformPostReference" ADD CONSTRAINT "PlatformPostReference_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "SocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformCampaignReference" ADD CONSTRAINT "PlatformCampaignReference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformCampaignReference" ADD CONSTRAINT "PlatformCampaignReference_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformCampaignReference" ADD CONSTRAINT "PlatformCampaignReference_campaignPlatformId_fkey" FOREIGN KEY ("campaignPlatformId") REFERENCES "CampaignPlatform"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlatformCampaignReference" ADD CONSTRAINT "PlatformCampaignReference_advertisingAccountId_fkey" FOREIGN KEY ("advertisingAccountId") REFERENCES "AdvertisingAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PerformanceMetric" ADD CONSTRAINT "PerformanceMetric_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PerformanceMetric" ADD CONSTRAINT "PerformanceMetric_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PerformanceMetric" ADD CONSTRAINT "PerformanceMetric_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PerformanceMetric" ADD CONSTRAINT "PerformanceMetric_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PerformanceMetric" ADD CONSTRAINT "PerformanceMetric_adCreativeId_fkey" FOREIGN KEY ("adCreativeId") REFERENCES "AdCreative"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_trackingIntegrationId_fkey" FOREIGN KEY ("trackingIntegrationId") REFERENCES "TrackingIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AttributionEvent" ADD CONSTRAINT "AttributionEvent_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OptimizationRecommendation" ADD CONSTRAINT "OptimizationRecommendation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OptimizationRecommendation" ADD CONSTRAINT "OptimizationRecommendation_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OptimizationRecommendation" ADD CONSTRAINT "OptimizationRecommendation_contentPostId_fkey" FOREIGN KEY ("contentPostId") REFERENCES "ContentPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OptimizationExperiment" ADD CONSTRAINT "OptimizationExperiment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OptimizationExperiment" ADD CONSTRAINT "OptimizationExperiment_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "OptimizationRecommendation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OptimizationExperiment" ADD CONSTRAINT "OptimizationExperiment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TrackingIntegration" ADD CONSTRAINT "TrackingIntegration_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrackingIntegration" ADD CONSTRAINT "TrackingIntegration_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "APIUsageLog" ADD CONSTRAINT "APIUsageLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "APIUsageLog" ADD CONSTRAINT "APIUsageLog_aiProviderId_fkey" FOREIGN KEY ("aiProviderId") REFERENCES "AIProvider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "APIUsageLog" ADD CONSTRAINT "APIUsageLog_aiModelId_fkey" FOREIGN KEY ("aiModelId") REFERENCES "AIModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AIModel" ADD CONSTRAINT "AIModel_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "AIProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;

