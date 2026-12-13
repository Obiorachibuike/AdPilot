export class DemoSeedBlockedError extends Error {
  readonly code = "DEMO_SEED_BLOCKED_IN_PRODUCTION";

  constructor() {
    super(
      "The demo seed is disabled in production because it creates sandbox accounts and sample data."
    );
    this.name = "DemoSeedBlockedError";
  }
}

export class DemoSeedDisabledError extends Error {
  readonly code = "DEMO_SEED_OPT_IN_REQUIRED";

  constructor() {
    super("Set ALLOW_DEMO_SEED=true only for a local development or CI database before running the demo seed.");
    this.name = "DemoSeedDisabledError";
  }
}

export class DemoSeedCredentialsRequiredError extends Error {
  readonly code = "DEMO_SEED_CREDENTIALS_REQUIRED";

  constructor() {
    super("Set SEED_OWNER_KEY and SEED_EDITOR_KEY to local-only passwords before running the demo seed.");
    this.name = "DemoSeedCredentialsRequiredError";
  }
}

export function requireDemoSeedCredentials(
  ownerKey: string | undefined,
  editorKey: string | undefined
): { ownerKey: string; editorKey: string } {
  const normalizedOwnerKey = ownerKey?.trim();
  const normalizedEditorKey = editorKey?.trim();
  if (!normalizedOwnerKey || !normalizedEditorKey) {
    throw new DemoSeedCredentialsRequiredError();
  }
  return { ownerKey: normalizedOwnerKey, editorKey: normalizedEditorKey };
}

/**
 * Demo fixtures include sandbox social/advertising connections and must never
 * be written to a production database. Production provisioning uses additive
 * migrations plus the explicit super-admin operator command instead.
 */
export function assertDemoSeedAllowed(
  nodeEnvironment: string | undefined = process.env.NODE_ENV,
  explicitOptIn: string | undefined = process.env.ALLOW_DEMO_SEED
): void {
  if (nodeEnvironment === "production") {
    throw new DemoSeedBlockedError();
  }
  if (explicitOptIn !== "true") {
    throw new DemoSeedDisabledError();
  }
}
