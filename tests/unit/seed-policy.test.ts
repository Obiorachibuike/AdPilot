import { describe, expect, it } from "vitest";
import {
  assertDemoSeedAllowed,
  DemoSeedBlockedError,
  DemoSeedDisabledError,
  DemoSeedCredentialsRequiredError,
  requireDemoSeedCredentials
} from "@/server/seed-policy";

describe("demo seed safety policy", () => {
  it("blocks demo accounts and fixture data in production", () => {
    expect(() => assertDemoSeedAllowed("production")).toThrow(
      DemoSeedBlockedError
    );
    try {
      assertDemoSeedAllowed("production");
    } catch (error) {
      expect((error as DemoSeedBlockedError).code).toBe(
        "DEMO_SEED_BLOCKED_IN_PRODUCTION"
      );
    }
  });

  it.each(["development", "test", undefined])(
    "allows an explicit local/test opt-in for NODE_ENV=%s",
    (environment) => {
      expect(() => assertDemoSeedAllowed(environment, "true")).not.toThrow();
    }
  );

  it("keeps demo seeding disabled unless the database owner opts in", () => {
    expect(() => assertDemoSeedAllowed("development", "false")).toThrow(
      DemoSeedDisabledError
    );
  });

  it("never permits the opt-in to override production protection", () => {
    expect(() => assertDemoSeedAllowed("production", "true")).toThrow(
      DemoSeedBlockedError
    );
  });

  it("requires local seed passwords instead of shipping known demo credentials", () => {
    expect(() => requireDemoSeedCredentials(undefined, "editor-passphrase"))
      .toThrow(DemoSeedCredentialsRequiredError);
    expect(
      requireDemoSeedCredentials("owner-passphrase", "editor-passphrase")
    ).toEqual({
      ownerKey: "owner-passphrase",
      editorKey: "editor-passphrase"
    });
  });
});
