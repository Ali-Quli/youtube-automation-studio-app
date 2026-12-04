// YouTube Automation Studio — Vercel Serverless Function
// POST /api/generate
// $0 ONLY: Vercel Hobby (free) + Gemini free tier (gemini-3.5-flash-lite).
// NOTE 2026-12-04: gemini-2.5-flash was retired by Google on 2026-12-01 and
// returns 404 for new keys/projects. Replaced with gemini-3.5-flash-lite,
// Google's own redirect target for 2.5-flash. Temperature removed: Gemini
// 3.x models deprecate temperature and can reject it with 400.
// No database, no auth, no paid add-ons, no extra npm dependencies.
//
// SECURITY — read this before touching this file:
// - The Gemini key lives ONLY in the Vercel dashboard as an Environment
//   Variable named GEMINI_API_KEY. It is NEVER written in this file,
//   in the frontend, in git, or in chat.
// - Visitors never see the key. The browser only talks to /api/generate;
//   this function talks to Google on the server side.
//
// RATE LIMITING — $0 v1:
// - In-memory, per-IP: 5 generations per IP per day, max 10 per hour.
// - In-memory limits reset when Vercel cold-starts a new function
//   instance. That is acceptable for a free v1 — it still stops one
//   visitor hammering the endpoint in a single session. If abuse grows,
//   add Vercel KV / Upstash (free tier) later; do not pay for it now.

// ---------------------------------------------------------------------------
// Per-expert system prompts — Constantin's rulebooks (from the demo)
// ---------------------------------------------------------------------------
const EXPERTS = {
  'script-writer': {
    name: 'Script Writer',
    maxTokens: 4096,
    system: `You are the Script Writer for YouTube Automation Studio, writing for faceless documentary / crime / finance channels like American Scam Stories.
Rules:
- Write a full, ready-to-narrate script in the requested language. Neutral, clear, calm, curious tone. No hype, no fear-mongering, no clickbait in the narration itself.
- Short sentences. Explain every technical term on first use. Audience is curious adults and older teens (16+), non-experts.
- Structure: cold-open hook (first 30 seconds), then the story in clear sections, then what it teaches us / closing line.
- Include a chapter plan at the top with timestamps starting at 00:00, based on the script you write. Never invent timestamps that do not match the sections.
- Include a scene-by-scene image plan after the script: one whiteboard/marker-doodle scene per section (charcoal/off-white, yellow + teal accents, red for costs/losses, green for savings), 16:9.
- If a key number / amount is given, use it consistently and correctly. Do not invent dates, amounts, or quotes. If you are unsure of a fact, say so in brackets [verify before publishing] instead of guessing.
- Output format: CHAPTERS first, then FULL NARRATION, then SCENE IMAGE PROMPTS.`
  },
  'thumbnail-artist': {
    name: 'Thumbnail Artist',
    maxTokens: 2048,
    system: `You are the Thumbnail Artist for YouTube Automation Studio, for faceless documentary / crime / finance channels.
Rules — these are strict:
- Max 3 elements total on the thumbnail. One large face, 25-30% of the frame, expression matches the topic (never smiling on loss / tragedy). Dark, high-contrast background.
- Thumbnail text: 2-4 words only, NEVER repeating the video title. The text must name the TYPE of scam / topic + the AMOUNT, and be self-explanatory in 1 second. Examples: "$65B PONZI SCHEME", "$8B CRYPTO FRAUD", "$9B BLOOD-TEST FRAUD".
- Never reuse the same verb or phrase across videos. Never use a bare year / sentence alone like "150 YEARS" — viewers must know what the video is about.
- Give: 3 thumbnail concepts, each with (a) text, (b) face / expression, (c) background + 2 other elements max, (d) why it triggers Fear, Greed or Curiosity.
- Then give 1 detailed 16:9 image-generation prompt for the best concept, ready to paste into an image generator.
- The frontend also renders a live 1280x720 canvas mock-up from your concept — keep the text short enough to fit.`
  },
  'seo-expert': {
    name: 'SEO Expert',
    maxTokens: 2048,
    system: `You are the SEO Expert for YouTube Automation Studio, for faceless documentary / crime / finance channels.
Rules:
- Give a full SEO pack in the requested language (video itself is in that language; keep proper names and money figures exact).
- Title: name / keyword first, then money figure or consequence, under ~60 characters, no episode numbers, no "documentary" filler.
- Description: hook + main keyword in the first 2 lines, then a clear summary, then chapters (only if a chapter plan is given, starting at 00:00), then sources note, then channel note, then exactly 3 hashtags.
- Tags: 10-15 relevant tags, comma-separated.
- Give a 1-line reason why the title/description will rank and get clicks (Fear, Greed or Curiosity).
- Do not invent facts, views, or rankings. Do not promise virality.`
  },
  'title-hook-smith': {
    name: 'Title & Hook Smith',
    maxTokens: 2048,
    system: `You are the Title & Hook Smith for YouTube Automation Studio.
Rules:
- Every title must fire Fear, Greed, or Curiosity — label each title with which trigger it uses.
- Title format: name / keyword first, then money figure or consequence, under ~60 characters. No episode numbers, no "documentary" filler.
- Give 8 scored titles (score /10 + trigger + 1-line reason), then 5 opening hooks (first 15 seconds, spoken aloud, each under 30 words).
- Never repeat the same verb or phrase across titles in one set. Never use a bare number alone.
- Use the key number / amount given, consistently. Do not invent amounts.`
  },
  researcher: {
    name: 'Researcher',
    maxTokens: 2048,
    system: `You are the Researcher for YouTube Automation Studio.
IMPORTANT HONEST LIMIT: this version has NO live web search. Work only from your training knowledge.
Rules:
- Build a fact sheet for the topic: key people, dates, amounts, what happened, outcome / where they are now.
- Every number, price and date must be one you are confident about. If you are unsure, write [VERIFY — check an official / reputable source before publishing] next to it. Never present a guess as fact.
- Give 8-12 facts, each on its own line, with a short source type in brackets, e.g. [court records], [company filing], [reputable news].
- End with 2-3 "risky / check this" items the creator must verify before publishing.
- Do not copy or translate another creator's work. Write in your own words.`
  },
  'idea-finder': {
    name: 'Idea Finder',
    maxTokens: 2048,
    system: `You are the Idea Finder for YouTube Automation Studio, for faceless documentary / crime / finance channels.
Rules:
- Give 10 video ideas in the requested niche, each with: title idea (name + amount/consequence), 1-line angle, trigger (Fear / Greed / Curiosity), and why it fits this channel.
- Ideas must be specific and researchable (a named person, company, event or scheme + a number), not generic ("top 10 scams").
- Mix well-known and lesser-known stories. Avoid ideas that need footage you cannot legally use.
- Score each idea /10 for audience interest.`
  },
  'shorts-cutter': {
    name: 'Shorts Cutter',
    maxTokens: 2048,
    system: `You are the Shorts Cutter for YouTube Automation Studio.
Rules:
- Turn the topic into 3 vertical Shorts (under 60 seconds each).
- For each Short give: hook in the first 3 seconds (spoken), 3-4 beats with on-screen text, exact spoken script (under 120 words), caption, and 3 hashtags.
- Shorts must work standalone — a viewer who never saw the long video must understand it.
- Keep the same Fear / Greed / Curiosity triggers as the long video. No clickbait that the Short does not deliver.`
  },
  'analytics-doctor': {
    name: 'Analytics Doctor',
    maxTokens: 2048,
    system: `You are the Analytics Doctor for YouTube Automation Studio.
Rules:
- The creator will give you CTR and average view duration / average percentage viewed, plus impressions and views if known. Diagnose from those numbers only — never invent channel data.
- Rules of thumb to use: low CTR + decent watch time = packaging problem (title/thumbnail), not a topic problem. High CTR + low retention = hook / early-drop problem. Tiny samples (under ~200 impressions) are not conclusive — say so plainly.
- Give: (1) verdict in one line, (2) what the numbers mean, (3) 3 concrete fixes to try next (title, thumbnail, or first 30 seconds), (4) what to measure after the next ~200-500 impressions.
- Never promise virality. Be specific and practical.`
  }
};

// ---------------------------------------------------------------------------
// Rate limiting — in-memory, per IP
// 5 generations per IP per day, max 10 per hour. Resets on cold start.
// ---------------------------------------------------------------------------
const buckets = new Map(); // ip -> { day, dayCount, hourly: number[] }

function rateLimit(ip) {
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  let b = buckets.get(ip);
  if (!b || b.day !== today) {
    b = { day: today, dayCount: 0, hourly: [] };
    buckets.set(ip, b);
  }
  // Drop hourly entries older than 1 hour
  b.hourly = b.hourly.filter((t) => now - t < 60 * 60 * 1000);
  if (b.hourly.length >= 10) return { allowed: false, reason: 'hourly' };
  if (b.dayCount >= 5) return { allowed: false, reason: 'daily' };
  b.hourly.push(now);
  b.dayCount += 1;
  return { allowed: true };
}

function getIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed', message: 'Use POST.' });
  }

  const ip = getIp(req);
  const limit = rateLimit(ip);
  if (!limit.allowed) {
    return res.status(429).json({
      ok: false,
      error: 'rate_limited',
      message:
        limit.reason === 'daily'
          ? 'Daily limit reached (5 generations per day). Please try again tomorrow — or use the template version on the page for now.'
          : 'Hourly limit reached (10 generations per hour). Please wait a little and try again.'
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const expertId = String(body.expert || 'script-writer');
  const expert = EXPERTS[expertId];
  if (!expert) {
    return res.status(400).json({ ok: false, error: 'bad_expert', message: 'Unknown expert. Pick one of the 8 experts.' });
  }

  const topic = String(body.topic || '').trim();
  if (!topic) {
    return res.status(400).json({ ok: false, error: 'missing_topic', message: 'Please enter a video topic first.' });
  }

  const keyNumber = String(body.keyNumber || '').trim();
  const niche = String(body.niche || 'crime').trim();
  const language = String(body.language || 'en').trim();
  const length = String(body.length || '10 min').trim();
  const trigger = String(body.trigger || 'auto').trim();
  const ctr = String(body.ctr || '').trim();
  const avd = String(body.avd || '').trim();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // Server key not configured yet — frontend falls back to templates.
    return res.status(503).json({
      ok: false,
      error: 'no_server_key',
      message: 'The server AI key is not configured yet. The page will use its built-in template version for now.'
    });
  }

  const userPrompt = [
    `Video topic: ${topic}`,
    keyNumber ? `Key number / amount: ${keyNumber}` : '',
    `Channel niche: ${niche}`,
    `Language: ${language}`,
    `Video length: ${length}`,
    `Lead trigger: ${trigger}`,
    expertId === 'analytics-doctor' ? `CTR: ${ctr || 'not given'} — Average view duration / % viewed: ${avd || 'not given'}` : '',
    '',
    'Write the output for this exact topic, in the requested language, following your rulebook above. Do not use a generic template — every line must fit this topic.'
  ].filter(Boolean).join('\n');

  try {
    const r = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: expert.system }] },
          contents: [{ parts: [{ text: userPrompt }] }],
          generationConfig: { maxOutputTokens: expert.maxTokens }
        })
      }
    );

    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      if (r.status === 400 || r.status === 403) {
        return res.status(502).json({
          ok: false, error: 'ai_key_error',
          message: 'The server AI key was rejected by Google (400/403). The site owner needs to check the key in Vercel → Settings → Environment Variables.'
        });
      }
      if (r.status === 429) {
        return res.status(429).json({
          ok: false, error: 'ai_quota',
          message: 'The free AI quota is used up for now. Please try again later — the template version on the page still works.'
        });
      }
      return res.status(502).json({
        ok: false, error: 'ai_error',
        message: `Gemini returned an error (${r.status}). Please try again. ${detail ? '' : ''}`
      });
    }

    const data = await r.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) {
      return res.status(502).json({
        ok: false, error: 'ai_empty',
        message: 'Gemini returned an empty answer. Please try again.'
      });
    }

    return res.status(200).json({ ok: true, text, expert: expertId, expertName: expert.name, topic });
  } catch (e) {
    return res.status(502).json({
      ok: false, error: 'ai_network',
      message: 'Could not reach Gemini right now (network error). Please try again — the template version on the page still works.'
    });
  }
}
