# YouTube Automation Studio — Backend version (Vercel, $0)

Visitors open the link, type a topic, press Generate — **no API key, no sign-up, no friction**.
Your Gemini key stays secret on the server. It is never in the code, never in the browser, never in GitHub.

Everything here is **$0 only**:
- **Vercel Hobby** — free tier, no card required.
- **Gemini free tier** — `gemini-3.5-flash-lite` (with fallback to `gemini-3.1-flash-lite`, then `gemini-3.8-flash`, on a 404), no card required.
- No database, no auth service, no paid add-ons, no extra npm packages.

## What is in this folder

| File | What it does |
|---|---|
| `public/index.html` | The whole site: 8 experts, pipeline, upload checklist, EN/ES/UR, thumbnail mock-up. No key input anywhere. Calls `POST /api/generate` and `POST /api/image`. |
| `api/generate.js` | Vercel Serverless Function. Holds the 8 expert rulebooks, calls Gemini with the server key, and returns the text. Rate-limits visitors to protect the free quota (5/day per visitor, 10 attempts/hour, 400/day global cap). |
| `api/image.js` | Vercel Serverless Function. Thumbnail images: calls Cloudflare Workers AI (FLUX.1 schnell, free tier, no card) with the server token, checks the status before returning anything, falls back to Openverse stock photos, then to flat colour. Rate limit 3 images/visitor/day, 150/day global. |
| `api/niches.js` | Niche rulebooks: 11 niches (General, Crime/Scam, legit Finance, Cooking, Fitness, Tech, Gaming, Education, Business, History, Travel) plus Custom. Each holds tone, trigger set, title format, thumbnail rule, script structure, visual style, and 2-3 examples. The server composes each expert prompt as universal layer + niche rulebook. |
| `vercel.json` | Minimal Vercel config. |
| `package.json` | Minimal, zero dependencies. |
| `.gitignore` | Blocks `.env`, `.env.local`, `node_modules`, `.vercel` from ever being committed. |

## How it works (in plain words)

1. A visitor types a topic and picks an expert.
2. Their browser sends only the topic to `/api/generate` on your server.
3. The server adds the expert's rulebook plus the niche rulebook for the visitor's niche (e.g. Script Writer: chapters from 00:00, scene prompts in the niche's visual style; Thumbnail Artist: max 3 elements, text rule from the niche — dish hero for cooking, product hero for tech, face + amount only for crime/scam) and sends it to Gemini.
4. Gemini writes fresh output for that exact topic. The server sends the text back. The key never leaves the server.

**Rate limit (protects your free quota):** 5 successful generations per visitor per day, max 10 attempts per hour, plus a global cap of 400 successful generations per day across all visitors (under Gemini's 500 requests/day free-tier cap). Only successful Gemini calls count against the daily 5; failed calls do not burn one. If a visitor hits a limit, they see a friendly message and the page falls back to its built-in template version. By default the limit is in-memory, so it resets when Vercel cold-starts a new function — fine for a small beta, not for a 20k share. For a persistent limit, see "Optional: persistent rate limiting with Upstash" below.

## Deploy — step by step (about 15 minutes)

### Step 1 — Get your free Gemini key (you already have one — reuse it)
1. Go to Google AI Studio (aistudio.google.com), sign in with Google.
2. Click **Get API key → Create API key** (name: `Gemini API Key`, project: `Default Gemini Project`).
3. Copy the key and keep it private, like a password. **Do NOT paste it in chat, in a file, or in GitHub.** You will paste it only once, inside the Vercel dashboard in Step 4.

### Step 2 — Create a free Vercel account
1. Go to vercel.com and click **Sign Up**.
2. Choose **Continue with GitHub** and sign in as **Ali-Quli**. This is free — Vercel Hobby asks for no card.
3. If Vercel asks to install its GitHub app, allow it for the repo you create in Step 3.

### Step 3 — Push these files to a new GitHub repo
1. On GitHub (github.com/Ali-Quli), click **+ → New repository**.
2. Repository name: `youtube-automation-studio-app` (keep it different from the demo repo `youtube-automation-studio-demo`).
3. Choose **Public**, tick **Add a README file** if you like, **License: None**, **.gitignore: None** (this project already has its own `.gitignore`).
4. Click **Create repository**.
5. Upload these files: click **Add file → Upload files** and drag in `public/`, `api/`, `vercel.json`, `package.json`, `.gitignore`, and this `README.md`. Click **Commit changes**.
6. Check the repo contains `api/generate.js` and `public/index.html` at the top level — not inside an extra folder. If they are inside a folder, Vercel will not find them.

### Step 4 — Import the project in Vercel
1. In Vercel, click **Add New → Project**.
2. Pick the repo `youtube-automation-studio-app` and click **Import**.
3. Leave Framework Preset as **Other** (there is no build step — the site is static HTML + one function).
4. **Before you click Deploy, add the secret key:**
   - Open **Environment Variables**.
   - Name: `GEMINI_API_KEY`
   - Value: paste your free Gemini key from Step 1.
   - Click **Add**. The key is stored encrypted by Vercel and is never shown in the code or the site.
5. Click **Deploy**. Wait 1–2 minutes.

### Step 5 — Test it
1. Open your new link — it will look like `https://youtube-automation-studio-app.vercel.app`.
2. Type your own topic (the topic field starts empty — there is no default), pick a niche, pick **Script Writer**, press **Generate with AI**.
3. You should see fresh Gemini output in 10–30 seconds, labelled "Written by Gemini for: ...".
4. Try **Thumbnail Artist** (check the 1280×720 mock-up draws a real image) and **Title & Hook Smith**.
5. If you see the template version instead, check Step 4: the most common cause is the environment variable name being wrong — it must be exactly `GEMINI_API_KEY`. After fixing it, go to **Deployments → … → Redeploy**.

### Step 4b — Thumbnail images: add Cloudflare FLUX (free, no card)

Without this step, thumbnails fall back to the flat-colour layout (and to an Openverse stock photo when one is found). With it, visitors get a real AI image, 3 per visitor per day.

1. Go to dash.cloudflare.com and sign up free with an email address. **No card is needed.** The free plan includes 10,000 Workers AI neurons per day, resetting at 00:00 UTC. At about 57 neurons per FLUX image, that is about 173 images per day. When the neurons run out, requests fail with an error — there is no overage charge on the free plan.
2. In the Cloudflare dashboard, open **Workers AI** (left sidebar, under AI), then **Use REST API** → **Create a Workers AI API Token** → **Create API Token**. Copy the token.
3. Copy your **Account ID**: it is shown in the dashboard URL and on the Workers AI page (a long hex string).
4. In Vercel, open your project → **Settings → Environment Variables** and add both, for Production (and Preview if you use it):
   - Name: `CLOUDFLARE_ACCOUNT_ID` — Value: your Account ID
   - Name: `CLOUDFLARE_API_TOKEN` — Value: your Workers AI API token
   Do NOT put them in any file or in GitHub.
5. Redeploy (Deployments → … → Redeploy).
6. Test it: open the site, pick **Thumbnail Artist**, topic **Aromatic Biryani**, niche **Cooking**, press Generate, then wait a few seconds. A real Biryani plate photo should appear behind the text. Press **Regenerate image** once — it should give a different image and say "2 images left today". A third Regenerate uses the last one; a fourth is blocked with a clear message.

**How the image limit works:** 3 images per visitor per day, counted on attempt, so Regenerate counts. Global cap 150 Cloudflare images per day in the code, leaving headroom under the ~173/day free allowance. If Cloudflare is out of quota or not configured, the server tries an Openverse stock photo (no key), and if that also fails it draws the flat-colour layout with a note — never an error image. Pollinations was removed on 2026-12-06 because it returned its 402 limit message baked into the image itself. Gemini image generation is NOT used: it has no free tier ($0.0336/image, billing required) and is parked as a paid feature.

### Step 6 — Share it
Share the `*.vercel.app` link. Visitors need nothing — no key, no account.

## Free limits — what to expect

- **Vercel Hobby (free):** 100 GB bandwidth/month, 100 serverless invocations/day on the free tier as published by Vercel (limits change — check your Vercel dashboard). Plenty for sharing with a small audience, not for thousands of users a day.
- **Gemini free tier:** free use of `gemini-3.5-flash-lite` (fallbacks: `gemini-3.1-flash-lite`, then `gemini-3.8-flash`) with per-project caps shown in AI Studio. When the quota runs out, visitors get a friendly "quota used up" message and the template version — the site never shows a raw error page.
- **Cloudflare Workers AI free tier (thumbnail images):** 10,000 neurons/day, no card, about 173 FLUX images/day. The code caps it at 150/day globally and 3 images/visitor/day. When the neurons run out, thumbnails fall back to Openverse stock, then to flat colour.
- **Gemini image generation is NOT used:** no free tier, $0.0336/image, billing required. Parked as a paid feature.
- **If traffic grows:** first, lower the daily limit in `api/generate.js` (change `5` to a smaller number). Later, either add a paid Gemini tier (you pay only for what is used) or switch heavy users to BYOK. Do not put a key in public code to work around a limit.

## Optional: persistent rate limiting with Upstash (free, no card)

The default in-memory rate limit resets when Vercel cold-starts, so one
visitor could get a fresh 5/day on a new function instance. Before sharing
with a large community, switch the daily counts to Upstash Redis (free tier,
no card). Vercel KV is sunset — do not use it.

1. Go to upstash.com, sign up free, create a **Redis** database (any region close to your Vercel region is fine).
2. In the Upstash dashboard, open your database and copy the **REST URL** (`UPSTASH_REDIS_REST_URL`, looks like `https://...upstash.io`) and the **REST TOKEN** (`UPSTASH_REDIS_REST_TOKEN`).
3. In Vercel, open your project → **Settings → Environment Variables** and add both values, for Production (and Preview if you use it). Do NOT put them in any file or in GitHub.
4. Redeploy (Deployments → … → Redeploy). The function reads the two variables at start-up; if both are present it uses Upstash for the per-IP daily count and the global daily count (plain REST calls, no npm package). If either is missing, it falls back to in-memory and the response header `x-rate-limit-store` says `memory` instead of `upstash`.
5. Test it: generate once, then check in the Upstash dashboard (Data Browser) for keys named `yas:global:<date>` and `yas:ip:<date>:<ip>` — they expire after 24 hours by themselves.

Hourly attempts (10/hour) stay in-memory even with Upstash. The global cap (400/day) and per-IP cap (5/day) are the values protected by Upstash.

## Custom domain later (free on Vercel)

When you buy a domain (~$11/year, you buy it yourself — I never buy domains):
1. In Vercel, open your project → **Settings → Domains**, add your domain.
2. At your domain registrar, add the DNS records Vercel shows you (an A record and/or CNAME).
3. Vercel gives you free HTTPS automatically. Your `vercel.app` link keeps working too.

## Troubleshooting

| Problem | Fix |
|---|---|
| Template version shows, not Gemini | `GEMINI_API_KEY` missing or misspelled in Vercel → Environment Variables. Redeploy after fixing. |
| "Server AI key was rejected (400/403)" | The key is wrong or was revoked. Create a fresh key in AI Studio and replace it in Vercel. |
| "Daily limit reached" | You or a visitor hit 5/day. Wait until tomorrow, or lower/raise the limit in `api/generate.js`. |
| "Quota used up" from Gemini (429) | Free Gemini quota for the day is used. Wait, or use the template version. |
| Thumbnail shows flat colour, no image | Cloudflare not configured (add `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`, Step 4b), or the free image quota is used up, or Openverse found no photo. The flat layout is the honest fallback, not a bug. |
| "You have used your 3 thumbnail images for today" | Image limit reached (3/day per visitor, Regenerate counts). Wait until tomorrow. |
| 404 on the site | Files are in a subfolder in the repo, or `public/index.html` is missing. Move them to the repo root. |
| Vercel says "No framework detected" | That is fine — choose **Other** and Deploy. |

## Security checklist (do this, do not skip it)

- [ ] No API key is in any file in this repo. Search the repo for the key — there should be zero matches.
- [ ] `.env` is in `.gitignore` and you never commit one.
- [ ] The key is only in Vercel → Settings → Environment Variables.
- [ ] The repo is public but contains no secrets — anyone can read the code safely.
