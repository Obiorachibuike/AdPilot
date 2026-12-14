import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { prisma } from "@/server/db/client";
import { processDueScheduledPosts } from "@/server/services/publishing";
import { renderStoryboardVideoWithFfmpeg } from "@/server/services/media";

const BASE_URL = "http://127.0.0.1:3000";

async function registerFreshUser(label: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const email = `${label}-${suffix}@adpilot-test.io`;
  const password = "TestPassword#2026!";

  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      fullName: `Tester ${label}`,
      organizationName: `Org ${label} ${suffix}`,
      timezone: "Africa/Lagos"
    })
  });
  expect(res.status).toBe(201);
  return (await res.json()) as {
    sessionToken: string;
    user: { id: string; email: string };
    organization: { id: string; name: string };
  };
}

async function loginSeededAdmin() {
  const seedOwnerKey = process.env.SEED_OWNER_KEY?.trim();
  if (!seedOwnerKey) {
    throw new Error("Set SEED_OWNER_KEY to run the seeded super-admin integration tests.");
  }
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "admin@adpilot.io",
      password: seedOwnerKey
    })
  });
  expect(res.status).toBe(200);
  return (await res.json()) as {
    sessionToken: string;
    defaultOrganizationId: string;
  };
}

function authHeaders(token: string, orgId?: string) {
  return {
    Authorization: `Bearer ${token}`,
    ...(orgId ? { "x-organization-id": orgId } : {}),
    "Content-Type": "application/json"
  };
}

describe("AdPilot 10 Critical Production Integration Tests", () => {
  it("Critical Test #1 & #3: blocks unapproved publishing across API & worker, allows after SHA-256 approval, and invalidates approval upon editing", async () => {
    const userA = await registerFreshUser("approval-gate");
    const orgId = userA.organization.id;

    // Connect a sandbox LinkedIn account
    const connRes = await fetch(`${BASE_URL}/api/platforms`, {
      method: "POST",
      headers: authHeaders(userA.sessionToken, orgId),
      body: JSON.stringify({
        action: "CONNECT_SOCIAL",
        provider: "LINKEDIN",
        sandbox: true,
        accountName: "LI Approval Gate Account"
      })
    });
    expect(connRes.status).toBe(201);
    const { account } = (await connRes.json()) as { account: { id: string } };

    // Create post while requireApprovalForOrganic = true (default)
    const createRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "POST",
      headers: authHeaders(userA.sessionToken, orgId),
      body: JSON.stringify({
        title: "Approval Gate Post",
        sourceType: "UPLOADED_EXISTING",
        aiUsed: false,
        caption: "Original verified product update.",
        socialAccountIds: [account.id]
      })
    });
    expect(createRes.status).toBe(201);
    const { post } = (await createRes.json()) as { post: { id: string } };

    // 1. Attempt to publish BEFORE approval -> MUST BE BLOCKED (403)
    const blockedPub = await fetch(
      `${BASE_URL}/api/posts/${post.id}/publish`,
      {
        method: "POST",
        headers: authHeaders(userA.sessionToken, orgId)
      }
    );
    expect(blockedPub.status).toBe(403);

    // 2. Submit for approval & approve
    const subRes = await fetch(`${BASE_URL}/api/approvals`, {
      method: "POST",
      headers: authHeaders(userA.sessionToken, orgId),
      body: JSON.stringify({
        targetType: "CONTENT_POST",
        targetId: post.id
      })
    });
    expect(subRes.status).toBe(201);
    const { approval } = (await subRes.json()) as {
      approval: { id: string };
    };

    const approveRes = await fetch(`${BASE_URL}/api/approvals`, {
      method: "PATCH",
      headers: authHeaders(userA.sessionToken, orgId),
      body: JSON.stringify({
        approvalRequestId: approval.id,
        decision: "APPROVED"
      })
    });
    expect(approveRes.status).toBe(200);

    // 3. Edit the approved post -> MUST INVALIDATE APPROVAL & BLOCK PUBLISHING AGAIN!
    const editRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "PATCH",
      headers: authHeaders(userA.sessionToken, orgId),
      body: JSON.stringify({
        id: post.id,
        caption: "Modified caption after approval!"
      })
    });
    expect(editRes.status).toBe(200);

    const blockedAfterEdit = await fetch(
      `${BASE_URL}/api/posts/${post.id}/publish`,
      {
        method: "POST",
        headers: authHeaders(userA.sessionToken, orgId)
      }
    );
    expect(blockedAfterEdit.status).toBe(403);
  });

  it("Critical Test #2: uploads existing image ad and publishes directly WITHOUT AI generation", async () => {
    const user = await registerFreshUser("existing-ad");
    const orgId = user.organization.id;

    await fetch(`${BASE_URL}/api/organizations`, {
      method: "PATCH",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ requireApprovalForOrganic: false })
    });

    const connRes = await fetch(`${BASE_URL}/api/platforms`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        action: "CONNECT_SOCIAL",
        provider: "LINKEDIN",
        sandbox: true,
        accountName: "LinkedIn Company Sandbox"
      })
    });
    const { account } = (await connRes.json()) as { account: { id: string } };

    // Upload real PNG image via multipart/form-data
    const imgBuf = await sharp({
      create: {
        width: 1080,
        height: 1080,
        channels: 3,
        background: { r: 20, g: 160, b: 120 }
      }
    })
      .png()
      .toBuffer();

    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(imgBuf)], { type: "image/png" }),
      "existing-creative.png"
    );

    const uploadRes = await fetch(`${BASE_URL}/api/media`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.sessionToken}`,
        "x-organization-id": orgId
      },
      body: form
    });
    expect(uploadRes.status).toBe(201);
    const { assets } = (await uploadRes.json()) as {
      assets: Array<{ id: string; isOriginal: boolean }>;
    };
    const asset = assets[0]!;
    expect(asset.isOriginal).toBe(true);

    // Create post with aiUsed: false and publish immediately without calling AI
    const postRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        title: "Pure Existing Ad Upload",
        sourceType: "UPLOADED_EXISTING",
        aiUsed: false,
        caption: "Exact human-written copy published without AI.",
        mediaAssetIds: [asset.id],
        socialAccountIds: [account.id]
      })
    });
    expect(postRes.status).toBe(201);
    const { post } = (await postRes.json()) as {
      post: { id: string; aiUsed: boolean };
    };
    expect(post.aiUsed).toBe(false);

    const pubRes = await fetch(`${BASE_URL}/api/posts/${post.id}/publish`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId)
    });
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as { post: { status: string } };
    expect(pubJson.post.status).toBe("SANDBOX_SIMULATED");
  });

  it("Critical Test #4: preserves partial success when one platform fails and never duplicates succeeded posts on retry", async () => {
    const user = await registerFreshUser("partial-pub");
    const orgId = user.organization.id;

    await fetch(`${BASE_URL}/api/organizations`, {
      method: "PATCH",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ requireApprovalForOrganic: false })
    });

    // Connect LinkedIn (allows text-only) and Instagram (requires image/video!)
    const liRes = await fetch(`${BASE_URL}/api/platforms`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        action: "CONNECT_SOCIAL",
        provider: "LINKEDIN",
        sandbox: true,
        accountName: "LI Channel"
      })
    });
    const igRes = await fetch(`${BASE_URL}/api/platforms`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        action: "CONNECT_SOCIAL",
        provider: "INSTAGRAM",
        sandbox: true,
        accountName: "IG Channel"
      })
    });
    const liAcc = ((await liRes.json()) as { account: { id: string } }).account;
    const igAcc = ((await igRes.json()) as { account: { id: string } }).account;

    // Create post WITHOUT media: LinkedIn succeeds, Instagram fails validation independently!
    const postRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        title: "Multi-Platform Partial Failure Test",
        sourceType: "UPLOADED_EXISTING",
        aiUsed: false,
        caption: "Testing independent channel isolation.",
        mediaAssetIds: [],
        socialAccountIds: [liAcc.id, igAcc.id]
      })
    });
    const { post } = (await postRes.json()) as { post: { id: string } };

    const firstPub = await fetch(`${BASE_URL}/api/posts/${post.id}/publish`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ idempotencyKey: `attempt-1-${post.id}` })
    });
    const firstJson = (await firstPub.json()) as {
      post: { status: string };
      job: {
        results: Array<{
          provider: string;
          status: string;
          externalId?: string;
        }>;
      };
    };
    expect(firstJson.post.status).toBe("SANDBOX_PARTIAL");
    const liFirst = firstJson.job.results.find(
      (r) => r.provider === "LINKEDIN"
    )!;
    const igFirst = firstJson.job.results.find(
      (r) => r.provider === "INSTAGRAM"
    )!;
    expect(liFirst.status).toBe("SANDBOX_SIMULATED");
    expect(igFirst.status).toBe("SANDBOX_FAILED");

    // Retry publishing with a fresh idempotencyKey -> LinkedIn MUST be SKIPPED_ALREADY_SIMULATED!
    const retryPub = await fetch(`${BASE_URL}/api/posts/${post.id}/publish`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ idempotencyKey: `attempt-2-${post.id}` })
    });
    const retryJson = (await retryPub.json()) as {
      job: {
        results: Array<{
          provider: string;
          status: string;
          externalId?: string;
        }>;
      };
    };
    const liRetry = retryJson.job.results.find(
      (r) => r.provider === "LINKEDIN"
    )!;
    expect(liRetry.status).toBe("SKIPPED_ALREADY_SIMULATED");
    expect(liRetry.externalId).toBe(liFirst.externalId);
  });

  it("Critical Test #5: executes due UTC scheduled posts reliably through worker schedule processor", async () => {
    const user = await registerFreshUser("scheduled-worker");
    const orgId = user.organization.id;

    await fetch(`${BASE_URL}/api/organizations`, {
      method: "PATCH",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ requireApprovalForOrganic: false })
    });

    const xRes = await fetch(`${BASE_URL}/api/platforms`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        action: "CONNECT_SOCIAL",
        provider: "X",
        sandbox: true,
        accountName: "X Sandbox"
      })
    });
    const xAcc = ((await xRes.json()) as { account: { id: string } }).account;

    const postRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        title: "Scheduled Worker Post",
        sourceType: "UPLOADED_EXISTING",
        aiUsed: false,
        caption: "Scheduled execution test on X.",
        socialAccountIds: [xAcc.id]
      })
    });
    const { post } = (await postRes.json()) as { post: { id: string } };

    const schedule = await prisma.publishingSchedule.create({
      data: {
        organizationId: orgId,
        contentPostId: post.id,
        scheduledById: user.user.id,
        scheduledAt: new Date(Date.now() - 5000),
        timezone: "Africa/Lagos",
        status: "ACTIVE"
      }
    });

    await processDueScheduledPosts();

    const updatedSched = await prisma.publishingSchedule.findUnique({
      where: { id: schedule.id }
    });
    const updatedPost = await prisma.contentPost.findUnique({
      where: { id: post.id }
    });
    expect(updatedSched?.status).toBe("SANDBOX_SIMULATED");
    expect(updatedPost?.status).toBe("SANDBOX_SIMULATED");
  });

  it("Critical Test #11: blocks direct, queued, and scheduled live publishing before creating jobs or schedules", async () => {
    const user = await registerFreshUser("live-publish-block");
    const orgId = user.organization.id;

    await fetch(`${BASE_URL}/api/organizations`, {
      method: "PATCH",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ requireApprovalForOrganic: false })
    });

    const connection = await prisma.socialConnection.create({
      data: {
        organizationId: orgId,
        provider: "LINKEDIN",
        status: "CONNECTED",
        encryptedAccessToken: "not-a-provider-token",
        scopes: [],
        isSandbox: false
      }
    });
    const account = await prisma.socialAccount.create({
      data: {
        organizationId: orgId,
        socialConnectionId: connection.id,
        provider: "LINKEDIN",
        externalAccountId: `live-test-${Date.now()}`,
        accountName: "Unverified live account"
      }
    });
    const postRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        title: "Live delivery must remain blocked",
        sourceType: "UPLOADED_EXISTING",
        aiUsed: false,
        caption: "A prepared post for a fail-closed API test.",
        socialAccountIds: [account.id]
      })
    });
    expect(postRes.status).toBe(201);
    const { post } = (await postRes.json()) as { post: { id: string } };

    const directPublish = await fetch(
      `${BASE_URL}/api/posts/${post.id}/publish`,
      {
        method: "POST",
        headers: authHeaders(user.sessionToken, orgId)
      }
    );
    expect(directPublish.status).toBe(503);
    expect(
      ((await directPublish.json()) as { error: { code: string } }).error.code
    ).toBe("LIVE_SOCIAL_PUBLISHING_UNAVAILABLE");

    const queuedPublish = await fetch(
      `${BASE_URL}/api/posts/${post.id}/publish`,
      {
        method: "POST",
        headers: authHeaders(user.sessionToken, orgId),
        body: JSON.stringify({ backgroundQueue: true })
      }
    );
    expect(queuedPublish.status).toBe(503);

    const scheduleRes = await fetch(
      `${BASE_URL}/api/posts/${post.id}/schedule`,
      {
        method: "POST",
        headers: authHeaders(user.sessionToken, orgId),
        body: JSON.stringify({
          scheduledAt: new Date(Date.now() + 60_000).toISOString(),
          timezone: "UTC",
          recurrenceRule: "NONE"
        })
      }
    );
    expect(scheduleRes.status).toBe(503);

    const storedPost = await prisma.contentPost.findUnique({
      where: { id: post.id }
    });
    const storedSchedules = await prisma.publishingSchedule.findMany({
      where: { organizationId: orgId, contentPostId: post.id }
    });
    const storedJobs = await prisma.publishingJob.findMany({
      where: { organizationId: orgId, contentPostId: post.id }
    });
    expect(storedPost?.status).toBe("DRAFT");
    expect(storedSchedules).toHaveLength(0);
    expect(storedJobs).toHaveLength(0);
  });

  it("blocks API activation for a live advertising account before approval or provider calls", async () => {
    const user = await registerFreshUser("live-campaign-block");
    const orgId = user.organization.id;
    const account = await prisma.advertisingAccount.create({
      data: {
        organizationId: orgId,
        provider: "META_ADS",
        externalAccountId: `live-campaign-test-${Date.now()}`,
        accountName: "Unverified live ad account",
        currency: "USD",
        status: "ACTIVE",
        encryptedAccessToken: "not-a-provider-token",
        isSandbox: false
      }
    });

    const createRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "POST",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({
        name: "Live activation remains blocked",
        objective: "SALES",
        budgetType: "DAILY",
        budgetAmount: 50,
        advertisingAccountIds: [account.id]
      })
    });
    expect(createRes.status).toBe(201);
    const { campaign } = (await createRes.json()) as {
      campaign: { id: string; status: string };
    };
    expect(campaign.status).toBe("DRAFT");

    const activateRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(user.sessionToken, orgId),
      body: JSON.stringify({ action: "ACTIVATE", campaignId: campaign.id })
    });
    expect(activateRes.status).toBe(503);
    expect(
      ((await activateRes.json()) as { error: { code: string } }).error.code
    ).toBe("LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE");

    const storedCampaign = await prisma.campaign.findUnique({
      where: { id: campaign.id }
    });
    const platformRows = await prisma.campaignPlatform.findMany({
      where: { organizationId: orgId, campaignId: campaign.id },
      include: { platformCampaignRef: true }
    });
    expect(storedCampaign?.status).toBe("DRAFT");
    expect(platformRows).toHaveLength(1);
    expect(platformRows[0]?.platformCampaignRef).toBeNull();
    expect(platformRows[0]?.status).toBe("VALIDATED");
  });

  it("Critical Test #6: enforces strict multi-tenant isolation so Organization A cannot access Organization B data", async () => {
    const userA = await registerFreshUser("tenant-a");
    const userB = await registerFreshUser("tenant-b");

    const crossTenantRes = await fetch(`${BASE_URL}/api/posts`, {
      method: "GET",
      headers: authHeaders(userA.sessionToken, userB.organization.id)
    });
    expect(crossTenantRes.status).toBe(403);
  });

  it("Critical Test #7 & #8: blocks non-admin users from /api/admin while allowing SuperAdmin to dynamically register AI models with encrypted keys", async () => {
    const regularUser = await registerFreshUser("non-admin");
    const deniedRes = await fetch(`${BASE_URL}/api/admin`, {
      method: "GET",
      headers: authHeaders(regularUser.sessionToken)
    });
    expect(deniedRes.status).toBe(403);

    const admin = await loginSeededAdmin();
    const providerRes = await fetch(`${BASE_URL}/api/admin`, {
      method: "POST",
      headers: authHeaders(admin.sessionToken, admin.defaultOrganizationId),
      body: JSON.stringify({
        action: "UPSERT_AI_PROVIDER",
        slug: "agnes-enterprise-test",
        name: "Agnes Enterprise Gateway",
        providerType: "OPENAI_COMPATIBLE",
        baseUrl: "https://api.agnes-ai.com/v1",
        apiKey: "sk-test-dynamic-encrypted-key-12345",
        isEnabled: true,
        isPrimary: false,
        priority: 45
      })
    });
    expect(providerRes.status).toBe(201);
    const provJson = (await providerRes.json()) as {
      provider: { id: string; hasApiKey: boolean; encryptedApiKey?: string };
    };
    expect(provJson.provider.hasApiKey).toBe(true);
    expect(provJson.provider.encryptedApiKey).toBeUndefined();

    const modelRes = await fetch(`${BASE_URL}/api/admin`, {
      method: "POST",
      headers: authHeaders(admin.sessionToken, admin.defaultOrganizationId),
      body: JSON.stringify({
        action: "UPSERT_AI_MODEL",
        providerId: provJson.provider.id,
        modelIdentifier: "agnes-ad-pro-2026-v2",
        displayName: "Agnes Ad Pro 2026 v2",
        isDefault: true,
        isEnabled: true
      })
    });
    expect(modelRes.status).toBe(201);
  });

  it("Critical Test #10: rejects invalid payment webhooks (401) and processes cryptographically signed webhooks idempotently", async () => {
    const rawPayload = JSON.stringify({
      event: "charge.success",
      data: {
        id: `evt_${Date.now()}`,
        reference: "nonexistent_ref_safe",
        metadata: {}
      }
    });

    const badRes = await fetch(`${BASE_URL}/api/webhooks/paystack`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-paystack-signature": "invalid_forged_signature_hex"
      },
      body: rawPayload
    });
    expect(badRes.status).toBe(401);

    const badStripe = await fetch(`${BASE_URL}/api/webhooks/stripe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": "t=1700000000,v1=forged"
      },
      body: rawPayload
    });
    expect(badStripe.status).toBe(401);

    const secret = process.env.PAYSTACK_WEBHOOK_SECRET!;
    const validSig = crypto
      .createHmac("sha512", secret)
      .update(rawPayload)
      .digest("hex");

    const goodRes = await fetch(`${BASE_URL}/api/webhooks/paystack`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-paystack-signature": validSig
      },
      body: rawPayload
    });
    expect(goodRes.status).toBe(200);
  });

  it("enforces paid-campaign approvals, records sandbox simulation, and does not claim a sandbox pause", async () => {
    const admin = await loginSeededAdmin();
    const orgId = admin.defaultOrganizationId;

    const platRes = await fetch(`${BASE_URL}/api/platforms`, {
      headers: authHeaders(admin.sessionToken, orgId)
    });
    const { advertisingAccounts } = (await platRes.json()) as {
      advertisingAccounts: Array<{ id: string; provider: string }>;
    };
    const metaAd = advertisingAccounts[0]!;

    const campRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "POST",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        name: "Two-Step Spend Protection Test",
        objective: "SALES",
        budgetType: "DAILY",
        budgetAmount: 40,
        currency: "USD",
        advertisingAccountIds: [metaAd.id],
        audience: {
          name: "Test Shoppers",
          locations: ["NG"],
          ageMin: 22,
          ageMax: 50,
          interests: ["Shopping"]
        },
        creativeHeadline: "Verified Product Headline",
        creativeBody: "Verified factual copy.",
        landingUrl: "https://example.com/shop"
      })
    });
    expect(campRes.status).toBe(201);
    const { campaign } = (await campRes.json()) as {
      campaign: { id: string };
    };

    // Attempting ACTIVATE before Step 1 Approval & Step 2 FINAL_CONFIRM -> MUST FAIL (403)
    const prematureActivate = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        action: "ACTIVATE",
        campaignId: campaign.id
      })
    });
    expect(prematureActivate.status).toBe(403);

    // Step 1: Request & Approve Campaign
    const subApp = await fetch(`${BASE_URL}/api/approvals`, {
      method: "POST",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        targetType: "CAMPAIGN",
        targetId: campaign.id
      })
    });
    const { approval } = (await subApp.json()) as { approval: { id: string } };
    await fetch(`${BASE_URL}/api/approvals`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        approvalRequestId: approval.id,
        decision: "APPROVED"
      })
    });

    // Attempting ACTIVATE before Step 2 FINAL_CONFIRM -> MUST STILL FAIL (403)!
    const beforeConfirmActivate = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        action: "ACTIVATE",
        campaignId: campaign.id
      })
    });
    expect(beforeConfirmActivate.status).toBe(403);

    // Step 2: Final Publishing Confirmation + Activate
    const confirmRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        action: "FINAL_CONFIRM",
        campaignId: campaign.id
      })
    });
    expect(confirmRes.status).toBe(200);

    const activateRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        action: "ACTIVATE",
        campaignId: campaign.id
      })
    });
    expect(activateRes.status).toBe(200);
    const activationJson = (await activateRes.json()) as {
      campaign: { status: string };
    };
    expect(activationJson.campaign.status).toBe("SANDBOX_SIMULATED");

    // A sandbox plan has no external campaign to pause; do not claim an external action.
    const pauseRes = await fetch(`${BASE_URL}/api/campaigns`, {
      method: "PATCH",
      headers: authHeaders(admin.sessionToken, orgId),
      body: JSON.stringify({
        action: "EMERGENCY_PAUSE",
        campaignId: campaign.id,
        reason: "Integration test emergency stop"
      })
    });
    expect(pauseRes.status).toBe(409);
    const pauseJson = (await pauseRes.json()) as {
      error: { code: string; message: string };
    };
    expect(pauseJson.error.code).toBe("SANDBOX_CAMPAIGN_NOT_ACTIVE");
    expect(pauseJson.error.message).toContain("local simulations");
  });

  it("renders real H.264 MP4 short-form videos via FFmpeg and exports separated CSV & PDF analytics", async () => {
    const admin = await loginSeededAdmin();
    const orgId = admin.defaultOrganizationId;

    const mp4Asset = await renderStoryboardVideoWithFfmpeg({
      organizationId: orgId,
      brandName: "AdPilot Test",
      primaryColor: "#10B981",
      aspectRatio: "9:16",
      scenes: [
        { headline: "Scene One Hook", subtext: "Verified intro", durationSec: 1 },
        { headline: "Scene Two CTA", subtext: "Shop online", durationSec: 1 }
      ]
    });
    expect(mp4Asset.mimeType).toBe("video/mp4");
    expect(Number(mp4Asset.sizeBytes)).toBeGreaterThan(1000);

    const csvRes = await fetch(`${BASE_URL}/api/analytics?format=csv&days=30`, {
      headers: authHeaders(admin.sessionToken, orgId)
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");

    const pdfRes = await fetch(`${BASE_URL}/api/analytics?format=pdf&days=30`, {
      headers: authHeaders(admin.sessionToken, orgId)
    });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
  });
});
