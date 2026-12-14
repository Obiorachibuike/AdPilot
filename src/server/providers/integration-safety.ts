import { AppError } from "@/server/errors";

export function isSandboxProviderSimulationEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return (
    process.env.NODE_ENV === "test" ||
    process.env.ENABLE_SANDBOX_PROVIDERS === "true"
  );
}

export function sandboxProviderSimulationUnavailable(): AppError {
  return new AppError({
    statusCode: 503,
    code: "SANDBOX_DISABLED_IN_PRODUCTION",
    message: "Sandbox provider simulations are disabled in this environment."
  });
}

export function liveSocialPublishingUnavailable(provider?: string): AppError {
  return new AppError({
    statusCode: 503,
    code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE",
    message:
      "Live social publishing and scheduling are disabled until provider integrations are implemented and verified.",
    resolution:
      "Keep the post as a draft or use an explicitly marked non-production sandbox destination. No live request was sent.",
    provider
  });
}

export function liveSocialIntegrationUnavailable(
  provider: string,
  operation: string
): AppError {
  return new AppError({
    statusCode: 503,
    code: "LIVE_SOCIAL_INTEGRATION_UNAVAILABLE",
    message: `Live ${provider} ${operation} is unavailable until the provider integration is implemented and verified.`,
    resolution:
      "Use workspace preparation tools or an explicitly marked non-production sandbox. No live request was sent.",
    provider
  });
}

export function liveAdCampaignActivationUnavailable(
  provider?: string
): AppError {
  return new AppError({
    statusCode: 503,
    code: "LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE",
    message:
      "Live advertising campaign activation is disabled until provider integrations are implemented and verified.",
    resolution:
      "Keep the campaign as a plan or use explicitly marked non-production sandbox accounts. No live campaign or spend was initiated.",
    provider
  });
}

export function liveAdCampaignPauseUnavailable(provider?: string): AppError {
  return new AppError({
    statusCode: 503,
    code: "LIVE_AD_CAMPAIGN_PAUSE_UNAVAILABLE",
    message:
      "The live advertising pause operation is not implemented and cannot be confirmed from AdPilot.",
    resolution:
      "Use the advertising platform's own account controls to verify and pause an existing live campaign. AdPilot has not changed its external state.",
    provider
  });
}

export function liveAdIntegrationUnavailable(
  provider: string,
  operation: string
): AppError {
  return new AppError({
    statusCode: 503,
    code: "LIVE_AD_INTEGRATION_UNAVAILABLE",
    message: `Live ${provider} ${operation} is unavailable until the provider integration is implemented and verified.`,
    resolution:
      "Use campaign planning tools or an explicitly marked non-production sandbox. No live request was sent.",
    provider
  });
}
