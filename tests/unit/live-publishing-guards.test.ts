import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    publishingJob: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    publishingSchedule: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      create: vi.fn()
    },
    contentPost: { update: vi.fn() },
    contentPostPlatform: { updateMany: vi.fn() },
    platformPostReference: { findUnique: vi.fn() },
    mediaAsset: { findMany: vi.fn() }
  },
  approvedPost: null as Record<string, unknown> | null,
  assertContentPostApprovedForPublish: vi.fn(),
  adapter: { publishPost: vi.fn() },
  logError: vi.fn(),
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
vi.mock("@/server/services/notifications", () => ({
  createNotification: mocks.createNotification
}));
vi.mock("@/server/services/events", () => ({
  emitOrganizationEvent: mocks.emitOrganizationEvent
}));
vi.mock("@/server/services/audit", () => ({
  recordAuditLog: mocks.recordAuditLog
}));
vi.mock("@/server/errors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/errors")>();
  return {
    ...actual,
    StructuredLogger: { logError: mocks.logError }
  };
});

import {
  assertOrganicPostSandboxPublishingAllowed,
  executeContentPostPublishing,
  processDueScheduledPosts,
  scheduleOrganicContentPost
} from "@/server/services/publishing";

function makePost(isSandbox: boolean) {
  return {
    id: "post-live-1",
    organizationId: "org-a",
    createdById: "user-a",
    title: "Live destination test",
    caption: "A prepared caption.",
    headline: null,
    landingPageUrl: null,
    mediaAssetIds: [],
    platforms: [
      {
        id: "post-platform-live-1",
        organizationId: "org-a",
        socialAccountId: "social-account-live-1",
        provider: "LINKEDIN",
        status: "PENDING",
        adaptedCaption: "A prepared caption.",
        adaptedHeadline: null,
        adaptedHashtags: [],
        adaptedMediaAssetId: null,
        format: "TEXT_POST",
        socialAccount: {
          id: "social-account-live-1",
          organizationId: "org-a",
          externalAccountId: "account-1",
          metadata: null,
          socialConnection: {
            id: "connection-1",
            organizationId: "org-a",
            status: "CONNECTED",
            isSandbox,
            encryptedAccessToken: "encrypted-token"
          }
        }
      }
    ]
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.approvedPost = makePost(false);
  mocks.assertContentPostApprovedForPublish.mockImplementation(async () => ({
    post: mocks.approvedPost,
    liveHash: "approved-hash"
  }));
  mocks.prisma.publishingSchedule.findMany.mockResolvedValue([
    {
      id: "schedule-live-1",
      organizationId: "org-a",
      contentPostId: "post-live-1",
      scheduledById: "user-a",
      scheduledAt: new Date("2026-01-01T00:00:00.000Z"),
      timezone: "UTC",
      recurrenceRule: null,
      status: "ACTIVE"
    }
  ]);
  mocks.prisma.publishingSchedule.updateMany.mockResolvedValue({ count: 1 });
  mocks.prisma.publishingSchedule.update.mockResolvedValue({
    id: "schedule-live-1",
    status: "FAILED"
  });
});

describe("fail-closed live social publishing guards", () => {
  it("rejects live destinations before creating a publishing job or calling an adapter", async () => {
    await expect(
      executeContentPostPublishing({
        organizationId: "org-a",
        contentPostId: "post-live-1",
        actorUserId: "user-a"
      })
    ).rejects.toMatchObject({
      code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE",
      statusCode: 503
    });

    expect(mocks.prisma.publishingJob.create).not.toHaveBeenCalled();
    expect(mocks.prisma.contentPost.update).not.toHaveBeenCalled();
    expect(mocks.adapter.publishPost).not.toHaveBeenCalled();
  });

  it("rejects schedules before writing schedule rows for live destinations", async () => {
    await expect(
      scheduleOrganicContentPost({
        organizationId: "org-a",
        contentPostId: "post-live-1",
        scheduledById: "user-a",
        scheduledAtIso: "2026-12-20T12:00:00.000Z"
      })
    ).rejects.toMatchObject({ code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE" });

    expect(mocks.prisma.publishingSchedule.create).not.toHaveBeenCalled();
    expect(mocks.prisma.contentPost.update).not.toHaveBeenCalled();
  });

  it("blocks legacy live schedules in the due worker and stores a reference without adapter calls", async () => {
    const result = await processDueScheduledPosts(
      new Date("2026-12-20T13:00:00.000Z")
    );

    expect(result).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    expect(mocks.prisma.publishingSchedule.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "schedule-live-1" },
        data: expect.objectContaining({
          status: "FAILED",
          lastErrorCode: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE",
          errorReferenceId: expect.any(String)
        })
      })
    );
    expect(mocks.logError).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE",
        operation: "scheduled-publishing.process",
        referenceId: expect.any(String)
      })
    );
    expect(mocks.adapter.publishPost).not.toHaveBeenCalled();
  });

  it("allows only a connected sandbox destination when sandbox simulation is enabled", async () => {
    mocks.approvedPost = makePost(true);
    const result = await assertOrganicPostSandboxPublishingAllowed({
      organizationId: "org-a",
      contentPostId: "post-live-1"
    });

    expect(result.post.platforms[0]?.socialAccount.socialConnection.isSandbox).toBe(
      true
    );
  });
});
