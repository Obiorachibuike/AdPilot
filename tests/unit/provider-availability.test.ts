import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ADS_CAPABILITY_REGISTRY,
  SOCIAL_CAPABILITY_REGISTRY
} from "@/server/providers/capabilities";
import { getAdvertisingProvider } from "@/server/providers/ads/adapters";
import { getSocialPublishingProvider } from "@/server/providers/social/adapters";

const credentialKeys = [
  ...SOCIAL_CAPABILITY_REGISTRY.FACEBOOK_PAGE.requiredEnvVars,
  ...ADS_CAPABILITY_REGISTRY.META_ADS.requiredEnvVars
];
const priorValues = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of credentialKeys) {
    if (!priorValues.has(key)) priorValues.set(key, process.env[key]);
    process.env[key] = "test-provider-credential";
  }
});

afterEach(() => {
  for (const [key, value] of priorValues) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  priorValues.clear();
});

describe("provider integration availability", () => {
  it("fails closed for live social account linking without a callback handler", async () => {
    await expect(
      getSocialPublishingProvider("FACEBOOK_PAGE").connect({ sandbox: false })
    ).rejects.toMatchObject({
      code: "OAUTH_CALLBACK_UNAVAILABLE",
      statusCode: 503
    });
  });

  it("fails closed for live advertising account linking without a callback handler", async () => {
    await expect(
      getAdvertisingProvider("META_ADS").connect({ sandbox: false })
    ).rejects.toMatchObject({
      code: "OAUTH_CALLBACK_UNAVAILABLE",
      statusCode: 503
    });
  });

  it("keeps sandbox links explicitly marked and never returns a PKCE verifier", async () => {
    const connection = await getSocialPublishingProvider("FACEBOOK_PAGE").connect({
      sandbox: true
    });
    expect(connection).toMatchObject({ connected: true, isSandbox: true });
    expect(connection).not.toHaveProperty("codeVerifier");
    expect(connection).not.toHaveProperty("authorizationUrl");
  });
});
