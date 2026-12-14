import { AppError } from "@/server/errors";
import {
  fetchSafeExternal,
  readResponseTextLimited
} from "@/server/security/ssrf";

export interface AiProviderRequestConfig {
  providerType: string;
  baseUrl: string;
  modelIdentifier: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  timeoutMs?: number;
}

export interface AiProviderJsonResult {
  parsed: unknown | null;
  promptTokens: number;
  completionTokens: number;
  errorCode?: "AI_API_KEY_INVALID" | "AI_RATE_LIMIT_EXCEEDED" | "AI_MODEL_UNAVAILABLE" | "AI_RESPONSE_MALFORMED";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function getTextFromContent(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;

  const parts = value.flatMap((part) => {
    const record = asRecord(part);
    return typeof record?.text === "string" ? [record.text] : [];
  });
  return parts.length > 0 ? parts.join("") : null;
}

function parseAiProviderBaseUrl(
  baseUrl: string,
  isProduction: boolean
): URL {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new AppError(
      503,
      "EXTERNAL_SERVICE_CONFIGURATION_ERROR",
      "The configured AI provider endpoint is invalid."
    );
  }

  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password ||
    parsed.href.includes("?") ||
    parsed.href.includes("#") ||
    (isProduction && parsed.protocol !== "https:")
  ) {
    throw new AppError(
      503,
      "EXTERNAL_SERVICE_CONFIGURATION_ERROR",
      "The configured AI provider endpoint must use a valid secure URL."
    );
  }
  return parsed;
}

export function buildAiProviderEndpoint(
  providerType: string,
  baseUrl: string,
  modelIdentifier: string,
  isProduction = process.env.NODE_ENV === "production"
): string {
  const parsed = parseAiProviderBaseUrl(baseUrl, isProduction);
  const base = parsed.toString().replace(/\/+$/, "");
  if (providerType === "HUGGINGFACE") {
    const encodedModelPath = modelIdentifier
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    return base.endsWith(`/${encodedModelPath}`)
      ? base
      : `${base}/${encodedModelPath}`;
  }

  return base.endsWith("/chat/completions")
    ? base
    : `${base}/chat/completions`;
}

export function buildAiProviderTestEndpoint(
  providerType: string,
  baseUrl: string,
  isProduction = process.env.NODE_ENV === "production"
): string {
  const url = parseAiProviderBaseUrl(baseUrl, isProduction);
  const basePath = url.pathname.replace(/\/+$/, "");
  if (providerType === "HUGGINGFACE" && basePath.endsWith("/models")) {
    url.pathname = basePath;
  } else {
    url.pathname = `${basePath}/models` || "/models";
  }
  return url.toString();
}

export function buildAiProviderRequestBody(params: {
  providerType: string;
  modelIdentifier: string;
  systemPrompt: string;
  userPrompt: string;
}): Record<string, unknown> {
  if (params.providerType === "HUGGINGFACE") {
    return {
      inputs: `${params.systemPrompt}\n\n${params.userPrompt}\nRespond with valid JSON only.`,
      parameters: {
        temperature: 0.4,
        max_new_tokens: 2048,
        return_full_text: false
      },
      options: { wait_for_model: true }
    };
  }

  return {
    model: params.modelIdentifier,
    temperature: 0.4,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt }
    ]
  };
}

export function parseAiProviderJson(
  providerType: string,
  payload: unknown
): {
  parsed: unknown | null;
  promptTokens: number;
  completionTokens: number;
} {
  const envelope = asRecord(payload);
  if (!envelope && providerType !== "HUGGINGFACE") {
    return { parsed: null, promptTokens: 0, completionTokens: 0 };
  }

  let content: string | null = null;
  if (providerType === "HUGGINGFACE") {
    const first = Array.isArray(payload) ? payload[0] : payload;
    const generated = asRecord(first);
    content =
      (typeof generated?.generated_text === "string" &&
        generated.generated_text) ||
      (typeof generated?.generatedText === "string" &&
        generated.generatedText) ||
      null;
  } else {
    const choices = Array.isArray(envelope?.choices) ? envelope.choices : [];
    const choice = asRecord(choices[0]);
    const message = asRecord(choice?.message);
    content = getTextFromContent(message?.content);
  }

  if (!content) {
    return { parsed: null, promptTokens: 0, completionTokens: 0 };
  }

  const normalized = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "");
  let parsed: unknown | null = null;
  try {
    parsed = JSON.parse(normalized);
  } catch {
    const firstBrace = normalized.indexOf("{");
    const lastBrace = normalized.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(normalized.slice(firstBrace, lastBrace + 1));
      } catch {
        parsed = null;
      }
    }
  }

  const usage = asRecord(envelope?.usage);
  const promptTokens =
    typeof usage?.prompt_tokens === "number" &&
    Number.isFinite(usage.prompt_tokens)
      ? Math.max(0, Math.trunc(usage.prompt_tokens))
      : 0;
  const completionTokens =
    typeof usage?.completion_tokens === "number" &&
    Number.isFinite(usage.completion_tokens)
      ? Math.max(0, Math.trunc(usage.completion_tokens))
      : 0;

  return { parsed, promptTokens, completionTokens };
}

export async function requestAiProviderJson(
  params: AiProviderRequestConfig,
  fetcher: typeof fetch = fetch
): Promise<AiProviderJsonResult> {
  const endpoint = buildAiProviderEndpoint(
    params.providerType,
    params.baseUrl,
    params.modelIdentifier
  );
  const body = buildAiProviderRequestBody({
    providerType: params.providerType,
    modelIdentifier: params.modelIdentifier,
    systemPrompt: params.systemPrompt,
    userPrompt: params.userPrompt
  });
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 30_000
  );

  try {
    return await fetchSafeExternal(
      endpoint,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body),
        signal: controller.signal
      },
      async (response) => {
        if (!response.ok) {
          return {
            parsed: null,
            promptTokens: 0,
            completionTokens: 0,
            errorCode:
              response.status === 401 || response.status === 403
                ? "AI_API_KEY_INVALID"
                : response.status === 429
                  ? "AI_RATE_LIMIT_EXCEEDED"
                  : "AI_MODEL_UNAVAILABLE"
          };
        }

        const payload: unknown = await readResponseTextLimited(response, 2_000_000)
          .then((text) => JSON.parse(text))
          .catch(() => null);
        const result = parseAiProviderJson(params.providerType, payload);
        return result.parsed
          ? result
          : {
              ...result,
              errorCode: "AI_RESPONSE_MALFORMED"
            };
      },
      fetcher
    );
  } catch (error) {
    if (controller.signal.aborted) {
      throw new AppError(
        504,
        "AI_REQUEST_TIMEOUT",
        "The AI provider took too long to respond."
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
