import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: { generationJob: { findFirst: vi.fn() } },
  resolveAuthorizedOrgRequest: vi.fn()
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/auth/request-org", () => ({
  resolveAuthorizedOrgRequest: mocks.resolveAuthorizedOrgRequest
}));

import { GET } from "@/app/api/ai/generate/[jobId]/route";

const request = () => new Request("https://adpilot.test/api/ai/generate/job-1");
const context = { params: Promise.resolve({ jobId: "job-1" }) };

async function responseBody(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("tenant-isolated generation job status", () => {
  it("scopes status lookup to the authorized organization and omits job input", async () => {
    mocks.resolveAuthorizedOrgRequest.mockResolvedValue({
      organizationId: "org-a"
    });
    mocks.prisma.generationJob.findFirst.mockResolvedValue({
      id: "job-1",
      operation: "AD_CREATION",
      status: "SUCCEEDED",
      progress: 100,
      resultPayload: { generationId: "generation-1" },
      errorCode: null,
      errorReferenceId: null,
      errorMessage: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      startedAt: new Date("2026-01-01T00:01:00.000Z"),
      completedAt: new Date("2026-01-01T00:02:00.000Z")
    });

    const response = await GET(request(), context);
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(mocks.prisma.generationJob.findFirst).toHaveBeenCalledWith({
      where: { id: "job-1", organizationId: "org-a" },
      select: expect.objectContaining({
        resultPayload: true,
        errorReferenceId: true
      })
    });
    expect(body).toMatchObject({
      jobId: "job-1",
      status: "SUCCEEDED",
      result: { generationId: "generation-1" },
      error: null
    });
    expect(body).not.toHaveProperty("inputPayload");
  });

  it("returns the same not-found response for an absent or foreign-tenant job", async () => {
    mocks.resolveAuthorizedOrgRequest.mockResolvedValue({
      organizationId: "org-a"
    });
    mocks.prisma.generationJob.findFirst.mockResolvedValue(null);

    const response = await GET(request(), context);
    const body = (await responseBody(response)) as {
      error: { code: string; message: string };
    };

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("RESOURCE_NOT_FOUND");
    expect(body.error.message).toBe("The generation job could not be found.");
    expect(mocks.prisma.generationJob.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "job-1", organizationId: "org-a" }
      })
    );
  });

  it("returns only stable, safe failure details and the job reference ID", async () => {
    mocks.resolveAuthorizedOrgRequest.mockResolvedValue({
      organizationId: "org-a"
    });
    mocks.prisma.generationJob.findFirst.mockResolvedValue({
      id: "job-1",
      operation: "AD_CREATION",
      status: "FAILED",
      progress: 5,
      resultPayload: null,
      errorCode: "AI_GENERATION_FAILED",
      errorReferenceId: "reference-1",
      errorMessage: "Safe generation failure.",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      startedAt: new Date("2026-01-01T00:01:00.000Z"),
      completedAt: new Date("2026-01-01T00:02:00.000Z")
    });

    const response = await GET(request(), context);
    const body = await responseBody(response);

    expect(body).toMatchObject({
      status: "FAILED",
      error: {
        code: "AI_GENERATION_FAILED",
        message: "Safe generation failure.",
        referenceId: "reference-1",
        statusCode: 502
      }
    });
    expect(JSON.stringify(body)).not.toContain("stack");
  });
});
