import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    aIProvider: { count: vi.fn(), create: vi.fn() },
    aIModel: { create: vi.fn(), findMany: vi.fn() }
  }
}));

vi.mock("@/server/db/client", () => ({ prisma: mocks.prisma }));

import {
  ensureDefaultAiRegistry,
  resolveConfiguredAiCandidates
} from "@/server/services/ai";

const envKeys = [
  "AGNES_AI_API_KEY",
  "AGNES_AI_API_URL",
  "OPENAI_API_KEY",
  "HUGGINGFACE_API_KEY"
];
const originalEnv = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of envKeys) {
    if (!originalEnv.has(key)) originalEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  vi.clearAllMocks();
});

afterEach(() => {
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnv.clear();
});

describe("AI provider configuration safeguards", () => {
  it("seeds no enabled remote provider or guessed AGNES host without explicit configuration", async () => {
    mocks.prisma.aIProvider.count.mockResolvedValue(0);
    mocks.prisma.aIProvider.create
      .mockResolvedValueOnce({ id: "agnes" })
      .mockResolvedValueOnce({ id: "openai" })
      .mockResolvedValueOnce({ id: "hf" });
    mocks.prisma.aIModel.create.mockResolvedValue({ id: "model" });

    await ensureDefaultAiRegistry();

    const seededProviders = mocks.prisma.aIProvider.create.mock.calls.map(
      ([arg]) => arg.data as Record<string, unknown>
    );
    expect(seededProviders[0]).toMatchObject({
      baseUrl: "https://unconfigured.provider.invalid/v1",
      isEnabled: false,
      isPrimary: false,
      encryptedApiKey: null,
      healthStatus: "UNCONFIGURED"
    });
    expect(seededProviders.slice(1).every((provider) => !provider.isEnabled)).toBe(
      true
    );
    expect(seededProviders.some((provider) => provider.healthStatus === "HEALTHY")).toBe(
      false
    );
  });

  it("keeps newly configured providers unverified until an explicit endpoint test", async () => {
    process.env.AGNES_AI_API_KEY = "test-key";
    process.env.AGNES_AI_API_URL = "https://gateway.example.test/v1";
    mocks.prisma.aIProvider.count.mockResolvedValue(0);
    mocks.prisma.aIProvider.create
      .mockResolvedValueOnce({ id: "agnes" })
      .mockResolvedValueOnce({ id: "openai" })
      .mockResolvedValueOnce({ id: "hf" });
    mocks.prisma.aIModel.create.mockResolvedValue({ id: "model" });

    await ensureDefaultAiRegistry();

    expect(mocks.prisma.aIProvider.create.mock.calls[0]?.[0].data).toMatchObject({
      baseUrl: "https://gateway.example.test/v1",
      isEnabled: true,
      isPrimary: true,
      healthStatus: "UNVERIFIED"
    });
    expect(mocks.prisma.aIModel.create.mock.calls[0]?.[0].data).toMatchObject({
      isEnabled: true,
      isDefault: true
    });
  });

  it("does not treat an environment override as replacing a legacy persisted provider URL", async () => {
    process.env.AGNES_AI_API_URL = "https://gateway.example.test/v1";
    mocks.prisma.aIProvider.count.mockResolvedValue(1);
    mocks.prisma.aIModel.findMany.mockResolvedValue([
      {
        id: "legacy-model",
        provider: {
          id: "legacy-provider",
          providerType: "AGNES",
          baseUrl: "https://API.AGNES-AI.COM/v1/",
          encryptedApiKey: "encrypted"
        }
      }
    ]);

    const candidates = await resolveConfiguredAiCandidates("copywriting");

    expect(candidates).toEqual([]);
    expect(mocks.prisma.aIModel.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          provider: {
            isEnabled: true,
            healthStatus: "HEALTHY",
            lastTestedAt: { not: null }
          }
        })
      })
    );
  });

  it("allows an explicitly updated endpoint only after the provider is tested healthy", async () => {
    process.env.AGNES_AI_API_URL = "https://gateway.example.test/v1";
    mocks.prisma.aIProvider.count.mockResolvedValue(1);
    const model = {
      id: "configured-model",
      provider: {
        id: "configured-provider",
        providerType: "AGNES",
        baseUrl: "https://gateway.example.test/v1",
        encryptedApiKey: "encrypted"
      }
    };
    mocks.prisma.aIModel.findMany.mockResolvedValue([model]);

    const candidates = await resolveConfiguredAiCandidates("copywriting");

    expect(candidates).toEqual([model]);
  });

  it("does not seed the legacy provider host even if explicitly configured in the old environment variable", async () => {
    process.env.AGNES_AI_API_KEY = "test-key";
    process.env.AGNES_AI_API_URL = "https://api.agnes-ai.com/v1";
    mocks.prisma.aIProvider.count.mockResolvedValue(0);
    mocks.prisma.aIProvider.create
      .mockResolvedValueOnce({ id: "agnes" })
      .mockResolvedValueOnce({ id: "openai" })
      .mockResolvedValueOnce({ id: "hf" });
    mocks.prisma.aIModel.create.mockResolvedValue({ id: "model" });

    await ensureDefaultAiRegistry();

    expect(mocks.prisma.aIProvider.create.mock.calls[0]?.[0].data).toMatchObject({
      baseUrl: "https://unconfigured.provider.invalid/v1",
      encryptedApiKey: null,
      isEnabled: false,
      isPrimary: false,
      healthStatus: "UNCONFIGURED"
    });
  });
});
