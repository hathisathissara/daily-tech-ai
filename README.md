# Daily Tech AI - Facebook Automation

Daily Tech AI is a private, AI-powered content automation console for a technology-focused Facebook Page. It generates tech posts with **TokenRouter** as the primary OpenAI-compatible text provider (`https://api.tokenrouter.com/v1/chat/completions`) and **OpenRouter** as a fallback-only provider (`https://openrouter.ai/api/v1/chat/completions`). It creates daily images with Cloudflare Workers AI, optimizes and stores images in Cloudinary, and publishes to Facebook via the Graph API.

## Features

- **Dashboard** with stats, active/fallback AI provider status, actual returned model, key-expiry warnings, recent posts, performance chart, and logs
- **Admin authentication** with JWT (HttpOnly cookie) and bcrypt password hashing
- **Automated tech content generation**
  - **TokenRouter primary** is always attempted first (`POST /chat/completions`) with env fallback `TOKENROUTER_API_KEY`
  - **OpenRouter fallback** is attempted only when TokenRouter fails (expiry/auth, IP allowlist/403, rate limit/429, quota/balance, 5xx, timeout/network, empty/unusable response, invalid generation). The next generation tries TokenRouter first again.
  - Default primary model: `deepseek/deepseek-v4.1-flash-1214-free`; default fallback: `openrouter/free`
  - Free-model policy: only explicitly free model IDs are allowed unless an administrator enables paid text models
  - Structured JSON output (title, topic, category, caption, hashtags, image prompt)
  - Records the actual provider and returned model ID, fallback activation, primary failure reason, status, and duration in generation logs/activity logs
  - Returns a clear combined error when both providers fail
- **AI Settings dashboard (TokenRouter primary + OpenRouter fallback)**
  - Separate API key sections with status, masked key, creation date, expiry date/remaining days (Asia/Colombo), last connection test, IP allowlist notice, and **Test Connection**
  - **Update API Key** validates the new key against the provider before saving it encrypted in MongoDB; a failed validation never overwrites the working key
  - Expiry lifecycle reminders: 30-day/configured dates with warnings at 7 days, 3 days, 1 day, and expired; duplicate-safe alerts via the activity log
  - Provider keys are encrypted with AES-256-GCM using dedicated `TOKEN_ENCRYPTION_KEY`; environment variables remain a secure fallback
  - Model policy controls (free models only by default) and primary/fallback model selection
  - Writing tone, caption length, hashtag count, image size/style controls
  - Usage and error history table
- **Post management** (list, view, edit, delete, regenerate caption, publish, schedule)
- **Facebook Page publishing** via Graph API
  - Photo post when image exists
  - Feed post fallback when no image
- **Cloudflare Workers AI image generation** with Sharp WebP optimization + headline overlay
- **Cloudinary WebP optimization** and storage
- **Special Date Auto Posting** (generate 3 days ahead; publish at 00:00 Asia/Colombo)
- **Automation controls** (enable/disable, schedule time, timezone, categories)
- **Vercel Cron** endpoints for scheduled generation and publishing (idempotent daily job)
- **Activity logs** for generation, publishing, key expiration warnings, and failures

## Tech Stack

- **Frontend:** Next.js App Router, React, Tailwind CSS (v4), Recharts, Lucide
- **Backend:** Next.js Route Handlers
- **DB:** MongoDB (Mongoose)
- **AI:** TokenRouter (primary text), OpenRouter (fallback text), Cloudflare Workers AI (images)
- **Storage/CDN:** Cloudinary
- **Publishing:** Facebook Graph API

## Project Structure

```text
src/
  app/
    (dashboard)/          # Protected admin pages
    api/                  # Route handlers (auth, content, posts, ai-settings, automation, logs, cron, fb, health)
    login/                # Admin login
  components/             # UI, layout, dashboard widgets
  lib/                    # DB, auth, TokenRouter/OpenRouter AI, image gen, cloudinary, facebook, cron helpers
  models/                 # Mongoose models (including encrypted ProviderKey + ProviderKeyAlert)
  types/                  # Shared TS types
```

## Prerequisites

- Node.js 18+ (20+ recommended)
- MongoDB Atlas (or local MongoDB)
- TokenRouter API key (`TOKENROUTER_API_KEY` or encrypted key saved in AI Settings)
- OpenRouter API key for fallback (`OPENROUTER_API_KEY` or encrypted key saved in AI Settings)
- Dedicated `TOKEN_ENCRYPTION_KEY` for encrypting provider keys in MongoDB
- Cloudflare account + Workers AI token
- Cloudinary account
- Facebook Developer App + Facebook Page (for publishing)

## 1) Install

```bash
npm install
```

## 2) Configure Environment Variables

Create `.env.local` (or `.env`) in the project root.

```env
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NODE_ENV=development

# MongoDB
MONGODB_URI=your_mongodb_connection_string

# Auth (change in production)
JWT_SECRET=replace_with_a_long_random_secret
ADMIN_EMAIL=admin@dailytechai.com
ADMIN_PASSWORD=replace_with_a_strong_password

# Facebook Page token encryption (existing)
ENCRYPTION_KEY=replace_with_a_long_random_secret

# Dedicated AES-256-GCM key for AI provider API keys stored in MongoDB
# (separate from ENCRYPTION_KEY; min 16 chars, use a long random secret)
TOKEN_ENCRYPTION_KEY=replace_with_a_random_32_char_string

# TokenRouter AI (primary text generation)
# Keys saved in AI Settings are encrypted in MongoDB and take precedence;
# these environment variables are the secure fallback.
TOKENROUTER_API_KEY=your_tokenrouter_api_key
# Default free model (explicit; never auto-switched to paid models)
TOKENROUTER_MODEL=deepseek/deepseek-v4.1-flash-1214-free

# OpenRouter AI (fallback only; attempted only when TokenRouter fails)
OPENROUTER_API_KEY=your_openrouter_api_key
# Default free fallback router (explicitly free; paid models require admin opt-in)
OPENROUTER_MODEL=openrouter/free

# Cloudflare Workers AI (image generation)
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-2-klein-4b

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

# Facebook Graph API
FACEBOOK_APP_ID=your_facebook_app_id
FACEBOOK_APP_SECRET=your_facebook_app_secret
FACEBOOK_GRAPH_API_VERSION=v24.0
FACEBOOK_OAUTH_SCOPES=pages_show_list,pages_read_engagement,pages_manage_posts
# Optional (used for local OAuth redirect fallback)
FACEBOOK_REDIRECT_URI=http://localhost:3000/api/facebook/callback

# Cron security (Vercel Cron)
CRON_SECRET=replace_with_a_random_cron_secret
```

Notes:
- `MONGODB_URI` is required. The app now fails clearly if it is missing.
- Provider API keys can be managed in **AI Settings** (stored encrypted in MongoDB) or supplied through `TOKENROUTER_API_KEY` and `OPENROUTER_API_KEY` as a secure fallback. Stored keys take precedence when present and decryptable.
- `TOKEN_ENCRYPTION_KEY` is dedicated to AI provider key encryption; `ENCRYPTION_KEY` continues to protect Facebook Page tokens.
- `TOKENROUTER_MODEL` and `OPENROUTER_MODEL` are optional; defaults are explicitly free models.
- If `ADMIN_PASSWORD` is not set, the app falls back to a local default only for development convenience. Set a real password in production.
- Keep secrets out of git. API keys are never returned in full by the API, written to logs, or stored in browser storage.

## 3) Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## 4) Login

Use:

- Email: `ADMIN_EMAIL`
- Password: `ADMIN_PASSWORD`

## 5) Connect Facebook Page

1. Create a Meta app and configure Facebook Login.
2. Add the OAuth redirect URI:
   - Local: `http://localhost:3000/api/facebook/callback`
   - Production: `https://YOUR_DOMAIN/api/facebook/callback`
3. In the app dashboard, go to **Facebook Connection** and click **Connect Facebook Page**.
4. Authorize the Page and save the connection.

The Page access token is encrypted before being stored in MongoDB.

## 6) Generate and Publish

1. **AI Settings**: confirm the TokenRouter primary model (default `deepseek/deepseek-v4.1-flash-1214-free`) and OpenRouter fallback model (default `openrouter/free`), test/update provider keys, set optional expiry reminders, and configure tone/image settings.
2. **Create Post**: generate a post; TokenRouter is always tried first and OpenRouter is used only if TokenRouter fails.
3. **Posts**: review/edit, then **Publish Now** or schedule.
4. **Automation**: enable daily generation/publishing (default times use Asia/Colombo).
5. **Special Dates**: add birthdays/occasions; the app auto-generates 3 days ahead and publishes at 00:00 Asia/Colombo.

## Text Provider Notes

### TokenRouter (primary)
- Base URL: `https://api.tokenrouter.com/v1`
- Endpoint: `POST /chat/completions` (OpenAI-compatible)
- Auth: `Authorization: Bearer <TOKENROUTER_API_KEY>` or the encrypted key saved in AI Settings
- Default model: `deepseek/deepseek-v4.1-flash-1214-free`
- The app reads the actual `model` returned by TokenRouter and stores it separately from the requested model.

### OpenRouter (fallback only)
- Base URL: `https://openrouter.ai/api/v1`
- Endpoint: `POST /chat/completions` (OpenAI-compatible)
- Auth: `Authorization: Bearer <OPENROUTER_API_KEY>` or the encrypted key saved in AI Settings
- Default model: `openrouter/free` (explicitly free fallback router)
- Used only after a classified TokenRouter failure (auth/expiry, IP allowlist/403, 429 rate limit, quota/insufficient balance, 5xx, timeout/network, empty/unusable response, or invalid generation). The next generation retries TokenRouter first.
- Bounded retries apply only to retryable TokenRouter failures; permanent errors are not retried indefinitely.

### Shared behavior
- Free-model policy blocks paid model IDs unless an administrator explicitly enables paid text models in AI Settings.
- Errors (auth, rate limit/quota, invalid/unavailable model, empty response) are surfaced in the UI/logs; the app never silently switches to a paid model.
- If both providers fail, the error starts with `Both TokenRouter primary and OpenRouter fallback failed.` and includes both failure reasons.
- Provider API keys saved in AI Settings are encrypted at rest with AES-256-GCM using `TOKEN_ENCRYPTION_KEY`. New keys are validated against the provider before replacing an existing working key.
- Expiry dates/30-day reminders are stored in MongoDB and shown in Asia/Colombo time with 7/3/1-day and expired warnings. Rotating an API key does not renew TokenRouter IP Allowlist validity; manage the IP Allowlist in the TokenRouter Console.

## Cron Jobs (Vercel)

Configured in `vercel.json` (UTC schedules; app logic is timezone-aware):

- `/api/automation/generate` -> daily generation (TokenRouter primary / OpenRouter fallback + Cloudflare image + Cloudinary)
- `/api/automation/publish` -> publishes due scheduled posts
- `/api/automation/recovery` -> reconciles timed-out publishing attempts

For production cron security, set `CRON_SECRET` and configure Vercel to send:

```http
Authorization: Bearer <CRON_SECRET>
```

## Security Notes

- Passwords are hashed with bcrypt.
- JWT is stored in an HttpOnly cookie.
- Facebook Page tokens are encrypted at rest (AES-256-GCM) using `ENCRYPTION_KEY`.
- AI provider API keys are encrypted at rest (AES-256-GCM) using dedicated `TOKEN_ENCRYPTION_KEY`; only masked metadata is returned to the admin UI/API.
- Provider key updates are restricted to authenticated administrators and validate the replacement key before saving.
- Route handlers enforce admin authentication for protected operations.
- Cron routes require `CRON_SECRET` (or an authenticated admin session for manual triggering).

## Scripts

- `npm run dev` - start development server
- `npm run lint` - run ESLint
- `npm run build` - production build
- `npm run start` - start production server

## Deployment

Deploy like a standard Next.js app (Vercel recommended for cron support). Configure all environment variables (`MONGODB_URI`, `JWT_SECRET`, `ENCRYPTION_KEY`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `TOKENROUTER_API_KEY`, `TOKENROUTER_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, Cloudflare/Cloudinary/Facebook) in the hosting platform.

## License

Private project. All rights reserved.
