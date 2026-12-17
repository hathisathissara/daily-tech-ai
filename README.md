# Daily Tech AI

Daily Tech AI is a private, AI-powered content automation console for a technology-focused Facebook Page. It researches/generates tech posts with Google Gemini, creates a daily image with Cloudflare Workers AI, stores assets in Cloudinary, and can automatically publish the scheduled post to a connected Facebook Page.

The app is built as a single-admin dashboard (Next.js App Router) with MongoDB-backed content, settings, logs, and job tracking.

## Features

- **Admin authentication**
  - One-time admin setup (`/setup`) and secure login (`/login`)
  - JWT session cookie with protected dashboard/API routes
- **AI content generation (Gemini)**
  - Generates tech post payloads (title, topic, category, caption, hashtags, image prompt)
  - Optional web-research grounding with Google Search tool
  - Prevents topic repetition using recent posts/topics history
  - Manual generation from the dashboard and caption regeneration
- **Daily image generation (Cloudflare Workers AI)**
  - Generates one daily 4:5 tech image (with retry/backoff)
  - Uploads images to Cloudinary and reuses the same day's image when appropriate
  - Daily lock/record tracking to avoid duplicate generation
- **Facebook Page publishing**
  - Connect a Facebook Page via OAuth or secure manual token verification
  - Stores Page access token encrypted in the database
  - Publishes photo posts to Facebook (Graph API)
  - Test/disconnect connection, reconcile timed-out publishes, retry recovery flow
- **Automation & scheduling**
  - Daily generation and publishing jobs (Asia/Colombo workflow)
  - Manual "run publish job now" action
  - Automation settings (enable/disable, times/timezone/retry limit)
  - Job history/status tracking and activity logs
- **Operations dashboard**
  - Overview stats (total, scheduled, failed, published, today's posts)
  - Service health (AI/Facebook/automation)
  - Today's image status and recent activity
  - Content manager, calendar, published posts, topics, analytics, and logs pages

## Tech Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **UI:** Tailwind CSS 4, shadcn/ui + Base UI primitives, Lucide icons
- **Database:** MongoDB + Mongoose
- **AI:** Google Gemini (`@google/genai`) for text/research, Cloudflare Workers AI for image generation
- **Media/Storage:** Cloudinary (image upload/transform)
- **Social:** Facebook Graph API (Page connection + photo publishing)
- **Auth/Security:** `bcryptjs`, `jose` (JWT), AES-GCM token encryption (`crypto`)
- **Validation/Utilities:** Zod, custom job/activity services

## Project Structure (high level)

```text
src/
  app/
    (dashboard)/        # Protected admin pages (dashboard, content, automation, etc.)
    api/                # Route handlers (auth, content, facebook, automation, cron)
    login/ setup/       # Auth entry pages
  components/           # UI, layout, dashboard components
  lib/                  # Gemini, Facebook, jobs, image, db, auth, crypto helpers
  models/               # Mongoose models (Post, Automation, User, etc.)
  types/                # Shared dashboard types
vercel.json             # Vercel cron schedule for automation endpoints
```

## How It Works (Automation Flow)

1. **Generate job** (`/api/automation/generate`)
   - Creates today's AI-generated post (or reuses existing scheduled post for the day)
   - Ensures a single daily image exists (Cloudflare Workers AI -> Cloudinary)
   - Schedules the post for the configured daily publish time (Asia/Colombo)
2. **Publish job** (`/api/automation/publish`)
   - Finds the due scheduled post and publishes it to the connected Facebook Page
   - Uses guards/reconciliation to reduce duplicate publishing risk
3. **Recovery job** (`/api/automation/recovery`)
   - Reconciles stuck "Publishing" posts and retries failed posts within retry limits

The dashboard also supports manual generation, manual publish, and manual "run publish job now".

## Prerequisites

- Node.js 20+ (recommended)
- npm (or pnpm/yarn/bun)
- MongoDB database (local or Atlas)
- Google Gemini API key
- Cloudflare account + Workers AI access (for image generation)
- Cloudinary account (for image hosting)
- Facebook App + Facebook Page (for publishing)

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env.local` file in the project root:

```env
# App / Database
MONGODB_URI=mongodb+srv://...

# Auth / Security
JWT_SECRET=replace_with_a_long_random_secret
ENCRYPTION_KEY=replace_with_a_long_random_secret

# Gemini (text generation / research)
GEMINI_API_KEY=your_gemini_api_key

# Cloudflare Workers AI (daily image generation)
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
# Optional (defaults are used in code if omitted)
CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-1-schnell

# Cloudinary (image storage)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

# Facebook (OAuth / publishing)
FACEBOOK_APP_ID=your_facebook_app_id
FACEBOOK_APP_SECRET=your_facebook_app_secret
FACEBOOK_REDIRECT_URI=http://localhost:3000/api/facebook/callback

# Cron protection (for automated job endpoints)
CRON_SECRET=replace_with_a_long_random_secret
```

> Notes:
> - `JWT_SECRET` and `ENCRYPTION_KEY` should be strong random values.
> - `CRON_SECRET` is required for secure cron execution of automation endpoints.
> - Facebook OAuth variables are required for the OAuth connect flow. The app also supports a secure manual Page token setup in the Facebook Integration page.

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Create the admin account

- Visit `/setup` on first run to create the admin user.
- After setup, sign in at `/login`.

### 5. Configure integrations in the dashboard

1. **AI Settings**: set text/image model preferences, tone, caption length, hashtags, and research toggle.
2. **Facebook Integration**: connect a Page (OAuth) or verify/save a Page token securely.
3. **Automation**: enable automation and review schedule/retry settings.
4. **AI Content**: generate a post manually to test the full flow.

## Scripts

```bash
npm run dev     # Start Next.js dev server
npm run build   # Build for production
npm run start   # Start production server
npm run lint    # Run ESLint
```

## Cron Jobs (Vercel)

`vercel.json` schedules the automation endpoints (UTC):

- `30 1 * * *` -> `/api/automation/generate`
- `30 2 * * *` -> `/api/automation/publish`
- `45 2 * * *` -> `/api/automation/recovery`

These endpoints expect an `Authorization: Bearer <CRON_SECRET>` header when triggered as cron jobs.

## Important Notes

- This project is designed for a **single-admin/private workflow** (not a multi-tenant SaaS).
- Facebook publishing uses the **Page photo publishing** flow and requires a valid Page token/permissions.
- Image generation is limited to a **single daily image** per day (with lock/reuse logic).
- The app stores sensitive Facebook tokens encrypted at rest (AES-256-GCM derived key).
- Some automation timing labels in the UI are Asia/Colombo-focused; verify schedules/timezone settings for your deployment needs.

## Deployment

Deploy like a standard Next.js app (Vercel recommended for cron support). Configure all environment variables in your hosting platform and ensure MongoDB, Cloudinary, Gemini, Cloudflare, and Facebook credentials are set before enabling automation.
