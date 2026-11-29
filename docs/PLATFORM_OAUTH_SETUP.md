# Platform OAuth, Paid Ads & AI Provider Setup Guide

AdPilot strictly separates **Organic Social Publishing (`SocialPublishingProvider`)** from **Paid Advertising Management (`AdvertisingProvider`)** because real-world platforms enforce distinct OAuth scopes, endpoints, and account hierarchies for organic posts vs. paid media spend.

All OAuth flows use **RFC 7636 PKCE (`S256`)** and signed `state` parameters, and all access/refresh tokens are encrypted at rest with **AES-256-GCM** (`ENCRYPTION_KEY`).

---

## 1. AI Providers Setup (`Agnes AI` Primary + Optional Fallbacks)

You can configure AI providers either via environment variables in `.env` OR dynamically at runtime in **`/admin` → Configure AI Provider & Encrypted Key** (no code deploy required):

1. **Agnes AI (Primary Orchestrator)**
   - Env: `AGNES_BASE_URL="https://api.agnes-ai.com/v1"`, `AGNES_API_KEY="..."`
   - Default Role: Primary copywriting, campaign strategy, platform adaptation, marketing assistant, and optimization analysis.
2. **OpenAI (Optional Fallback / Specialized Provider)**
   - Env: `OPENAI_BASE_URL="https://api.openai.com/v1"`, `OPENAI_API_KEY="..."`
3. **Hugging Face Inference (Optional Specialized Provider)**
   - Env: `HUGGINGFACE_BASE_URL="https://api-inference.huggingface.co/v1"`, `HUGGINGFACE_API_KEY="..."`

---

## 2. Organic Social Publishing OAuth Setup (`SocialPublishingProvider`)

Set Callback URL in each developer portal to:
`https://<your-domain>/dashboard/platforms`

| Platform | Required Environment Variables | Official Scopes & Honest Limitations |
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

## 3. Paid Advertising APIs Setup (`AdvertisingProvider`)

| Platform | Required Environment Variables | Notes |
| :--- | :--- | :--- |
| **Meta Ads** (Facebook, Instagram, Messenger, WhatsApp Click-to-Message) | `META_APP_ID`, `META_APP_SECRET` | `ads_management`, `ads_read`, `business_management`. |
| **TikTok Ads** | `TIKTOK_ADS_APP_ID`, `TIKTOK_ADS_SECRET` | TikTok Marketing API advertiser account access. |
| **Google Ads & YouTube Ads** | `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Requires approved Google Ads Developer Token + customer ID. |
| **LinkedIn Campaign Manager** | `LINKEDIN_ADS_CLIENT_ID`, `LINKEDIN_ADS_CLIENT_SECRET` | `rw_ads`, `r_ads_reporting`. |
| **X Ads** | `X_ADS_CONSUMER_KEY`, `X_ADS_CONSUMER_SECRET` | Requires allowlisted X Ads API application. |
| **Pinterest Ads** | `PINTEREST_APP_ID`, `PINTEREST_APP_SECRET` | `ads:read`, `ads:write`. |
| **Snapchat Ads** | `SNAPCHAT_CLIENT_ID`, `SNAPCHAT_CLIENT_SECRET` | `snapchat-marketing-api`. |
