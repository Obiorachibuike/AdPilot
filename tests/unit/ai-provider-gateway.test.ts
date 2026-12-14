import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const validateSafeExternalUrl = vi.fn(async (rawUrl: string) => {
    const url = new URL(rawUrl);
    if (["127.0.0.1", "localhost", "169.254.169.254"].includes(url.hostname)) {
      throw Object.assign(new Error("Private endpoint blocked"), {
        code: "SSRF_BLOCKED_PRIVATE_IP"
      });
    }
    return url;
  });
  const readResponseTextLimited = vi.fn(
    async (response: Response) => response.text()
  );
  const fetchSafeExternal = vi.fn(
    async <T>(
      rawUrl: string,
      init: RequestInit,
      consume: (response: Response, safeUrl: URL) => Promise<T>,
      fetcher: typeof fetch = fetch
    ): Promise<T> => {
      await validateSafeExternalUrl(rawUrl);
      const response = await fetcher(rawUrl, {
        ...init,
        redirect: "manual"
      });
      return consume(response, new URL(rawUrl));
    }
  );
  return {
    validateSafeExternalUrl,
    fetchSafeExternal,
    readResponseTextLimited
  };
});

vi.mock("@/server/security/ssrf", () => ({
  validateSafeExternalUrl: mocks.validateSafeExternalUrl,
  fetchSafeExternal: mocks.fetchSafeExternal,
  readResponseTextLimited: mocks.readResponseTextLimited
}));

import {
  buildAiProviderEndpoint,
  buildAiProviderTestEndpoint,
  buildAiProviderRequestBody,
  parseAiProviderJson,
  requestAiProviderJson
} from "@/server/services/ai-provider-gateway";

describe("AI provider gateway", () => {
  it("builds an OpenAI-compatible chat-completions endpoint and JSON request", () => {
    expect(
      buildAiProviderEndpoint(
        "OPENAI",
        "https://api.example.test/v1/",
        "model-one",
        true
      )
    ).toBe("https://api.example.test/v1/chat/completions");

    expect(
      buildAiProviderRequestBody({
        providerType: "OPENAI_COMPATIBLE",
        modelIdentifier: "model-one",
        systemPrompt: "Be factual.",
        userPrompt: "Write one ad."
      })
    ).toEqual({
      model: "model-one",
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Be factual." },
        { role: "user", content: "Write one ad." }
      ]
    });
  });

  it("builds a Hugging Face model endpoint without claiming an OpenAI response shape", () => {
    expect(
      buildAiProviderEndpoint(
        "HUGGINGFACE",
        "https://api-inference.huggingface.co/models",
        "org/model-name",
        true
      )
    ).toBe("https://api-inference.huggingface.co/models/org/model-name");

    expect(
      buildAiProviderRequestBody({
        providerType: "HUGGINGFACE",
        modelIdentifier: "org/model-name",
        systemPrompt: "System prompt.",
        userPrompt: "User prompt."
      })
    ).toMatchObject({
      inputs: "System prompt.\n\nUser prompt.\nRespond with valid JSON only.",
      parameters: { max_new_tokens: 2048, return_full_text: false },
      options: { wait_for_model: true }
    });
  });

  it("builds an admin reachability endpoint without dropping path or accepting query/hash data", () => {
    expect(
      buildAiProviderTestEndpoint(
        "OPENAI",
        "https://api.example.test/v1/",
        true
      )
    ).toBe("https://api.example.test/v1/models");
    expect(
      buildAiProviderTestEndpoint(
        "HUGGINGFACE",
        "https://api-inference.huggingface.co/models",
        true
      )
    ).toBe("https://api-inference.huggingface.co/models");
    expect(() =>
      buildAiProviderTestEndpoint(
        "OPENAI",
        "https://api.example.test/v1?",
        true
      )
    ).toThrowError(/secure URL/);
    expect(() =>
      buildAiProviderTestEndpoint(
        "OPENAI",
        "http://api.example.test/v1",
        true
      )
    ).toThrowError(/secure URL/);
  });

  it("parses OpenAI-compatible JSON and reports actual token usage", () => {
    expect(
      parseAiProviderJson("OPENAI", {
        choices: [
          { message: { content: '{"headline":"A verified product"}' } }
        ],
        usage: { prompt_tokens: 23, completion_tokens: 17 }
      })
    ).toEqual({
      parsed: { headline: "A verified product" },
      promptTokens: 23,
      completionTokens: 17
    });
  });

  it("extracts JSON from a Hugging Face text-generation result", () => {
    expect(
      parseAiProviderJson("HUGGINGFACE", [
        {
          generated_text:
            'assistant says: ```json\\n{"headline":"Grounded offer"}\\n```'
        }
      ])
    ).toMatchObject({
      parsed: { headline: "Grounded offer" },
      promptTokens: 0,
      completionTokens: 0
    });
  });

  it("marks malformed successful provider responses instead of returning empty data", async () => {
    const fetcher: typeof fetch = async () =>
      new Response("not-json", { status: 200 });
    const result = await requestAiProviderJson(
      {
        providerType: "OPENAI",
        baseUrl: "https://api.example.test/v1",
        modelIdentifier: "model-one",
        apiKey: "test-key",
        systemPrompt: "system",
        userPrompt: "user"
      },
      fetcher
    );
    expect(result).toMatchObject({
      parsed: null,
      errorCode: "AI_RESPONSE_MALFORMED"
    });
  });

  it("maps rate limiting without exposing provider response bodies", async () => {
    const fetcher: typeof fetch = async () =>
      new Response("private provider error details", { status: 429 });
    const result = await requestAiProviderJson(
      {
        providerType: "OPENAI",
        baseUrl: "https://api.example.test/v1",
        modelIdentifier: "model-one",
        apiKey: "test-key",
        systemPrompt: "system",
        userPrompt: "user"
      },
      fetcher
    );
    expect(result).toMatchObject({
      parsed: null,
      errorCode: "AI_RATE_LIMIT_EXCEEDED"
    });
    expect(JSON.stringify(result)).not.toContain("private provider error details");
  });

  it("blocks private provider endpoints before sending a request", async () => {
    mocks.validateSafeExternalUrl.mockClear();
    const fetcher = vi.fn<typeof fetch>();

    await expect(
      requestAiProviderJson(
        {
          providerType: "OPENAI",
          baseUrl: "http://127.0.0.1:8080/v1",
          modelIdentifier: "model-one",
          apiKey: "test-key",
          systemPrompt: "system",
          userPrompt: "user"
        },
        fetcher
      )
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED_PRIVATE_IP" });

    expect(mocks.validateSafeExternalUrl).toHaveBeenCalledTimes(1);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not follow provider redirects that could cross the validated host boundary", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("", {
        status: 302,
        headers: { Location: "http://127.0.0.1:8080/internal" }
      })
    );

    const result = await requestAiProviderJson(
      {
        providerType: "OPENAI",
        baseUrl: "https://api.example.test/v1",
        modelIdentifier: "model-one",
        apiKey: "test-key",
        systemPrompt: "system",
        userPrompt: "user"
      },
      fetcher
    );

    expect(result.errorCode).toBe("AI_MODEL_UNAVAILABLE");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
  });

  it("rejects insecure production endpoints and embedded credentials", () => {
    expect(() =>
      buildAiProviderEndpoint(
        "OPENAI",
        "http://api.example.test/v1",
        "model-one",
        true
      )
    ).toThrowError(/secure URL/);
    expect(() =>
      buildAiProviderEndpoint(
        "OPENAI",
        "https://user:secret@api.example.test/v1",
        "model-one",
        false
      )
    ).toThrowError(/secure URL/);
    expect(() =>
      buildAiProviderEndpoint(
        "OPENAI",
        "https://api.example.test/v1?",
        "model-one",
        false
      )
    ).toThrowError(/secure URL/);
  });

  it("converts provider request timeouts into a stable AI error", async () => {
    const fetcher: typeof fetch = async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true }
        );
      });

    await expect(
      requestAiProviderJson(
        {
          providerType: "OPENAI",
          baseUrl: "https://api.example.test/v1",
          modelIdentifier: "model-one",
          apiKey: "test-key",
          systemPrompt: "system",
          userPrompt: "user",
          timeoutMs: 5
        },
        fetcher
      )
    ).rejects.toMatchObject({ code: "AI_REQUEST_TIMEOUT" });
  });
});
