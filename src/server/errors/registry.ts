export type ErrorCategory =
  | "DATABASE"
  | "AUTH"
  | "AI"
  | "SOCIAL"
  | "PAYMENT"
  | "MEDIA"
  | "QUEUE"
  | "VALIDATION"
  | "CONFIG"
  | "NETWORK"
  | "INTERNAL";

export type ErrorSeverity = "low" | "medium" | "high" | "critical";

export interface ErrorCodeDefinition {
  code: string;
  status: number;
  category: ErrorCategory;
  severity: ErrorSeverity;
  message: string;
  resolution?: string;
}

export const ErrorCodeRegistry: Record<string, ErrorCodeDefinition> = {
  // =========================================================================
  // DATABASE & ORM
  // =========================================================================
  DATABASE_CONNECTION_ERROR: {
    code: "DATABASE_CONNECTION_ERROR",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "We are temporarily unable to reach the database. Please try again shortly.",
    resolution:
      "Verify DATABASE_URL and confirm that the PostgreSQL server is running and accessible."
  },
  DATABASE_CONNECTION_FAILED: {
    code: "DATABASE_CONNECTION_FAILED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "We couldn't connect to the application database. Verify your database connection settings and confirm that the database server is accessible.",
    resolution:
      "Verify DATABASE_URL and confirm that the database server is accessible."
  },
  DATABASE_AUTH_FAILED: {
    code: "DATABASE_AUTH_FAILED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "Database authentication failed. The application could not sign in to the database.",
    resolution:
      "Check the database username and password in DATABASE_URL."
  },
  DATABASE_URL_MISSING: {
    code: "DATABASE_URL_MISSING",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message:
      "The application cannot connect to its database because the required database configuration is missing. Please contact the administrator.",
    resolution:
      "Set the DATABASE_URL environment variable in .env or Vercel project settings."
  },
  DATABASE_URL_INVALID: {
    code: "DATABASE_URL_INVALID",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message:
      "The database connection configuration is invalid. Please contact the administrator to review the database settings.",
    resolution:
      "Provide a valid PostgreSQL connection string in DATABASE_URL."
  },
  DATABASE_CONNECTION_REFUSED: {
    code: "DATABASE_CONNECTION_REFUSED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "We're currently unable to connect to the database. Please try again shortly. If the problem persists, contact support.",
    resolution:
      "Verify that the PostgreSQL server is running and accepting connections."
  },
  DATABASE_CONNECTION_TIMEOUT: {
    code: "DATABASE_CONNECTION_TIMEOUT",
    status: 504,
    category: "DATABASE",
    severity: "high",
    message:
      "The database connection timed out. Please try again shortly.",
    resolution:
      "Check database network connectivity, firewall rules, and server load."
  },
  DATABASE_UNAVAILABLE: {
    code: "DATABASE_UNAVAILABLE",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "We're currently unable to connect to the database. Please try again shortly. If the problem persists, contact support.",
    resolution:
      "Check PostgreSQL service status and connection pooler availability."
  },
  DATABASE_AUTHENTICATION_FAILED: {
    code: "DATABASE_AUTHENTICATION_FAILED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "Database authentication failed. The application could not sign in to the database.",
    resolution:
      "Check the database username and password in DATABASE_URL."
  },
  DATABASE_MIGRATION_REQUIRED: {
    code: "DATABASE_MIGRATION_REQUIRED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "A required database table is missing. The database migrations may not have been applied. Please contact the administrator.",
    resolution:
      "Run `npm run db:migrate` to apply pending Prisma migrations."
  },
  DATABASE_SCHEMA_MISMATCH: {
    code: "DATABASE_SCHEMA_MISMATCH",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "The database schema does not match what the application expects. Please contact the administrator.",
    resolution:
      "Run `npm run db:migrate` and regenerate the Prisma client."
  },
  DATABASE_ENV_MISSING: {
    code: "DATABASE_ENV_MISSING",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "Database configuration is missing. The application cannot connect to storage.",
    resolution:
      "Set the DATABASE_URL environment variable and restart the application."
  },
  DATABASE_TIMEOUT: {
    code: "DATABASE_TIMEOUT",
    status: 504,
    category: "DATABASE",
    severity: "high",
    message:
      "The database request timed out. Please try again in a moment.",
    resolution:
      "Check database load, slow queries, and network latency."
  },
  DATABASE_POOL_EXHAUSTED: {
    code: "DATABASE_POOL_EXHAUSTED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "The database is currently handling too many connections. Please try again shortly.",
    resolution:
      "Increase the connection pool limit or use a connection pooler such as PgBouncer."
  },
  USER_TABLE_NOT_FOUND: {
    code: "USER_TABLE_NOT_FOUND",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "Account access is temporarily unavailable while database setup is completed. Please try again shortly.",
    resolution:
      "Run database migrations (`npm run db:migrate`) to create the User table."
  },
  DATABASE_TABLE_MISSING: {
    code: "DATABASE_TABLE_MISSING",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "A required database table is missing. Your database migrations may not have been applied.",
    resolution:
      "Run `npm run db:migrate` to apply pending Prisma migrations."
  },
  DATABASE_COLUMN_MISSING: {
    code: "DATABASE_COLUMN_MISSING",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "A required database column is missing. The database schema is out of sync.",
    resolution:
      "Run `npm run db:migrate` and regenerate the Prisma client."
  },
  DATABASE_SCHEMA_ERROR: {
    code: "DATABASE_SCHEMA_ERROR",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "The service is temporarily unavailable while a database update is completed. Please try again shortly.",
    resolution:
      "Verify database schema and apply any pending migrations."
  },
  DATABASE_MIGRATION_ERROR: {
    code: "DATABASE_MIGRATION_ERROR",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "A required database update is incomplete. Please try again later.",
    resolution:
      "Check `npm run db:migrate:status` and resolve any failed or pending migrations."
  },
  DATABASE_MIGRATION_FAILED: {
    code: "DATABASE_MIGRATION_FAILED",
    status: 503,
    category: "DATABASE",
    severity: "critical",
    message:
      "The database schema could not be updated. Check the migration status and resolve the reported migration error.",
    resolution:
      "Inspect migration logs and resolve schema conflicts before retrying."
  },
  DATABASE_UNIQUE_CONSTRAINT: {
    code: "DATABASE_UNIQUE_CONSTRAINT",
    status: 409,
    category: "DATABASE",
    severity: "low",
    message:
      "This record already exists. Use a different value and try again.",
    resolution:
      "Provide a unique value for the conflicting field."
  },
  DATABASE_FOREIGN_KEY_CONSTRAINT: {
    code: "DATABASE_FOREIGN_KEY_CONSTRAINT",
    status: 400,
    category: "DATABASE",
    severity: "medium",
    message:
      "This operation references a related record that does not exist or cannot be modified.",
    resolution:
      "Verify that all referenced IDs exist and are accessible."
  },
  DATABASE_RECORD_NOT_FOUND: {
    code: "DATABASE_RECORD_NOT_FOUND",
    status: 404,
    category: "DATABASE",
    severity: "low",
    message: "The requested record could not be found.",
    resolution: "Verify the resource identifier and try again."
  },
  DATABASE_TRANSACTION_FAILED: {
    code: "DATABASE_TRANSACTION_FAILED",
    status: 500,
    category: "DATABASE",
    severity: "high",
    message:
      "The database transaction could not be completed. No partial changes were saved.",
    resolution: "Retry the operation. If it persists, check database lock contention."
  },
  DATABASE_QUERY_FAILED: {
    code: "DATABASE_QUERY_FAILED",
    status: 500,
    category: "DATABASE",
    severity: "high",
    message: "A database query failed while processing your request.",
    resolution: "Check server logs with the reference ID for query diagnostics."
  },

  // =========================================================================
  // AUTHENTICATION & SECURITY
  // =========================================================================
  REGISTRATION_FAILED: {
    code: "REGISTRATION_FAILED",
    status: 500,
    category: "AUTH",
    severity: "high",
    message: "We could not complete registration. Please try again shortly.",
    resolution: "Verify your details and try again."
  },
  EMAIL_ALREADY_EXISTS: {
    code: "EMAIL_ALREADY_EXISTS",
    status: 409,
    category: "AUTH",
    severity: "low",
    message: "An account with this email address already exists.",
    resolution: "Sign in with your existing account or use a different email."
  },
  INVALID_EMAIL_FORMAT: {
    code: "INVALID_EMAIL_FORMAT",
    status: 400,
    category: "AUTH",
    severity: "low",
    message: "Please enter a valid email address.",
    resolution: "Check the email format (e.g. name@company.com)."
  },
  MISSING_PASSWORD: {
    code: "MISSING_PASSWORD",
    status: 400,
    category: "AUTH",
    severity: "low",
    message: "A password is required to continue.",
    resolution: "Enter your password and try again."
  },
  PASSWORD_HASHING_FAILED: {
    code: "PASSWORD_HASHING_FAILED",
    status: 500,
    category: "AUTH",
    severity: "critical",
    message: "We could not securely process your password. Please try again.",
    resolution: "Retry registration. If the problem persists, contact support with the reference ID."
  },
  SESSION_CREATION_FAILED: {
    code: "SESSION_CREATION_FAILED",
    status: 500,
    category: "AUTH",
    severity: "high",
    message: "Your account was created, but we could not start your session. Please sign in.",
    resolution: "Try signing in on the login page."
  },
  INVALID_CREDENTIALS: {
    code: "INVALID_CREDENTIALS",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Invalid email or password.",
    resolution: "Check your email and password and try again."
  },
  AUTHENTICATION_FAILED: {
    code: "AUTHENTICATION_FAILED",
    status: 401,
    category: "AUTH",
    severity: "medium",
    message: "We could not complete sign-in. Please try again shortly.",
    resolution: "Verify your credentials and try again."
  },
  AUTH_SECRET_MISSING: {
    code: "AUTH_SECRET_MISSING",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message:
      "The authentication service is not properly configured because a required security setting is missing. Please contact the administrator.",
    resolution: "Set AUTH_SECRET (minimum 32 characters) in environment variables."
  },
  AUTH_SECRET_INVALID: {
    code: "AUTH_SECRET_INVALID",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message:
      "The authentication service cannot initialize because its security configuration is invalid. Please contact the administrator.",
    resolution: "Set AUTH_SECRET to a valid random string of at least 32 characters."
  },
  ENCRYPTION_KEY_MISSING: {
    code: "ENCRYPTION_KEY_MISSING",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message:
      "Credential encryption is unavailable because a required security setting is missing.",
    resolution:
      "Set ENCRYPTION_KEY to the same durable secret used to encrypt stored credentials. Do not rotate it without re-encrypting existing values."
  },
  ENCRYPTION_KEY_INVALID: {
    code: "ENCRYPTION_KEY_INVALID",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message: "Credential encryption cannot start because its key configuration is invalid.",
    resolution:
      "Configure a stable, strong ENCRYPTION_KEY and preserve the existing key for stored credentials."
  },
  AUTH_CONFIGURATION_ERROR: {
    code: "AUTH_CONFIGURATION_ERROR",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message:
      "The authentication service is currently unavailable due to a configuration problem. Please contact the administrator.",
    resolution: "Review AUTH_SECRET and OAuth environment variables."
  },
  AUTH_INVALID_CREDENTIALS: {
    code: "AUTH_INVALID_CREDENTIALS",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Invalid email or password.",
    resolution: "Check your email and password and try again."
  },
  AUTH_SESSION_CREATION_FAILED: {
    code: "AUTH_SESSION_CREATION_FAILED",
    status: 500,
    category: "AUTH",
    severity: "high",
    message: "Your account was created, but we could not start your session. Please sign in.",
    resolution: "Try signing in on the login page."
  },
  AUTH_SESSION_EXPIRED: {
    code: "AUTH_SESSION_EXPIRED",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Your session has expired. Sign in again.",
    resolution: "Sign in again to continue."
  },
  AUTH_PASSWORD_HASHING_FAILED: {
    code: "AUTH_PASSWORD_HASHING_FAILED",
    status: 500,
    category: "AUTH",
    severity: "critical",
    message: "We could not securely process your password. Please try again.",
    resolution: "Retry registration. If the problem persists, contact support with the reference ID."
  },
  AUTH_PASSWORD_VERIFICATION_FAILED: {
    code: "AUTH_PASSWORD_VERIFICATION_FAILED",
    status: 500,
    category: "AUTH",
    severity: "high",
    message: "We could not verify your password due to an internal error. Please try again.",
    resolution: "Retry sign-in. If the problem persists, contact support with the reference ID."
  },
  AUTH_PROVIDER_CONFIGURATION_ERROR: {
    code: "AUTH_PROVIDER_CONFIGURATION_ERROR",
    status: 503,
    category: "CONFIG",
    severity: "high",
    message:
      "Social authentication is temporarily unavailable because the required provider configuration is missing.",
    resolution: "Configure the OAuth client ID and secret in environment variables."
  },
  SESSION_EXPIRED: {
    code: "SESSION_EXPIRED",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Your session has expired. Sign in again.",
    resolution: "Sign in again to continue."
  },
  SESSION_INVALID: {
    code: "SESSION_INVALID",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Your session is invalid or has been revoked. Sign in again.",
    resolution: "Sign in again to start a new session."
  },
  UNAUTHORIZED: {
    code: "UNAUTHORIZED",
    status: 401,
    category: "AUTH",
    severity: "low",
    message: "Authentication is required to access this resource.",
    resolution: "Sign in and retry your request."
  },
  FORBIDDEN: {
    code: "FORBIDDEN",
    status: 403,
    category: "AUTH",
    severity: "medium",
    message: "You don't have permission to perform this action.",
    resolution:
      "Contact your workspace administrator if you need access to this feature."
  },
  ACCOUNT_SUSPENDED: {
    code: "ACCOUNT_SUSPENDED",
    status: 403,
    category: "AUTH",
    severity: "medium",
    message: "This account has been suspended.",
    resolution: "Contact support or your organization administrator."
  },
  OAUTH_INIT_FAILED: {
    code: "OAUTH_INIT_FAILED",
    status: 502,
    category: "AUTH",
    severity: "medium",
    message: "Could not start external sign-in with the provider.",
    resolution: "Verify OAuth client credentials and callback URL configuration."
  },
  OAUTH_CALLBACK_FAILED: {
    code: "OAUTH_CALLBACK_FAILED",
    status: 400,
    category: "AUTH",
    severity: "medium",
    message: "External authentication callback failed.",
    resolution: "Restart the sign-in flow and ensure cookies are enabled."
  },
  OAUTH_STATE_INVALID: {
    code: "OAUTH_STATE_INVALID",
    status: 400,
    category: "AUTH",
    severity: "medium",
    message: "The authentication state parameter is invalid or expired.",
    resolution: "Restart the connection flow from the beginning."
  },
  OAUTH_CALLBACK_UNAVAILABLE: {
    code: "OAUTH_CALLBACK_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "high",
    message: "Live provider account linking is not available yet.",
    resolution:
      "Use the explicitly labelled non-production sandbox or wait until the provider callback and token-exchange flow is implemented and verified."
  },
  RATE_LIMIT_EXCEEDED: {
    code: "RATE_LIMIT_EXCEEDED",
    status: 429,
    category: "AUTH",
    severity: "medium",
    message: "Too many requests. Please wait before trying again.",
    resolution: "Wait for the rate-limit window to reset before retrying."
  },

  // =========================================================================
  // AI PROVIDERS
  // =========================================================================
  AI_API_KEY_MISSING: {
    code: "AI_API_KEY_MISSING",
    status: 503,
    category: "AI",
    severity: "high",
    message:
      "AI generation is currently unavailable because the required provider API key has not been configured.",
    resolution:
      "Configure the AI provider API key in Admin > AI Models or environment variables."
  },
  AI_API_KEY_INVALID: {
    code: "AI_API_KEY_INVALID",
    status: 502,
    category: "AI",
    severity: "high",
    message:
      "The AI provider rejected the configured API key.",
    resolution:
      "Update the provider API key in Admin > AI Models or environment variables."
  },
  AI_INSUFFICIENT_CREDITS: {
    code: "AI_INSUFFICIENT_CREDITS",
    status: 402,
    category: "AI",
    severity: "high",
    message:
      "There are not enough AI credits in this organization to start the generation.",
    resolution:
      "Top up AI credits or upgrade the organization plan, then retry the generation."
  },
  SUBSCRIPTION_REQUIRED: {
    code: "SUBSCRIPTION_REQUIRED",
    status: 402,
    category: "PAYMENT",
    severity: "medium",
    message: "An active organization subscription is required for AI generation.",
    resolution: "Set up or renew the organization subscription, then try again."
  },
  AI_RATE_LIMIT_EXCEEDED: {
    code: "AI_RATE_LIMIT_EXCEEDED",
    status: 429,
    category: "AI",
    severity: "medium",
    message:
      "The AI provider has temporarily limited requests. Please wait before trying again.",
    resolution: "Wait a few moments and retry, or use a fallback AI model."
  },
  AI_REQUEST_TIMEOUT: {
    code: "AI_REQUEST_TIMEOUT",
    status: 504,
    category: "AI",
    severity: "medium",
    message: "The AI provider took too long to respond.",
    resolution: "Retry the generation or shorten the prompt."
  },
  AI_MODEL_UNAVAILABLE: {
    code: "AI_MODEL_UNAVAILABLE",
    status: 503,
    category: "AI",
    severity: "medium",
    message:
      "The selected AI model is currently unavailable. Select another supported model or try again later.",
    resolution: "Choose another active model in your workspace or Admin settings."
  },
  AI_CONTEXT_LENGTH_EXCEEDED: {
    code: "AI_CONTEXT_LENGTH_EXCEEDED",
    status: 400,
    category: "AI",
    severity: "low",
    message:
      "Your prompt or input exceeds the selected AI model's maximum context length.",
    resolution: "Shorten your prompt or attached context and try again."
  },
  AI_RESPONSE_MALFORMED: {
    code: "AI_RESPONSE_MALFORMED",
    status: 502,
    category: "AI",
    severity: "medium",
    message:
      "The AI provider returned an unreadable or empty response.",
    resolution: "Retry the generation. If it persists, switch models."
  },
  AI_GENERATION_FAILED: {
    code: "AI_GENERATION_FAILED",
    status: 502,
    category: "AI",
    severity: "medium",
    message:
      "We couldn't generate your advertisement. Review the error details and try again.",
    resolution: "Check your prompt and AI provider status, then retry."
  },

  // =========================================================================
  // SOCIAL MEDIA & ADVERTISING INTEGRATIONS
  // =========================================================================
  SOCIAL_TOKEN_EXPIRED: {
    code: "SOCIAL_TOKEN_EXPIRED",
    status: 401,
    category: "SOCIAL",
    severity: "medium",
    message:
      "Your social account connection has expired. Reconnect your account before publishing.",
    resolution: "Go to Platforms and reconnect the expired account."
  },
  SOCIAL_PERMISSION_MISSING: {
    code: "SOCIAL_PERMISSION_MISSING",
    status: 403,
    category: "SOCIAL",
    severity: "medium",
    message:
      "AdPilot does not have the required permissions to publish to this account. Review the connected account permissions.",
    resolution: "Reconnect the account and grant all requested publishing permissions."
  },
  SOCIAL_ACCOUNT_DISCONNECTED: {
    code: "SOCIAL_ACCOUNT_DISCONNECTED",
    status: 400,
    category: "SOCIAL",
    severity: "low",
    message: "The selected social account is disconnected.",
    resolution: "Connect the social account in Platforms before publishing."
  },
  AD_ACCOUNT_NOT_FOUND: {
    code: "AD_ACCOUNT_NOT_FOUND",
    status: 404,
    category: "SOCIAL",
    severity: "medium",
    message:
      "The selected advertising account could not be found or is no longer accessible.",
    resolution: "Verify the ad account ID and permissions in Platforms."
  },
  AD_ACCOUNT_NOT_READY: {
    code: "AD_ACCOUNT_NOT_READY",
    status: 409,
    category: "SOCIAL",
    severity: "medium",
    message: "The selected advertising account is not active and ready for use.",
    resolution: "Reconnect the account or select an active sandbox advertising account."
  },
  SANDBOX_RECURRENCE_UNAVAILABLE: {
    code: "SANDBOX_RECURRENCE_UNAVAILABLE",
    status: 409,
    category: "SOCIAL",
    severity: "medium",
    message:
      "Recurring schedules are unavailable because sandbox runs are one-time simulations and live dispatch is disabled.",
    resolution: "Create a new one-time sandbox schedule when you want another test run."
  },
  NO_PLATFORMS_SELECTED: {
    code: "NO_PLATFORMS_SELECTED",
    status: 400,
    category: "SOCIAL",
    severity: "low",
    message: "Select at least one destination before publishing or scheduling.",
    resolution: "Connect a destination account and add it to the post."
  },
  SCHEDULED_PUBLISH_FAILED: {
    code: "SCHEDULED_PUBLISH_FAILED",
    status: 500,
    category: "SOCIAL",
    severity: "high",
    message:
      "The scheduled post could not be processed. No live platform delivery was confirmed.",
    resolution:
      "Review the schedule and destination connection, then create a new schedule after the issue is resolved. Reference the error ID when contacting support."
  },
  SANDBOX_DISABLED_IN_PRODUCTION: {
    code: "SANDBOX_DISABLED_IN_PRODUCTION",
    status: 503,
    category: "SOCIAL",
    severity: "medium",
    message: "Sandbox provider simulations are disabled in this environment.",
    resolution:
      "Use sandbox simulations only in a non-production environment where they are explicitly enabled. No external delivery occurred."
  },
  SANDBOX_SIMULATION_FAILED: {
    code: "SANDBOX_SIMULATION_FAILED",
    status: 409,
    category: "SOCIAL",
    severity: "medium",
    message: "The local sandbox simulation failed; no external platform delivery occurred.",
    resolution:
      "Review the sandbox account and post configuration, then retry the one-time simulation. No external request was sent."
  },
  LIVE_SOCIAL_PUBLISHING_UNAVAILABLE: {
    code: "LIVE_SOCIAL_PUBLISHING_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "high",
    message:
      "Live social publishing and scheduling are disabled until provider integrations are implemented and verified.",
    resolution:
      "Keep the post as a draft or use an explicitly marked non-production sandbox destination. Do not retry against a live account until a verified integration is released."
  },
  SOCIAL_SCHEDULE_ADAPTER_UNAVAILABLE: {
    code: "SOCIAL_SCHEDULE_ADAPTER_UNAVAILABLE",
    status: 501,
    category: "SOCIAL",
    severity: "medium",
    message:
      "Provider-native scheduling is not implemented. Use the authenticated AdPilot schedule service instead.",
    resolution:
      "AdPilot's schedule service enforces tenant, approval, and sandbox-only delivery checks. Live dispatch is unavailable."
  },
  LIVE_SOCIAL_INTEGRATION_UNAVAILABLE: {
    code: "LIVE_SOCIAL_INTEGRATION_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "high",
    message:
      "This live social-platform operation is unavailable until the provider integration is implemented and verified.",
    resolution:
      "Use workspace preparation tools or an explicitly marked non-production sandbox. Do not treat a local result as a provider response."
  },
  SOCIAL_CONNECTION_NOT_READY: {
    code: "SOCIAL_CONNECTION_NOT_READY",
    status: 409,
    category: "SOCIAL",
    severity: "medium",
    message:
      "One or more selected social connections are not ready for publishing.",
    resolution:
      "Reconnect the destination or select a connected sandbox account, then retry."
  },
  SOCIAL_PUBLISH_FAILED: {
    code: "SOCIAL_PUBLISH_FAILED",
    status: 502,
    category: "SOCIAL",
    severity: "medium",
    message:
      "We couldn't publish your post. The connected platform rejected the request. Review the publishing details and try again.",
    resolution: "Check post content, media format, and platform connection status."
  },
  SOCIAL_RATE_LIMIT_EXCEEDED: {
    code: "SOCIAL_RATE_LIMIT_EXCEEDED",
    status: 429,
    category: "SOCIAL",
    severity: "medium",
    message:
      "The social platform has temporarily rate-limited publishing requests.",
    resolution: "Wait before retrying or space out scheduled posts."
  },
  SANDBOX_AD_CAMPAIGN_ACTION_UNAVAILABLE: {
    code: "SANDBOX_AD_CAMPAIGN_ACTION_UNAVAILABLE",
    status: 409,
    category: "SOCIAL",
    severity: "low",
    message:
      "A sandbox campaign is a local simulation and has no external campaign state to change.",
    resolution:
      "Review the campaign plan or run a new sandbox simulation; no platform pause, resume, or update was sent."
  },
  LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE: {
    code: "LIVE_AD_CAMPAIGN_ACTIVATION_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "high",
    message:
      "Live advertising campaign activation is disabled until provider integrations are implemented and verified.",
    resolution:
      "Keep the campaign as a plan or use explicitly marked non-production sandbox accounts. No live campaign or spend was initiated."
  },
  LIVE_AD_CAMPAIGN_PAUSE_UNAVAILABLE: {
    code: "LIVE_AD_CAMPAIGN_PAUSE_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "critical",
    message:
      "The live advertising pause operation is not implemented and cannot be confirmed from AdPilot.",
    resolution:
      "Use the advertising platform's own account controls to verify and pause an existing live campaign. AdPilot has not changed its external state."
  },
  LIVE_AD_INTEGRATION_UNAVAILABLE: {
    code: "LIVE_AD_INTEGRATION_UNAVAILABLE",
    status: 503,
    category: "SOCIAL",
    severity: "high",
    message:
      "This live advertising-platform operation is unavailable until the provider integration is implemented and verified.",
    resolution:
      "Use campaign planning tools or an explicitly marked non-production sandbox. Do not treat a local result as a provider response."
  },
  SANDBOX_CAMPAIGN_NOT_ACTIVE: {
    code: "SANDBOX_CAMPAIGN_NOT_ACTIVE",
    status: 409,
    category: "SOCIAL",
    severity: "low",
    message:
      "This campaign has only sandbox simulation outcomes; no external campaign exists to pause.",
    resolution:
      "Use a verified live advertising account before requesting an external campaign pause."
  },
  CAMPAIGN_EXECUTION_FAILED: {
    code: "CAMPAIGN_EXECUTION_FAILED",
    status: 502,
    category: "SOCIAL",
    severity: "high",
    message: "The advertising campaign could not be created or updated on the ad platform.",
    resolution: "Review campaign budget, targeting, and ad account status."
  },

  // =========================================================================
  // PAYMENT & BILLING
  // =========================================================================
  PAYMENT_CREDENTIALS_MISSING: {
    code: "PAYMENT_CREDENTIALS_MISSING",
    status: 503,
    category: "PAYMENT",
    severity: "critical",
    message:
      "Payment processing is unavailable because provider credentials are not configured.",
    resolution: "Configure Paystack, Flutterwave, or Stripe keys in environment variables."
  },
  PAYMENT_INIT_FAILED: {
    code: "PAYMENT_INIT_FAILED",
    status: 502,
    category: "PAYMENT",
    severity: "high",
    message: "Could not initialize the payment session with the payment provider.",
    resolution: "Verify payment provider configuration and try again."
  },
  PAYMENT_VERIFICATION_FAILED: {
    code: "PAYMENT_VERIFICATION_FAILED",
    status: 400,
    category: "PAYMENT",
    severity: "high",
    message: "Payment verification failed. Your subscription has not been activated.",
    resolution: "Confirm the transaction reference or contact support."
  },
  PAYMENT_WEBHOOK_INVALID: {
    code: "PAYMENT_WEBHOOK_INVALID",
    status: 401,
    category: "PAYMENT",
    severity: "high",
    message: "Invalid payment webhook signature.",
    resolution: "Verify the webhook secret configured for this payment provider."
  },
  PAYMENT_DUPLICATE_TRANSACTION: {
    code: "PAYMENT_DUPLICATE_TRANSACTION",
    status: 409,
    category: "PAYMENT",
    severity: "low",
    message: "This payment transaction has already been processed.",
    resolution: "No further action is needed."
  },

  // =========================================================================
  // FILE UPLOAD & MEDIA PROCESSING
  // =========================================================================
  MEDIA_UNSUPPORTED_FORMAT: {
    code: "MEDIA_UNSUPPORTED_FORMAT",
    status: 400,
    category: "MEDIA",
    severity: "low",
    message: "Unsupported file format. Please upload a supported image or video file.",
    resolution: "Use PNG, JPEG, WebP, or MP4."
  },
  MEDIA_FILE_TOO_LARGE: {
    code: "MEDIA_FILE_TOO_LARGE",
    status: 413,
    category: "MEDIA",
    severity: "low",
    message: "The uploaded file exceeds the maximum allowed size.",
    resolution: "Compress or resize the file and try uploading again."
  },
  MEDIA_PROCESSING_FAILED: {
    code: "MEDIA_PROCESSING_FAILED",
    status: 500,
    category: "MEDIA",
    severity: "medium",
    message: "Your media file could not be processed.",
    resolution: "Check that the file is not corrupted and try again."
  },
  MEDIA_STORAGE_FAILED: {
    code: "MEDIA_STORAGE_FAILED",
    status: 502,
    category: "MEDIA",
    severity: "high",
    message: "Failed to store or retrieve the media file from storage.",
    resolution: "Verify storage driver configuration (Cloudinary, S3, or local)."
  },
  STORAGE_CONFIGURATION_ERROR: {
    code: "STORAGE_CONFIGURATION_ERROR",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message:
      "Media uploads are unavailable because the configured storage backend is incomplete.",
    resolution:
      "Configure STORAGE_DRIVER and all required credentials for the selected persistent storage provider."
  },

  // =========================================================================
  // BACKGROUND JOBS & QUEUES
  // =========================================================================
  QUEUE_CONNECTION_FAILED: {
    code: "QUEUE_CONNECTION_FAILED",
    status: 503,
    category: "QUEUE",
    severity: "critical",
    message: "Background job queue is temporarily unavailable.",
    resolution: "Verify PostgreSQL connectivity for pg-boss."
  },
  JOB_EXECUTION_FAILED: {
    code: "JOB_EXECUTION_FAILED",
    status: 500,
    category: "QUEUE",
    severity: "high",
    message: "A background job failed during execution.",
    resolution: "Inspect worker logs using the job ID or reference ID."
  },

  // =========================================================================
  // VALIDATION, CONFIG & INTERNAL
  // =========================================================================
  VALIDATION_ERROR: {
    code: "VALIDATION_ERROR",
    status: 400,
    category: "VALIDATION",
    severity: "low",
    message: "Review the highlighted fields and correct the errors.",
    resolution: "Correct the invalid request fields and resubmit."
  },
  NOT_FOUND: {
    code: "NOT_FOUND",
    status: 404,
    category: "VALIDATION",
    severity: "low",
    message: "The requested resource could not be found.",
    resolution: "Verify the URL or resource ID."
  },
  ENV_VARIABLE_MISSING: {
    code: "ENV_VARIABLE_MISSING",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message: "A required application setting is missing or incorrectly configured. Please contact the administrator.",
    resolution: "Check required environment variables in .env or Vercel settings."
  },
  ENV_VARIABLE_INVALID: {
    code: "ENV_VARIABLE_INVALID",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message: "A required application setting is missing or incorrectly configured. Please contact the administrator.",
    resolution: "Verify environment variable formats in .env or Vercel settings."
  },
  ENV_CONFIGURATION_ERROR: {
    code: "ENV_CONFIGURATION_ERROR",
    status: 503,
    category: "CONFIG",
    severity: "critical",
    message: "A required application setting is missing or incorrectly configured. Please contact the administrator.",
    resolution: "Check required environment variables in .env or Vercel settings."
  },
  VERCEL_CONFIGURATION_ERROR: {
    code: "VERCEL_CONFIGURATION_ERROR",
    status: 500,
    category: "CONFIG",
    severity: "critical",
    message: "A required Vercel deployment setting is missing or incorrectly configured. Please contact the administrator.",
    resolution: "Review Vercel project environment variables and build settings."
  },
  EXTERNAL_API_KEY_MISSING: {
    code: "EXTERNAL_API_KEY_MISSING",
    status: 503,
    category: "CONFIG",
    severity: "high",
    message: "A required external service is not properly configured. Please contact the administrator.",
    resolution: "Configure the required external API key in environment variables."
  },
  EXTERNAL_SERVICE_CONFIGURATION_ERROR: {
    code: "EXTERNAL_SERVICE_CONFIGURATION_ERROR",
    status: 503,
    category: "CONFIG",
    severity: "high",
    message: "A required external service is not properly configured. Please contact the administrator.",
    resolution: "Verify external service credentials and endpoint configuration."
  },
  INVALID_REQUEST: {
    code: "INVALID_REQUEST",
    status: 400,
    category: "VALIDATION",
    severity: "low",
    message: "The request was invalid. Review your input and try again.",
    resolution: "Check the request parameters and payload."
  },
  RESOURCE_NOT_FOUND: {
    code: "RESOURCE_NOT_FOUND",
    status: 404,
    category: "VALIDATION",
    severity: "low",
    message: "The requested resource could not be found.",
    resolution: "Verify the resource identifier and try again."
  },
  RESOURCE_ALREADY_EXISTS: {
    code: "RESOURCE_ALREADY_EXISTS",
    status: 409,
    category: "VALIDATION",
    severity: "low",
    message: "A resource with these details already exists.",
    resolution: "Use a different identifier or update the existing resource."
  },
  IDEMPOTENCY_KEY_REUSED: {
    code: "IDEMPOTENCY_KEY_REUSED",
    status: 409,
    category: "VALIDATION",
    severity: "low",
    message: "This idempotency key is already associated with a different request.",
    resolution: "Retry using a new idempotency key for the changed request."
  },
  PERMISSION_DENIED: {
    code: "PERMISSION_DENIED",
    status: 403,
    category: "AUTH",
    severity: "medium",
    message: "You don't have permission to perform this action.",
    resolution: "Contact your workspace administrator if you need access."
  },
  NETWORK_ERROR: {
    code: "NETWORK_ERROR",
    status: 502,
    category: "NETWORK",
    severity: "medium",
    message: "A network error occurred while communicating with an external service.",
    resolution: "Retry the operation in a moment."
  },
  FILE_UPLOAD_FAILED: {
    code: "FILE_UPLOAD_FAILED",
    status: 400,
    category: "MEDIA",
    severity: "low",
    message: "Your file could not be uploaded. Check its format and size.",
    resolution: "Ensure the file meets format and size requirements and retry."
  },
  EXTERNAL_API_ERROR: {
    code: "EXTERNAL_API_ERROR",
    status: 502,
    category: "NETWORK",
    severity: "medium",
    message: "An external service returned an error while processing your request.",
    resolution: "Retry the operation. If it persists, check external provider status."
  },
  UNKNOWN_INTERNAL_ERROR: {
    code: "UNKNOWN_INTERNAL_ERROR",
    status: 500,
    category: "INTERNAL",
    severity: "high",
    message: "We couldn't complete your request due to an unexpected error. Please try again. If the problem persists, contact support using the reference ID below.",
    resolution: "Retry the operation or share the reference ID with support."
  },
  INTERNAL_ERROR: {
    code: "INTERNAL_ERROR",
    status: 500,
    category: "INTERNAL",
    severity: "high",
    message: "AdPilot encountered an unexpected error. Our team can investigate using the reference ID.",
    resolution: "Retry the operation or share the reference ID with support."
  }
};
