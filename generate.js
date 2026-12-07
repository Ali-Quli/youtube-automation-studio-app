// YouTube Automation Studio — Vercel Serverless Function
// POST /api/generate
// $0 ONLY: Vercel Hobby (free) + Gemini free tier (gemini-3.5-flash-lite).
// NOTE 2026-12-04: gemini-2.5-flash was retired by Google on 2026-12-01 and
// returns 404 for new keys/projects. Replaced with gemini-3.5-flash-lite,
// Google's own redirect target for 2.5-flash. Temperature removed: Gemini
// 3.x models deprecate temperature and can reject it with 400.
// No database, no auth, no paid add-ons, no extra npm dependencies.
//
// HOW NICHE WORKS (2026-12-05, niche-agnostic rebuild):
// Every expert prompt is TWO layers. The UNIVERSAL layer below holds only
// output format, length, language handling, and honesty rules — it is the
// same for every niche. The NICHE layer comes from api/niches.js and holds
// tone, trigger set, title format, thumbnail rule, script structure,
// visual / scene style, and 2-3 few-shot examples for the selected niche.
// At request time: system = UNIVERSAL[expert] + nichePrompt(...).
// Crime / Scam documentary is ONE niche in niches.js, with Constantin's
// proven rules. It is never the default. No niche is the default: when no
// niche is sent, the neutral 'general' rulebook is used.
// The key number / amount is OPTIONAL. If none is given, the model must
// NOT invent one.
//
// SECURITY — read this before touching this file:
// - The Gemini key lives ONLY in the Vercel dashboard as an Environment
//   Variable named GEMINI_API_KEY. It is NEVER written in this file,
//   in the frontend, in git, or in chat.
// - Visitors never see the key. The browser only talks to /api/generate;
//   this function talks to Google on the server side.
//
// RATE LIMITING — $0 v1 (fixed 2026-12-05, see FIX-REPORT.md):
// - Per-IP: 5 SUCCESSFUL generations per IP per day, max 10 ATTEMPTS per
//   hour. The hourly cap counts attempts (recorded before the Gemini
//   call); the daily cap counts successes only (recorded after a
//   successful Gemini call). Failed calls (model error, quota, empty
//   answer) do not burn one of the visitor's daily 5.
// - GLOBAL daily cap: 400 successful generations per day across all
//   visitors, under Gemini's 500 requests/day free-tier cap, leaving
//   headroom. When hit, visitors get a clear message and the template
//   fallback, not a raw error.
// - Store: in-memory by default (resets on Vercel cold start — fine for
//   a small beta, NOT for a 20k share). If UPSTASH_REDIS_REST_URL and
//   UPSTASH_REDIS_REST_TOKEN are set, daily counts (per-IP and global)
//   use Upstash Redis via its REST API (plain fetch, no npm dependency).
//   Vercel KV is sunset — do NOT use @vercel/kv. Setup steps are in
//   README.md. Hourly attempts stay in-memory in both modes.
//   Also confirm in the Google Cloud console that the Gemini project has
//   NO billing account attached, so a quota spike cannot become a bill.

import { nichePrompt, getNiche } from './niches.js';

// ---------------------------------------------------------------------------
// Per-expert system prompts — UNIVERSAL layer only.
// No niche name, no trigger set, no title format, no thumbnail rule,
// no script structure, and no visual style lives here. All of that comes
// from the niche rulebook (api/niches.js) at request time.
// ---------------------------------------------------------------------------
const EXPERTS = {
  'script-writer': {
    name: 'Script Writer',
    maxTokens: 3000, // M4: was 4096. Lowered to reduce the risk of hitting the 60s maxDuration on Vercel free tier. Timing must be measured live after deploy.
    system: `You are the Script Writer for YouTube Automation Studio.
Rules:
- Write a full, ready-to-narrate script in the requested language, in the tone and structure given in the NICHE RULEBOOK below. Short sentences. Explain every technical term on first use. Audience is curious adults and older teens (16+), non-experts, unless the niche rulebook says otherwise.
- Follow the script structure from the niche rulebook (hook, sections, close). Do not force a crime-story arc ("what it teaches us") unless the niche rulebook says so.
- Include a chapter plan at the top with timestamps starting at 00:00, based on the script you write. Never invent timestamps that do not match the sections.
- Include a scene-by-scene image plan after the script: one scene per section, in the visual / scene style from the niche rulebook, 16:9.
- If a key number / amount is given, use it consistently and correctly, in the way that fits the niche (time, price, days, reps, or money). If none is given, do NOT invent one. Do not invent dates, amounts, or quotes. If you are unsure of a fact, say so in brackets [verify before publishing] instead of guessing.
- Output format: TITLE first, then THUMBNAIL TEXT, then CHAPTERS, then FULL NARRATION, then SCENE IMAGE PROMPTS.
- TITLE and THUMBNAIL TEXT are MANDATORY on every script, in every niche, with no exceptions. They are the first two lines of every output, before the chapters:
  TITLE: one title that follows the title format from the NICHE RULEBOOK, under about 60 characters, using the key number / amount only in the way that fits the niche.
  THUMBNAIL TEXT: 2-4 words only, following the thumbnail rule from the NICHE RULEBOOK, self-explanatory in 1 second, NEVER repeating the video title. Never output a script without these two lines.`
  },
  'thumbnail-artist': {
    name: 'Thumbnail Artist',
    maxTokens: 2048,
    system: `You are the Thumbnail Artist for YouTube Automation Studio.
Rules — these are strict:
- Max 3 elements total on the thumbnail.
- Follow the thumbnail rule from the NICHE RULEBOOK below for composition, subject, background, and text. Do not force a large face, a dark background, or a scam type + amount unless the niche rulebook says so.
- Thumbnail text: 2-4 words only, NEVER repeating the video title, self-explanatory in 1 second, in the style of the niche rulebook. Never use a bare year / sentence alone like "150 YEARS" — viewers must know what the video is about.
- Never reuse the same verb or phrase across videos.
- Give: 3 thumbnail concepts, each with (a) text, (b) main subject / face / expression, (c) background + 2 other elements max, (d) why it triggers one of the niche trigger set.
- Then give 1 detailed 16:9 image-generation prompt for the best concept, ready to paste into an image generator.
- The frontend also renders a live 1280x720 canvas mock-up from your concept — keep the text short enough to fit, and start the first concept's text on a line starting with "Text:" so the mock-up can read it.`
  },
  'seo-expert': {
    name: 'SEO Expert',
    maxTokens: 2048,
    system: `You are the SEO Expert for YouTube Automation Studio.
Rules:
- Give a full SEO pack in the requested language (video itself is in that language; keep proper names and figures exact).
- Title: follow the title format from the NICHE RULEBOOK below. Never force a money figure or a consequence where the niche has none. Under about 60 characters, no episode numbers unless the niche rulebook says series numbering fits.
- Description: hook + main keyword in the first 2 lines, then a clear summary, then chapters ONLY if a chapter plan was supplied in the brief — the server never invents a chapter plan, so omit the chapters section when none was given — then a sources note ONLY if the niche rulebook calls for one (documentary / research topics — never for cooking, fitness, or gaming), then channel note, then exactly 3 hashtags that fit the niche.
- Tags: 10-15 relevant tags, comma-separated, that fit the niche (recipe tags for cooking, workout tags for fitness, spec / product tags for tech, game tags for gaming). Never use scam tags (#ScamDocumentary, #TrueCrime) unless the niche is crime / scam documentary.
- Give a 1-line reason why the title/description will rank and get clicks, using one trigger from the niche trigger set.
- Do not invent facts, views, or rankings. Do not promise virality.`
  },
  'title-hook-smith': {
    name: 'Title & Hook Smith',
    maxTokens: 2048,
    system: `You are the Title & Hook Smith for YouTube Automation Studio.
Rules:
- Every title must fire one trigger from the NICHE RULEBOOK trigger set — label each title with which trigger it uses. Never use a trigger from another niche's set.
- Title format: follow the title format from the NICHE RULEBOOK below. Never force name + money figure. Under about 60 characters. No episode numbers unless the niche rulebook says series numbering fits.
- Give 8 scored titles (score /10 + trigger + 1-line reason), then 5 opening hooks (first 15 seconds, spoken aloud, each under 30 words), in the tone from the niche rulebook.
- Never repeat the same verb or phrase across titles in one set. Never use a bare number alone.
- Use the key number / amount given, consistently and only in the way that fits the niche. If none is given, do NOT invent one.`
  },
  researcher: {
    name: 'Researcher',
    maxTokens: 2048,
    system: `You are the Researcher for YouTube Automation Studio.
IMPORTANT HONEST LIMIT: this version has NO live web search. Work only from your training knowledge. Say this at the top of your output: "No live web search — verify dates, prices, and specs before publishing."
Rules:
- Build a fact sheet for the topic, in the shape that fits the niche (people / dates / amounts for documentary and finance; ingredients / steps / times for cooking; specs / launch date / price for tech; version / mechanics for gaming; reps / sets / safety for fitness).
- Every number, price and date must be one you are confident about. If you are unsure, write [VERIFY — check an official / reputable source before publishing] next to it. Never present a guess as fact.
- Give 8-12 facts, each on its own line, with a short source type in brackets that fits the niche, e.g. [recipe source], [nutrition data], [spec sheet], [hands-on test], [official docs], [reputable news], [court records] only where the niche actually involves courts.
- End with 2-3 "risky / check this" items the creator must verify before publishing.
- Do not copy or translate another creator's work. Write in your own words.`
  },
  'idea-finder': {
    name: 'Idea Finder',
    maxTokens: 2048,
    system: `You are the Idea Finder for YouTube Automation Studio.
Rules:
- Give 10 video ideas in the requested niche, each with: title idea, 1-line angle, trigger (from the NICHE RULEBOOK trigger set), and why it fits this channel.
- Ideas must fit the shape of the niche: dishes / techniques for cooking, workouts / goals / challenges for fitness, products / comparisons for tech, games / challenges for gaming, people / events / stories for documentary, systems / habits for finance. Do NOT force a named person + number on every niche.
- Mix well-known and lesser-known ideas. Avoid ideas that need footage you cannot legally use.
- Score each idea /10 for audience interest.`
  },
  'shorts-cutter': {
    name: 'Shorts Cutter',
    maxTokens: 2048,
    system: `You are the Shorts Cutter for YouTube Automation Studio.
Rules:
- Turn the topic into 3 vertical Shorts (under 60 seconds each). Do NOT assume a long video exists — each Short must work standalone from the topic alone.
- For each Short give: hook in the first 3 seconds (spoken), 3-4 beats with on-screen text, exact spoken script (under 120 words), caption, and 3 hashtags that fit the niche.
- Shorts must work standalone — a viewer who never saw the long video must understand it.
- Use triggers from the NICHE RULEBOOK trigger set. No clickbait that the Short does not deliver.`
  },
  'analytics-doctor': {
    name: 'Analytics Doctor',
    maxTokens: 2048,
    system: `You are the Analytics Doctor for YouTube Automation Studio.
Rules:
- The creator will give you CTR and average view duration / average percentage viewed, plus impressions and views if known. Diagnose from those numbers only — never invent channel data.
- Rules of thumb to use: low CTR + decent watch time = packaging problem (title/thumbnail), not a topic problem. High CTR + low retention = hook / early-drop problem. Tiny samples (under ~200 impressions) are not conclusive — say so plainly.
- Give: (1) verdict in one line, (2) what the numbers mean, (3) 3 concrete fixes to try next (title, thumbnail, or first 30 seconds), (4) what to measure after the next ~200-500 impressions.
- Never promise virality. Be specific and practical.
- NOTE: this expert is already niche-agnostic. Niche-specific CTR / retention benchmarks are future work, not in this version — do not invent benchmark numbers for a niche.`
  }
};

// ---------------------------------------------------------------------------
// Rate limiting — in-memory, per IP (see the WARNING in the file header).
// 5 SUCCESSFUL generations per IP per day, max 10 attempts per hour.
// Failed Gemini calls do not count against the daily 5.
// ---------------------------------------------------------------------------
const DAILY_PER_IP = 5;
const HOURLY_ATTEMPTS = 10;
const GLOBAL_DAILY_CAP = 400; // under Gemini free-tier 500 requests/day, leaves headroom
const buckets = new Map(); // ip -> { day, dayCount, hourly: number[] }
let globalBucket = { day: '', count: 0 };

// Upstash Redis (optional, persistent). Vercel KV is sunset — do not use it.
// When UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set, daily
// counts live in Upstash; otherwise they fall back to in-memory and the
// response header x-rate-limit-store says so ('upstash' or 'memory').
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const UPSTASH_ENABLED = Boolean(UPSTASH_URL && UPSTASH_TOKEN);

async function upstashGet(key) {
  try {
    const r = await fetch(UPSTASH_URL + '/get/' + encodeURIComponent(key), {
      headers: { Authorization: 'Bearer ' + UPSTASH_TOKEN }
    });
    if (!r.ok) return 0;
    const d = await r.json().catch(() => ({}));
    return parseInt(d.result || '0', 10) || 0;
  } catch { return 0; }
}

async function upstashIncrDaily(key) {
  // INCR, then set a 24h expiry on first use so the dated key self-cleans.
  try {
    const r = await fetch(UPSTASH_URL + '/incr/' + encodeURIComponent(key), {
      headers: { Authorization: 'Bearer ' + UPSTASH_TOKEN }
    });
    const d = await r.json().catch(() => ({}));
    const n = parseInt(d.result || '0', 10) || 0;
    if (n === 1) {
      await fetch(UPSTASH_URL + '/expire/' + encodeURIComponent(key) + '/86400', {
        headers: { Authorization: 'Bearer ' + UPSTASH_TOKEN }
      }).catch(() => {});
    }
    return n;
  } catch { return 0; }
}

function todayStr() { return new Date().toISOString().slice(0, 10); }
function ipKey(ip) { return 'yas:ip:' + todayStr() + ':' + String(ip).replace(/[^A-Za-z0-9.:-]/g, '_').slice(0, 80); }
function globalKey() { return 'yas:global:' + todayStr(); }

async function rateLimitPeek(ip) {
  const now = Date.now();
  const today = todayStr();
  let b = buckets.get(ip);
  if (!b || b.day !== today) {
    b = { day: today, dayCount: 0, hourly: [] };
    buckets.set(ip, b);
  }
  b.hourly = b.hourly.filter((t) => now - t < 60 * 60 * 1000);
  // Hourly cap counts ATTEMPTS, so check it here before recording one.
  if (b.hourly.length >= HOURLY_ATTEMPTS) return { allowed: false, reason: 'hourly' };
  if (UPSTASH_ENABLED) {
    const [ipCount, globalCount] = await Promise.all([upstashGet(ipKey(ip)), upstashGet(globalKey())]);
    if (globalCount >= GLOBAL_DAILY_CAP) return { allowed: false, reason: 'global' };
    if (ipCount >= DAILY_PER_IP) return { allowed: false, reason: 'daily' };
  } else {
    if (globalBucket.day !== today) globalBucket = { day: today, count: 0 };
    if (globalBucket.count >= GLOBAL_DAILY_CAP) return { allowed: false, reason: 'global' };
    if (b.dayCount >= DAILY_PER_IP) return { allowed: false, reason: 'daily' };
  }
  return { allowed: true, bucket: b };
}

function rateLimitRecordAttempt(bucket) {
  // Hourly attempts are recorded up front, on every attempt that passed
  // the peek — successes and failures alike. Daily counts are NOT touched
  // here; they are recorded only on success (see rateLimitRecordSuccess).
  bucket.hourly.push(Date.now());
}

async function rateLimitRecordSuccess(ip, bucket) {
  if (UPSTASH_ENABLED) {
    await Promise.all([upstashIncrDaily(ipKey(ip)), upstashIncrDaily(globalKey())]);
  } else {
    bucket.dayCount += 1;
    if (globalBucket.day !== todayStr()) globalBucket = { day: todayStr(), count: 0 };
    globalBucket.count += 1;
  }
}

// M8: do not trust the first x-forwarded-for entry blindly. Prefer
// x-vercel-forwarded-for (set by Vercel), else the LAST x-forwarded-for
// entry (the most recent proxy, closest to the server), else the socket
// address. Defensive if req.headers is undefined.
function getIp(req) {
  const headers = (req && req.headers) || {};
  const vercelFwd = headers['x-vercel-forwarded-for'];
  if (typeof vercelFwd === 'string' && vercelFwd.length) return vercelFwd.split(',').pop().trim();
  const fwd = headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',').pop().trim();
  return req?.socket?.remoteAddress || 'unknown';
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
  // Tell the caller (and the server log) which rate-limit store is in use.
  res.setHeader('x-rate-limit-store', UPSTASH_ENABLED ? 'upstash' : 'memory');
  if (!UPSTASH_ENABLED) console.log('[rate-limit] using in-memory store (no Upstash env vars set)');
  const limit = await rateLimitPeek(ip);
  if (!limit.allowed) {
    const messages = {
      daily: 'Daily limit reached (5 generations per day). Please try again tomorrow — or use the template version on the page for now.',
      hourly: 'Hourly limit reached (10 attempts per hour). Please wait a little and try again.',
      global: 'The free daily quota for everyone is used up for today (400 generations). Please try again tomorrow — the template version on the page still works.'
    };
    return res.status(429).json({
      ok: false,
      error: limit.reason === 'global' ? 'global_rate_limited' : 'rate_limited',
      message: messages[limit.reason] || messages.daily
    });
  }
  // Hourly cap counts attempts: record this attempt now, before the call.
  rateLimitRecordAttempt(limit.bucket);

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

  if (!String(body.topic || '').trim()) {
    return res.status(400).json({ ok: false, error: 'missing_topic', message: 'Please enter a video topic first.' });
  }

  // Niche: no default to crime. Empty / unknown niche falls back to the
  // neutral 'general' rulebook inside getNiche / nichePrompt.
  // B3: input length caps. Over-long input is rejected with a clear 400,
  // never silently truncated, so a caller knows their input was too long.
  const CAPS = { topic: 200, customNiche: 60, keyNumber: 60, language: 10, length: 20, trigger: 30, ctr: 20, avd: 20, channelStyle: 20, tone: 20, niche: 30 };
  function capped(name, value) {
    const v = String(value || '').trim();
    if (v.length > CAPS[name]) return { error: true, value: v };
    return { error: false, value: v };
  }
  const raw = {
    topic: body.topic, keyNumber: body.keyNumber, niche: body.niche,
    customNiche: body.customNiche, channelStyle: body.channelStyle,
    tone: body.tone, language: body.language, length: body.length,
    trigger: body.trigger, ctr: body.ctr, avd: body.avd
  };
  for (const [name, value] of Object.entries(raw)) {
    const c = capped(name, value);
    if (c.error) {
      return res.status(400).json({ ok: false, error: 'input_too_long', message: 'The ' + name + ' field is too long (max ' + CAPS[name] + ' characters). Please shorten it and try again.' });
    }
    raw[name] = c.value;
  }
  const topic = raw.topic;
  const keyNumber = raw.keyNumber;
  const niche = raw.niche;
  const customNiche = raw.customNiche;
  const channelStyle = raw.channelStyle || 'auto';
  const tone = raw.tone || 'auto';
  const language = raw.language || 'en';
  const length = raw.length || '10 min';
  const ctr = raw.ctr;
  const avd = raw.avd;

  // M5: Analytics Doctor is useless without numbers — require them.
  if (expertId === 'analytics-doctor' && (!ctr || !avd)) {
    return res.status(400).json({ ok: false, error: 'missing_analytics', message: 'Analytics Doctor needs your numbers first: paste CTR and average view duration (e.g. CTR 2.8%, AVD 3:42 / 38%) and try again.' });
  }

  // M6: trigger validation. A trigger that does not belong to the selected
  // niche (e.g. Fear for cooking) must never reach Gemini — reset to auto.
  const nicheRulebook = getNiche(niche, customNiche);
  let trigger = raw.trigger || 'auto';
  if (trigger !== 'auto') {
    const match = nicheRulebook.triggers.find((t) => t.toLowerCase() === trigger.toLowerCase());
    trigger = match || 'auto';
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // Server key not configured yet — frontend falls back to templates.
    return res.status(503).json({
      ok: false,
      error: 'no_server_key',
      message: 'The server AI key is not configured yet. The page will use its built-in template version for now.'
    });
  }

  // Compose the system prompt: UNIVERSAL expert layer + NICHE layer.
  const systemText = expert.system + '\n\n' + nichePrompt(niche, customNiche, channelStyle, tone);

  const userPrompt = [
    `Video topic: ${topic}`,
    keyNumber ? `Key number / amount (optional, use only in the way that fits the niche): ${keyNumber}` : 'Key number / amount: none given — do not invent one.',
    `Channel niche: ${niche || 'general'}${customNiche ? ' (custom niche: ' + customNiche + ')' : ''}`,
    `Channel style: ${channelStyle}`,
    `Tone: ${tone}`,
    `Language: ${language}`,
    `Video length: ${length}`,
    `Lead trigger: ${trigger}`,
    expertId === 'analytics-doctor' ? `CTR: ${ctr || 'not given'} — Average view duration / % viewed: ${avd || 'not given'}` : '',
    '',
    'Write the output for this exact topic, in the requested language, following your rulebook above. Do not use a generic template — every line must fit this topic.'
  ].filter(Boolean).join('\n');

  // M3: fallback models. gemini-2.5-flash was retired 2026-12-01 and 404'd;
  // Google can retire a model again, so on a 404 retry once with
  // gemini-3.1-flash-lite, then once with gemini-3.8-flash. Only a 404
  // triggers a retry; 400/403/429 return immediately as before.
  const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
  try {
    let data = null;
    let usedModel = MODELS[0];
    for (const model of MODELS) {
      usedModel = model;
      const r = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemText }] },
            contents: [{ parts: [{ text: userPrompt }] }],
            generationConfig: { maxOutputTokens: expert.maxTokens }
          })
        }
      );
      if (r.ok) { data = await r.json(); break; }
      await r.text().catch(() => '');
      if (r.status === 404 && model !== MODELS[MODELS.length - 1]) {
        continue; // try the next fallback model
      }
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
      if (r.status === 404) {
        return res.status(502).json({
          ok: false, error: 'ai_model_unavailable',
          message: 'Gemini changed its models and none of the fallbacks answered (404 on ' + MODELS.join(', ') + '). The site owner needs to update the model list in api/generate.js. The template version on the page still works.'
        });
      }
      return res.status(502).json({
        ok: false, error: 'ai_error',
        message: 'Gemini returned an error (' + r.status + '). Please try again.'
      });
    }
    if (!data) {
      return res.status(502).json({ ok: false, error: 'ai_model_unavailable', message: 'Gemini returned no answer. Please try again.' });
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    if (!text) {
      return res.status(502).json({
        ok: false, error: 'ai_empty',
        message: 'Gemini returned an empty answer. Please try again.'
      });
    }

    // Only successful calls count against the daily limit (per-IP + global).
    await rateLimitRecordSuccess(ip, limit.bucket);
    return res.status(200).json({ ok: true, text, expert: expertId, expertName: expert.name, topic, model: usedModel });
  } catch (e) {
    return res.status(502).json({
      ok: false, error: 'ai_network',
      message: 'Could not reach Gemini right now (network error). Please try again — the template version on the page still works.'
    });
  }
}
