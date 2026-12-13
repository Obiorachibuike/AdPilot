# Provider Configuration Inventory & Verification Checklist

This is an inventory of adapter configuration names and prerequisites, not a certification of live provider availability, commercial licensing, API-contract compatibility, or platform approval. Before enabling a production integration, verify its current official documentation, account eligibility, scopes, review requirements, provider terms, and contract behavior with the actual credentials. Automated tests use local or explicit sandbox adapters.

AdPilot strictly separates **Organic Social Publishing (`SocialPublishingProvider`)** from **Paid Advertising Management (`AdvertisingProvider`)** because real-world platforms enforce distinct OAuth scopes, endpoints, and account hierarchies for organic posts vs. paid media spend.

The source contains a PKCE helper, but the current social and paid-ad `connect` methods do not initiate a live OAuth flow, and there are no matching server-side callback/token-exchange routes. Live account linking is unavailable in this checkout; the callback paths previously declared by adapters must not be treated as working production endpoints. Persisted provider credentials use **AES-256-GCM** with `ENCRYPTION_KEY`.

---

## 1. AI Providers Setup (`Agnes AI` Primary + Optional Fallbacks)

AI provider adapters can be configured via environment variables in `.env` or via **`/admin` → Configure AI Provider & Encrypted Key** where supported. Configuration values below are not evidence that the named provider is currently available, commercially licensed for your use, or contract-compatible; verify provider documentation and terms before enabling a live integration. Runtime administration does not guarantee a code deploy is unnecessary if the adapter or model contract changes:

1. **Agnes AI (Primary Orchestrator)**
   - Env: `AGNES_AI_API_URL="https://api.agnes-ai.com/v1"`, `AGNES_AI_API_KEY="..."` (these are the names read by the current application).
   - Default Role: Primary copywriting, campaign strategy, platform adaptation, marketing assistant, and optimization analysis.
2. **OpenAI (Optional Fallback / Specialized Provider)**
   - Env names read by the current source: `OPENAI_API_URL="https://api.openai.com/v1"`, `OPENAI_API_KEY="..."`
3. **Hugging Face Inference (Optional Specialized Provider)**
   - Env names read by the current source: `HUGGINGFACE_API_URL="https://api-inference.huggingface.co/models"`, `HUGGINGFACE_API_KEY="..."`

---

## 2. Organic Social Adapter Inventory (Live OAuth Unavailable)

The prior social adapter pointed to `/api/platforms/oauth/callback`, but no handler exists at that route. The API now fails closed for live account linking with `OAUTH_CALLBACK_UNAVAILABLE`; do not register this URI as a working production integration. Build and verify the server-side callback, state/PKCE validation, code exchange, and token persistence before enabling live OAuth.

| Platform | Adapter Credential Names | Scope values in source to verify against current official docs |
| :--- | :--- | :--- |
| **Facebook Pages** | `META_APP_ID`, `META_APP_SECRET` | `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`. Personal Facebook profiles are not supported by Meta's Graph API for automated publishing. |
| **Instagram Professional** | `META_APP_ID`, `META_APP_SECRET` | `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`. Requires an Instagram Business or Creator account linked to a Facebook Page; media (image/video) is mandatory. |
| **TikTok** | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | `user.info.basic`, `video.upload`, `video.publish`. Direct Post API requires app review approval. |
| **YouTube** | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `https://www.googleapis.com/auth/youtube.upload`, `youtube.readonly`. Supports Shorts (`<=60s` vertical) and long-form videos. |
| **LinkedIn** | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | `openid`, `profile`, `w_member_social`, `w_organization_social`, `r_organization_social`. |
| **X (Twitter)** | `X_CLIENT_ID`, `X_CLIENT_SECRET` | `tweet.read`, `tweet.write`, `users.read`, `media.write`, `offline.access`. |
| **Pinterest** | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` | `boards:read`, `pins:read`, `pins:write`, `user_accounts:read`. Requires destination board + visual media. |
| **Snapchat** | `SNAPCHAT_CLIENT_ID`, `SNAPCHAT_CLIENT_SECRET` | `snapchat-profile-api`, `snapchat-marketing-api`. |
| **WhatsApp Business** | `META_APP_ID`, `META_APP_SECRET` | `whatsapp_business_management`, `whatsapp_business_messaging`. Outbound promotional messages outside the 24-hour customer window require Meta-approved template messages. |
| **Messenger** | `META_APP_ID`, `META_APP_SECRET` | `pages_messaging`, `pages_manage_metadata`. Subject to Meta's 24-hour standard messaging policy. |

---

## 3. Paid Advertising API Adapter Inventory (`AdvertisingProvider`)

The prior paid-ad adapter pointed to `/api/platforms/ads/callback`, but there is no matching route or token-exchange implementation. The API fails closed for live account linking with `OAUTH_CALLBACK_UNAVAILABLE`; this table does not mean any paid-ad connection is operational.

| Platform | Adapter Credential Names | Scope / access notes to verify against current official docs |
| :--- | :--- | :--- |
| **Meta Ads** (Facebook, Instagram, Messenger, WhatsApp Click-to-Message) | `META_APP_ID`, `META_APP_SECRET` | `ads_management`, `ads_read`, `business_management`. |
| **TikTok Ads** | `TIKTOK_ADS_APP_ID`, `TIKTOK_ADS_SECRET` | TikTok Marketing API advertiser account access. |
| **Google Ads & YouTube Ads** | `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Requires approved Google Ads Developer Token + customer ID. |
| **LinkedIn Campaign Manager** | `LINKEDIN_ADS_CLIENT_ID`, `LINKEDIN_ADS_CLIENT_SECRET` | `rw_ads`, `r_ads_reporting`. |
| **X Ads** | `X_ADS_CONSUMER_KEY`, `X_ADS_CONSUMER_SECRET` | Requires allowlisted X Ads API application. |
| **Pinterest Ads** | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` | `ads:read`, `ads:write`. |
| **Snapchat Ads** | `SNAPCHAT_CLIENT_ID`, `SNAPCHAT_CLIENT_SECRET` | `snapchat-marketing-api`. |
