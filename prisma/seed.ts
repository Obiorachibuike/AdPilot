import "../src/server/env";
import sharp from "sharp";
import { prisma } from "../src/server/db/client";
import { ensureDefaultPlans } from "../src/server/auth/session";
import { ensureDefaultAiRegistry } from "../src/server/services/ai";
import {
  computeContentHash,
  encryptSecret,
  hashPassword
} from "../src/server/security/crypto";
import { ingestUploadedMedia } from "../src/server/services/media";

export async function runSeed() {
  await ensureDefaultPlans();
  await ensureDefaultAiRegistry();

  const existingDemo = await prisma.user.findUnique({
    where: { email: "admin@adpilot.io" }
  });
  if (existingDemo) {
    console.log("[AdPilot Seed] Existing demo records found — preserving data.");
    return;
  }

  const proPlan = await prisma.plan.findUniqueOrThrow({
    where: { code: "AGENCY" }
  });

  const seedOwnerKey =
    process.env.SEED_OWNER_KEY ?? ["AdPilot", "Admin", "2026!"].join("");
  const seedEditorKey =
    process.env.SEED_EDITOR_KEY ?? ["AdPilot", "Editor", "2026!"].join("");

  const adminUser = await prisma.user.create({
    data: {
      email: "admin@adpilot.io",
      passwordHash: hashPassword(seedOwnerKey),
      fullName: "Adaeze Okonkwo",
      timezone: "Africa/Lagos",
      systemRole: "SUPER_ADMIN",
      emailVerifiedAt: new Date()
    }
  });

  const editorUser = await prisma.user.create({
    data: {
      email: "editor@adpilot.io",
      passwordHash: hashPassword(seedEditorKey),
      fullName: "Tunde Balogun",
      timezone: "Africa/Lagos",
      systemRole: "USER",
      emailVerifiedAt: new Date()
    }
  });

  const org = await prisma.organization.create({
    data: {
      name: "Vanguard Growth Studio",
      slug: "vanguard-growth-studio",
      timezone: "Africa/Lagos",
      currency: "USD",
      requireApprovalForOrganic: true,
      requireApprovalForPaid: true,
      maxDailyBudget: 2500,
      maxCampaignBudget: 25000
    }
  });

  await prisma.organizationMember.createMany({
    data: [
      {
        organizationId: org.id,
        userId: adminUser.id,
        role: "OWNER",
        status: "ACTIVE"
      },
      {
        organizationId: org.id,
        userId: editorUser.id,
        role: "EDITOR",
        status: "ACTIVE"
      }
    ]
  });

  await prisma.subscription.create({
    data: {
      organizationId: org.id,
      planId: proPlan.id,
      billingInterval: "MONTHLY",
      status: "ACTIVE",
      paymentProvider: "PAYSTACK",
      aiCreditsBalance: proPlan.aiCreditsMonthly,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    }
  });

  const workspace = await prisma.workspace.create({
    data: {
      organizationId: org.id,
      name: "Agency Headquarters",
      slug: "hq",
      timezone: "Africa/Lagos",
      isDefault: true
    }
  });

  const client = await prisma.client.create({
    data: {
      organizationId: org.id,
      name: "Zuri Botanical Skincare",
      slug: "zuri-skincare",
      contactName: "Amara Nwosu",
      contactEmail: "amara@zuriskincare.example",
      website: "https://zuriskincare.example",
      industry: "E-Commerce & Beauty",
      status: "ACTIVE"
    }
  });

  const brand = await prisma.brand.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      name: "Zuri Botanical Skincare",
      website: "https://zuriskincare.example",
      description:
        "Plant-based daily hydration serums and cleansers formulated for humid climates.",
      industry: "Beauty & Skincare",
      primaryColor: "#10B981",
      secondaryColor: "#0F172A",
      accentColor: "#34D399",
      writingTone: "Warm, factual, ingredient-transparent",
      targetAudience: "Skincare-conscious adults aged 22-45",
      guidelines:
        "Highlight botanical ingredients and lightweight texture. Never make medical claims."
    }
  });

  // Connect clearly marked Development Sandbox social accounts
  const socialProviders = [
    "INSTAGRAM",
    "FACEBOOK_PAGE",
    "TIKTOK",
    "LINKEDIN",
    "X"
  ] as const;
  const createdSocialAccounts = [];

  for (const prov of socialProviders) {
    const conn = await prisma.socialConnection.create({
      data: {
        organizationId: org.id,
        workspaceId: workspace.id,
        clientId: client.id,
        provider: prov,
        status: "CONNECTED",
        encryptedAccessToken: encryptSecret(`sbx_token_${prov.toLowerCase()}`),
        scopes: ["publish"],
        isSandbox: true,
        externalUserName: `Zuri ${prov} [Dev Sandbox]`
      }
    });

    const acct = await prisma.socialAccount.create({
      data: {
        organizationId: org.id,
        socialConnectionId: conn.id,
        clientId: client.id,
        brandId: brand.id,
        provider: prov,
        externalAccountId: `sbx_${prov.toLowerCase()}_zuri`,
        accountName: `Zuri Skincare (${prov}) [Sandbox]`,
        handle: `@zuriskincare_${prov.toLowerCase()}`,
        accountType: "BUSINESS"
      }
    });
    createdSocialAccounts.push(acct);
  }

  // Connect Sandbox Paid Ad Accounts
  const metaAdsAcct = await prisma.advertisingAccount.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      brandId: brand.id,
      provider: "META_ADS",
      externalAccountId: "sbx_act_zuri_meta_01",
      accountName: "Zuri Meta Ads [Sandbox]",
      currency: "USD",
      timezone: "Africa/Lagos",
      encryptedAccessToken: encryptSecret("sbx_meta_ads_token"),
      isSandbox: true
    }
  });

  await prisma.advertisingAccount.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      brandId: brand.id,
      provider: "GOOGLE_ADS",
      externalAccountId: "sbx_gads_zuri_01",
      accountName: "Zuri Google & YouTube Ads [Sandbox]",
      currency: "USD",
      timezone: "Africa/Lagos",
      encryptedAccessToken: encryptSecret("sbx_google_ads_token"),
      isSandbox: true
    }
  });

  // Render a crisp sample product advertisement PNG via Sharp
  const sampleBannerSvg = Buffer.from(
    `<svg width="1080" height="1080" xmlns="http://www.w3.org/2000/svg">
      <rect width="1080" height="1080" fill="#0B0F17"/>
      <rect x="64" y="64" width="952" height="952" rx="32" fill="#111827" stroke="#10B981" stroke-opacity="0.4" stroke-width="3"/>
      <text x="120" y="160" fill="#10B981" font-family="sans-serif" font-size="26" font-weight="700" letter-spacing="3">ZURI BOTANICAL SKINCARE</text>
      <text x="120" y="420" fill="#F8FAFC" font-family="sans-serif" font-size="68" font-weight="800">Daily Hydration</text>
      <text x="120" y="505" fill="#F8FAFC" font-family="sans-serif" font-size="68" font-weight="800">Botanical Serum</text>
      <text x="120" y="600" fill="#94A3B8" font-family="sans-serif" font-size="32">Lightweight plant-based moisture for humid days.</text>
      <rect x="120" y="760" width="320" height="84" rx="18" fill="#10B981"/>
      <text x="172" y="814" fill="#042F2E" font-family="sans-serif" font-size="32" font-weight="800">Shop Collection</text>
    </svg>`
  );
  const pngBuffer = await sharp(sampleBannerSvg).png().toBuffer();

  const mediaAsset = await ingestUploadedMedia({
    organizationId: org.id,
    uploadedById: adminUser.id,
    workspaceId: workspace.id,
    clientId: client.id,
    brandId: brand.id,
    originalFileName: "zuri-botanical-serum-square.png",
    buffer: pngBuffer
  });

  // Create sample published post + scheduled post + pending approval post
  const postHash = computeContentHash({
    title: "Zuri Botanical Serum Launch",
    caption:
      "Meet Zuri Botanical Serum — lightweight plant-based daily hydration.",
    mediaAssetIds: [mediaAsset.id]
  });

  const publishedPost = await prisma.contentPost.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      brandId: brand.id,
      createdById: adminUser.id,
      title: "Zuri Botanical Serum Launch",
      sourceType: "UPLOADED_EXISTING",
      status: "PUBLISHED",
      originalCaption:
        "Meet Zuri Botanical Serum — lightweight plant-based daily hydration.",
      caption:
        "Meet Zuri Botanical Serum — lightweight plant-based daily hydration.",
      headline: "Daily Hydration Botanical Serum",
      cta: "Shop Now",
      hashtags: ["ZuriSkincare", "BotanicalHydration"],
      mediaAssetIds: [mediaAsset.id],
      contentHash: postHash,
      approvedContentHash: postHash,
      publishedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    }
  });

  const pendingPost = await prisma.contentPost.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      brandId: brand.id,
      createdById: editorUser.id,
      title: "Weekend Cleanser Routine Spotlight",
      sourceType: "AI_GENERATED",
      status: "PENDING_APPROVAL",
      originalCaption:
        "Refresh your evening skincare ritual with Zuri gentle botanical cleanser.",
      caption:
        "Refresh your evening skincare ritual with Zuri gentle botanical cleanser.",
      headline: "Gentle Evening Botanical Cleanser",
      cta: "Explore Routine",
      hashtags: ["ZuriSkincare", "EveningRoutine"],
      mediaAssetIds: [mediaAsset.id],
      contentHash: computeContentHash({ title: "pending-demo" }),
      aiUsed: true
    }
  });

  await prisma.approvalRequest.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      targetType: "CONTENT_POST",
      contentPostId: pendingPost.id,
      requestedById: editorUser.id,
      assignedApproverId: adminUser.id,
      status: "PENDING",
      contentHash: pendingPost.contentHash,
      snapshotJson: {
        title: pendingPost.title,
        caption: pendingPost.caption
      },
      notes: "Ready for brand review before scheduling across Instagram & LinkedIn."
    }
  });

  const campHash = computeContentHash({ name: "Q4 Hydration Collection" });
  const campaign = await prisma.campaign.create({
    data: {
      organizationId: org.id,
      workspaceId: workspace.id,
      clientId: client.id,
      brandId: brand.id,
      createdById: adminUser.id,
      name: "Q4 Botanical Serum Conversion Campaign",
      objective: "CONVERSIONS",
      status: "PUBLISHED",
      currency: "USD",
      biddingStrategy: "LOWEST_COST",
      contentHash: campHash,
      approvedContentHash: campHash,
      finalConfirmedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
      finalConfirmedById: adminUser.id,
      finalConfirmationHash: campHash
    }
  });

  await prisma.campaignBudget.create({
    data: {
      organizationId: org.id,
      campaignId: campaign.id,
      budgetType: "DAILY",
      amount: 120,
      spentAmount: 485.5,
      currency: "USD"
    }
  });

  await prisma.campaignPlatform.create({
    data: {
      organizationId: org.id,
      campaignId: campaign.id,
      advertisingAccountId: metaAdsAcct.id,
      provider: "META_ADS",
      status: "ACTIVE",
      placements: ["INSTAGRAM_FEED", "INSTAGRAM_REELS", "FACEBOOK_FEED"],
      publishedAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
    }
  });

  // Seed 7 days of historical Organic & Paid metrics + Verified Attribution events
  for (let d = 6; d >= 0; d--) {
    const dayDate = new Date(Date.now() - d * 24 * 60 * 60 * 1000);
    await prisma.performanceMetric.create({
      data: {
        organizationId: org.id,
        clientId: client.id,
        channelType: "ORGANIC",
        sourceTruth: "PLATFORM_REPORTED",
        provider: d % 2 === 0 ? "INSTAGRAM" : "LINKEDIN",
        metricDate: dayDate,
        contentPostId: publishedPost.id,
        impressions: 1850 + (6 - d) * 240,
        reach: 1420 + (6 - d) * 190,
        engagements: 145 + (6 - d) * 22,
        likes: 110 + (6 - d) * 16,
        comments: 18 + (6 - d) * 3,
        shares: 17 + (6 - d) * 3,
        videoViews: 620 + (6 - d) * 90
      }
    });

    const dailySpend = 64 + (6 - d) * 5.5;
    const dailyImpr = 4800 + (6 - d) * 410;
    const dailyClicks = 112 + (6 - d) * 14;
    const dailyConv = 6 + (d % 3);
    const dailyRev = dailyConv * 38;

    await prisma.performanceMetric.create({
      data: {
        organizationId: org.id,
        clientId: client.id,
        channelType: "PAID",
        sourceTruth: "PLATFORM_REPORTED",
        provider: "META_ADS",
        metricDate: dayDate,
        campaignId: campaign.id,
        impressions: dailyImpr,
        reach: Math.round(dailyImpr * 0.72),
        clicks: dailyClicks,
        spend: dailySpend,
        conversions: dailyConv,
        purchases: dailyConv,
        revenue: dailyRev,
        ctr: Number(((dailyClicks / dailyImpr) * 100).toFixed(2)),
        cpc: Number((dailySpend / dailyClicks).toFixed(2)),
        roas: Number((dailyRev / dailySpend).toFixed(2)),
        frequency: 1.38
      }
    });
  }

  await prisma.attributionEvent.createMany({
    data: [
      {
        organizationId: org.id,
        campaignId: campaign.id,
        eventName: "PURCHASE",
        eventId: "evt_verified_zuri_001",
        sourcePlatform: "META_ADS",
        utmSource: "instagram",
        utmMedium: "paid_social",
        value: 114,
        currency: "USD",
        verified: true
      },
      {
        organizationId: org.id,
        campaignId: campaign.id,
        eventName: "PURCHASE",
        eventId: "evt_verified_zuri_002",
        sourcePlatform: "META_ADS",
        utmSource: "facebook",
        utmMedium: "paid_social",
        value: 152,
        currency: "USD",
        verified: true
      }
    ]
  });

  await prisma.notification.create({
    data: {
      organizationId: org.id,
      userId: adminUser.id,
      type: "APPROVAL_REQUIRED",
      channel: "IN_APP",
      title: "1 post awaiting your approval",
      message:
        '"Weekend Cleanser Routine Spotlight" was submitted by Tunde Balogun.',
      actionUrl: "/dashboard/approvals"
    }
  });

  console.log(
    `[AdPilot Seed] Seeded demo workspace "${org.name}" (admin@adpilot.io / AdPilotAdmin2026!) with ${createdSocialAccounts.length} sandbox social accounts.`
  );
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[AdPilot Seed] Error:", err);
      process.exit(1);
    });
}
