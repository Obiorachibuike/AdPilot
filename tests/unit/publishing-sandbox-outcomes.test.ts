import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    $transaction: vi.fn(),
    publishingJob: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    contentPost: { update: vi.fn() },
    contentPostPlatform: { update: vi.fn() },
    platformPostReference: { findUnique: vi.fn(), upsert: vi.fn() },
    publishingResult: { create: vi.fn() },
    mediaAsset: { findMany: vi.fn() }
  },
  approvedPost: null as null | Record<string, unknown>,
  assertContentPostApprovedForPublish: vi.fn(),
  adapter: { publishPost: vi.fn() },
  decryptSecret: vi.fn(),
  createNotification: vi.fn(),
  emitOrganizationEvent: vi.fn(),
  recordAuditLog: vi.fn()
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/services/approvals", () => ({
  assertContentPostApprovedForPublish: mocks.assertContentPostApprovedForPublish,
  buildPostSnapshotPayload: vi.fn(),
  invalidatePostApprovalsOnMaterialEdit: vi.fn()
}));
vi.mock("@/server/providers/social/adapters", () => ({
  getSocialPublishingProvider: () => mocks.adapter
}));
vi.mock("@/server/security/crypto", () => ({
  computeContentHash: vi.fn(),
  decryptSecret: mocks.decryptSecret
}));
vi.mock("@/server/services/notifications", () => ({
  createNotification: mocks.createNotification
}));
vi.mock("@/server/services/events", () => ({
  emitOrganizationEvent: mocks.emitOrganizationEvent
}));
vi.mock("@/server/services/audit", () => ({
  recordAuditLog: mocks.recordAuditLog
}));

import { executeContentPostPublishing } from "@/server/services/publishing";

const post = {
  id: "post-1",
  organizationId: "org-a",
  createdById: "user-a",
  title: "Sandbox test post",
  status: "DRAFT",
  caption: "A caption prepared for an isolated sandbox simulation.",
  headline: "Sandbox headline",
  landingPageUrl: null,
  mediaAssetIds: [],
  platforms: [
    {
      id: "post-platform-1",
      organizationId: "org-a",
      provider: "LINKEDIN",
      socialAccountId: "social-account-1",
      status: "PENDING",
      format: "TEXT_POST",
      adaptedCaption: "A caption prepared for an isolated sandbox simulation.",
      adaptedHeadline: "Sandbox headline",
      adaptedHashtags: [],
      adaptedMediaAssetId: null,
      socialAccount: {
        id: "social-account-1",
        organizationId: "org-a",
        externalAccountId: "sbx_linkedin_account",
        metadata: null,
        socialConnection: {
          organizationId: "org-a",
          status: "CONNECTED",
          isSandbox: true,
          encryptedAccessToken: "encrypted-token"
        }
      }
    }
  ]
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assertContentPostApprovedForPublish.mockResolvedValue({
    post,
    liveHash: "content-hash-1"
  });
  mocks.prisma.publishingJob.findUnique.mockResolvedValue(null);
  mocks.prisma.publishingJob.create.mockResolvedValue({
    id: "publishing-job-1",
    status: "RUNNING"
  });
  mocks.prisma.publishingJob.update.mockImplementation(
    async (args: { data: { status?: string } }) => ({
      id: "publishing-job-1",
      status: args.data.status ?? "RUNNING",
      results: []
    })
  );
  mocks.prisma.contentPost.update.mockImplementation(
    async (args: { data: { status?: string } }) => ({
      ...post,
      status: args.data.status ?? post.status
    })
  );
  mocks.prisma.contentPostPlatform.update.mockResolvedValue({
    id: "post-platform-1"
  });
  mocks.prisma.platformPostReference.findUnique.mockResolvedValue(null);
  mocks.prisma.platformPostReference.upsert.mockResolvedValue({ id: "ref-1" });
  mocks.prisma.publishingResult.create.mockResolvedValue({ id: "result-1" });
  mocks.prisma.$transaction.mockImplementation(async (operations: Promise<unknown>[]) =>
    Promise.all(operations)
  );
  mocks.adapter.publishPost.mockResolvedValue({
    success: true,
    provider: "LINKEDIN",
    externalPostId: "sbx_linkedin_123",
    externalUrl: "https://sandbox.adpilot.local/linkedin/posts/sbx_linkedin_123",
    publishedAt: new Date("2026-01-01T00:00:00.000Z"),
    rawResponse: { mode: "sandbox", provider: "LINKEDIN" }
  });
  mocks.decryptSecret.mockReturnValue("sandbox-token");
  mocks.createNotification.mockResolvedValue(undefined);
});

describe("sandbox publishing outcomes", () => {
  it("records a simulation without marking a post delivered or exposing a fake post URL", async () => {
    const result = await executeContentPostPublishing({
      organizationId: "org-a",
      contentPostId: "post-1",
      actorUserId: "user-a"
    });

    expect(result.post.status).toBe("SANDBOX_SIMULATED");
    expect(result.job.status).toBe("SANDBOX_SIMULATED");
    expect(mocks.prisma.contentPostPlatform.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "post-platform-1" },
        data: expect.objectContaining({
          status: "SANDBOX_SIMULATED",
          publishedAt: null
        })
      })
    );
    const referenceUpsert = mocks.prisma.platformPostReference.upsert.mock
      .calls[0]?.[0] as { create: Record<string, unknown> };
    expect(referenceUpsert.create).toMatchObject({
      externalUrl: null,
      platformStatus: "SANDBOX_SIMULATED",
      publishedAt: null,
      rawMetadata: { mode: "sandbox" }
    });
    expect(mocks.prisma.publishingResult.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SANDBOX_SIMULATED",
          externalUrl: null
        })
      })
    );
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "POST_SANDBOX_SIMULATED",
        message: expect.stringContaining("No content was sent to an external platform")
      })
    );
    expect(mocks.emitOrganizationEvent).toHaveBeenCalledWith(
      "org-a",
      "post.sandbox_simulated",
      expect.objectContaining({ status: "SANDBOX_SIMULATED" })
    );
  });

  it("persists sandbox failure without a publication timestamp, URL, or live event", async () => {
    mocks.adapter.publishPost.mockResolvedValueOnce({
      success: false,
      provider: "LINKEDIN",
      errorCode: "SANDBOX_SIMULATION_FAILED",
      errorMessage: "Configured simulation failure; no external request."
    });

    const result = await executeContentPostPublishing({
      organizationId: "org-a",
      contentPostId: "post-1",
      actorUserId: "user-a",
      idempotencyKey: "sandbox-failure-attempt"
    });

    expect(result.post.status).toBe("SANDBOX_FAILED");
    expect(result.job.status).toBe("SANDBOX_FAILED");
    expect(mocks.prisma.contentPostPlatform.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "post-platform-1" },
        data: expect.objectContaining({ status: "SANDBOX_FAILED" })
      })
    );
    expect(mocks.prisma.platformPostReference.upsert).not.toHaveBeenCalled();
    expect(mocks.prisma.publishingResult.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SANDBOX_FAILED",
          errorCode: "SANDBOX_SIMULATION_FAILED"
        })
      })
    );
    expect(mocks.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "POST_SANDBOX_FAILED",
        message: expect.stringContaining("No content was sent to an external platform")
      })
    );
    expect(mocks.emitOrganizationEvent).toHaveBeenCalledWith(
      "org-a",
      "post.sandbox_failed",
      expect.objectContaining({ status: "SANDBOX_FAILED" })
    );
    expect(mocks.emitOrganizationEvent).not.toHaveBeenCalledWith(
      "org-a",
      "post.published",
      expect.anything()
    );
  });
});
