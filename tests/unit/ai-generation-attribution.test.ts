import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    subscription: { findUnique: vi.fn(), updateMany: vi.fn() },
    usageRecord: { findUnique: vi.fn(), create: vi.fn() }
  };
  return {
    tx,
    prisma: {
      $transaction: vi.fn(),
      subscription: { findUnique: vi.fn() },
      usageRecord: { findUnique: vi.fn() },
      aIProvider: { count: vi.fn() },
      aIModel: { findMany: vi.fn() },
      brand: { findFirst: vi.fn() },
      aPIUsageLog: { create: vi.fn() },
      creativeGeneration: { create: vi.fn() }
    },
    requestAiProviderJson: vi.fn(),
    decryptSecret: vi.fn(),
    encryptSecret: vi.fn()
  };
});

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));
vi.mock("@/server/services/ai-provider-gateway", () => ({
  requestAiProviderJson: mocks.requestAiProviderJson
}));
vi.mock("@/server/security/crypto", () => ({
  decryptSecret: mocks.decryptSecret,
  encryptSecret: mocks.encryptSecret
}));
vi.mock("@/server/security/ssrf", () => ({
  safeFetchWebsiteSummary: vi.fn()
}));

import { generateAiAdvertisementPackage } from "@/server/services/ai";

const remoteModel = {
  id: "model-1",
  modelIdentifier: "example-model",
  inputCostPer1k: 0.001,
  outputCostPer1k: 0.002,
  provider: {
    id: "provider-1",
    slug: "custom-provider",
    providerType: "OPENAI_COMPATIBLE",
    baseUrl: "https://gateway.example.test/v1",
    encryptedApiKey: "encrypted-test-key"
  }
};

const validRemotePackage = {
  businessSummary: "Test Brand offers Test Product.",
  variations: [
    {
      headline: "Test Product by Test Brand",
      primaryText:
        "Test Brand presents Test Product with the product details supplied for this request.",
      description: "Test Brand — Test Product",
      cta: "Shop Now",
      hook: "Looking for Test Product?",
      hashtags: ["TestBrand"],
      imageConcept: "A clean product showcase with simple typography."
    }
  ],
  videoScript: {
    hook: "Looking for Test Product?",
    body: "Test Product by Test Brand.",
    callToAction: "Shop Now with Test Brand.",
    estimatedDurationSeconds: 15
  },
  storyboard: [],
  platformPreviews: {}
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.$transaction.mockImplementation(
    async (callback: (transaction: typeof mocks.tx) => Promise<unknown>) =>
      callback(mocks.tx)
  );
  mocks.tx.usageRecord.findUnique.mockResolvedValue(null);
  mocks.tx.subscription.findUnique.mockResolvedValue({
    id: "subscription-1",
    aiCreditsBalance: 25,
    plan: { name: "Starter" }
  });
  mocks.tx.subscription.updateMany.mockResolvedValue({ count: 1 });
  mocks.tx.usageRecord.create.mockResolvedValue({ id: "usage-1" });
  mocks.prisma.aIProvider.count.mockResolvedValue(1);
  mocks.prisma.aIModel.findMany.mockResolvedValue([remoteModel]);
  mocks.prisma.brand.findFirst.mockResolvedValue(null);
  mocks.decryptSecret.mockReturnValue("test-api-key");
  mocks.prisma.aPIUsageLog.create.mockResolvedValue({ id: "api-log-1" });
  mocks.prisma.creativeGeneration.create.mockImplementation(
    async ({ data }) => ({ id: "generation-1", ...data })
  );
  mocks.requestAiProviderJson.mockResolvedValue({
    parsed: { unexpected: "schema-invalid output" },
    promptTokens: 100,
    completionTokens: 50
  });
});

describe("creative-generation provider attribution", () => {
  it("does not attribute a grounded-template fallback to a schema-invalid remote response", async () => {
    const result = await generateAiAdvertisementPackage({
      organizationId: "org-a",
      userId: "user-a",
      productName: "Test Product",
      businessName: "Test Brand",
      productDescription: "A test description grounded in the supplied product facts.",
      variationsCount: 1
    });

    const persisted = mocks.prisma.creativeGeneration.create.mock.calls[0]?.[0]
      .data as Record<string, unknown>;
    expect(result.generationSource).toBe("LOCAL_GROUNDED_TEMPLATE");
    expect(result.providerUsed).toBe("Grounded template");
    expect(result.providerSlug).toBeNull();
    expect(result.modelIdentifier).toBeNull();
    expect(persisted).toMatchObject({
      generationSource: "LOCAL_GROUNDED_TEMPLATE",
      aiProviderId: null,
      aiModelId: null,
      tokensUsed: 150
    });
    expect(Number(persisted.estimatedCost)).toBeGreaterThan(0);
  });

  it("retains provider and model attribution for schema-valid remote output", async () => {
    mocks.requestAiProviderJson.mockResolvedValue({
      parsed: validRemotePackage,
      promptTokens: 100,
      completionTokens: 50
    });

    const result = await generateAiAdvertisementPackage({
      organizationId: "org-a",
      userId: "user-a",
      productName: "Test Product",
      businessName: "Test Brand",
      productDescription: "A test description grounded in the supplied product facts.",
      variationsCount: 1
    });

    const persisted = mocks.prisma.creativeGeneration.create.mock.calls[0]?.[0]
      .data as Record<string, unknown>;
    expect(result.generationSource).toBe("REMOTE_PROVIDER");
    expect(result.providerSlug).toBe("custom-provider");
    expect(result.modelIdentifier).toBe("example-model");
    expect(persisted).toMatchObject({
      generationSource: "REMOTE_PROVIDER",
      aiProviderId: "provider-1",
      aiModelId: "model-1"
    });
  });
});
