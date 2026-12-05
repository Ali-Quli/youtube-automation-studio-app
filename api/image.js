// YouTube Automation Studio — Vercel Serverless Function
// POST /api/image
// $0 ONLY: Cloudflare Workers AI free tier (FLUX.1 schnell), no card.
// No Pollinations (removed 2026-12-05: it returned a 402 error card as an
// image, with a bee + robot and "Free limit reached" baked into it).
// No Gemini image (paid only, no free tier, $0.0336/image — parked).
// No npm dependencies, plain fetch only.
//
// HOW IT WORKS:
// - The browser NEVER calls Cloudflare directly and never sees the token.
//   It calls POST /api/image with { topic, niche, attempt }.
// - This function builds the image prompt from topic + niche + attempt,
//   calls Cloudflare FLUX, checks the HTTP status and the JSON envelope
//   BEFORE returning anything, and returns base64 JPEG to the browser.
// - If Cloudflare fails, is out of quota, or is not configured, it tries
//   Openverse (no key, CC-licensed stock photos), server-fetched and
//   checked the same way. If that also fails, it returns
//   { ok:false, error:"image_unavailable", fallback:"flat" } and the
//   frontend draws the flat-colour layout — never an error image.
// - Rate limit: 3 images per IP per day, counted on ATTEMPT (Regenerate
//   counts). Global cap 150 Cloudflare images/day, leaving headroom
//   under Cloudflare's ~173/day free allowance (10,000 neurons/day,
//   resets 00:00 UTC, hard fail at the limit, no overage on free plan).
//
// SECURITY:
// - CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN live ONLY in the
//   Vercel dashboard as Environment Variables. They are NEVER written
//   in this file, in the frontend, in git, or in chat. Never log them.

// Cloudflare Workers AI, official docs (checked 2026-12-06):
// POST https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}
//   /ai/run/@cf/black-forest-labs/flux-1-schnell
// Authorization: Bearer {API_TOKEN}
// Body (REST, documented fields only): { prompt, steps: 4 } — prompt
// max 2048 chars, steps default 4, max 8. There is NO width or height
// parameter for this model; output size is decided by the model
// (1024x1024) and the frontend cover-crops it to 1280x720. Response
// is JSON { success, result: { image } } where result.image is a
// base64-encoded JPEG.
// DIAGNOSTIC PATCH 2026-12-06: the previous body was { prompt, seed }.
// Cloudflare's official model page lists only prompt + steps as REST
// input parameters, and a live tester (Oct 2026) reported that sending
// seed via REST returns 400. The model ID was also URL-encoded, which
// turns '/' into %2F and can 404 on some API routes. Both are fixed
// here: body is { prompt, steps: 4 } only, model ID is sent unencoded
// in the URL path. Attempt distinctness now comes from the angle text
// in the prompt (overhead / close-up / wide), not from a seed.
// tryCloudflare() now also logs a SANITISED diagnostic (error code,
// HTTP status, first 300 chars of the Cloudflare error body, with any
// token-like string scrubbed) and returns it as debug_cloudflare, so a
// live curl test shows the real reason without ever exposing the token
// or account ID. No token, account ID, or full prompt is ever logged
// or returned.
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const DAILY_PER_IP = 3;
const GLOBAL_DAILY_CAP = 150; // under Cloudflare's ~173/day free allowance

const buckets = new Map(); // ip -> { day, count }
let globalBucket = { day: '', count: 0 };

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
function ipKey(ip) { return 'yas:img:ip:' + todayStr() + ':' + String(ip).replace(/[^A-Za-z0-9.:-]/g, '_').slice(0, 80); }
function globalKey() { return 'yas:img:global:' + todayStr(); }

function getIp(req) {
  const headers = (req && req.headers) || {};
  const vercelFwd = headers['x-vercel-forwarded-for'];
  if (typeof vercelFwd === 'string' && vercelFwd.length) return vercelFwd.split(',').pop().trim();
  const fwd = headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length) return fwd.split(',').pop().trim();
  return req?.socket?.remoteAddress || 'unknown';
}

// Per-niche image subject. {topic} is the video topic. Every niche gets
// its own subject, never a hard-coded dish, product, or game.
const NICHE_IMAGE_SUBJECT = {
  general: 'clear photo of {topic}, one clear subject, bright, high quality',
  'crime-scam': 'cinematic documentary still about {topic}, moody, dramatic lighting, no gore',
  finance: 'clean photo of money, budget and saving related to {topic}, coins and notes on a tidy desk, bright',
  cooking: 'appetising {topic} dish, food photography, overhead, steam, fresh, bright, restaurant quality',
  fitness: 'energetic person doing {topic}, mid-move, bright gym or home workout, action photo',
  tech: 'product photo of {topic}, clean studio background, hero shot, sharp detail',
  gaming: 'gameplay moment from {topic}, bold colours, dramatic game scene, character in action',
  education: 'clear photo illustrating {topic}, simple, bright, easy to understand',
  business: 'photo of a founder working on {topic}, clean office, laptop and notes, bright',
  history: 'cinematic historical scene about {topic}, period detail, archive photo style',
  travel: 'beautiful travel photo of {topic}, landscape and place hero, bright, vivid',
  custom: 'clear photo of {topic}, one clear subject, bright, high quality'
};

// Attempt changes the angle, so attempts 0, 1, 2 give three
// different images, never near-copies of the same generation.
// (No seed: the REST API for flux-1-schnell documents only prompt
// + steps, so the angle text in the prompt is what differentiates
// attempts. Sending an undocumented seed field risked a 400.)
const ATTEMPT_ANGLES = [
  'overhead, wide shot',
  'close-up, detail shot',
  'wide angle, full scene'
];

function buildPrompt(topic, niche, concept, attempt) {
  const subject = NICHE_IMAGE_SUBJECT[niche] || NICHE_IMAGE_SUBJECT.general;
  let prompt = subject.replace('{topic}', topic);
  prompt += ', ' + (ATTEMPT_ANGLES[attempt] || ATTEMPT_ANGLES[0]);
  if (concept && concept !== 'YOUR THUMBNAIL TEXT') {
    prompt += ', mood: ' + String(concept).toLowerCase().slice(0, 60);
  }
  prompt += ', photorealistic, 16:9, no text, no words, no letters, no numbers, no watermark, no logo';
  return prompt.slice(0, 1000);
}

function isBase64Image(s) {
  return typeof s === 'string' && s.length > 1000 && /^[A-Za-z0-9+/=\s]+$/.test(s.slice(0, 2000));
}

// Sanitise a Cloudflare error body before logging/returning it.
// Never let a token, account ID, or long secret-like string leak.
// Returns at most 300 chars, with token-like patterns scrubbed.
function sanitiseCfDetail(text, accountId) {
  let t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (accountId) t = t.split(accountId).join('[account]');
  t = t.replace(/cfut_[A-Za-z0-9_-]+/g, '[token]');
  t = t.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [token]');
  t = t.replace(/AIza[A-Za-z0-9_-]{10,}/g, '[key]');
  return t;
}
function logCfFail(error, status, detail, promptLen) {
  // console.error only: error code, HTTP status, sanitised detail,
  // prompt length. No token, no account ID, no prompt text.
  console.error('[cloudflare-image] fail error=' + error +
    ' status=' + (status === null || status === undefined ? 'none' : status) +
    ' prompt_len=' + promptLen + ' detail=' + (detail || ''));
}

async function tryCloudflare(prompt) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || '';
  const token = process.env.CLOUDFLARE_API_TOKEN || '';
  if (!accountId || !token) {
    const fail = { ok: false, error: 'no_cloudflare_key', status: null, detail: 'CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is empty in Vercel env vars' };
    logCfFail(fail.error, null, fail.detail, prompt.length);
    return fail;
  }
  let r;
  try {
    // NOTE: model ID is NOT URL-encoded here. encodeURIComponent turns
    // '/' into %2F, which can 404 on the Cloudflare API route. The
    // official curl example uses the literal @cf/... path.
    r = await fetch(
      'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(accountId) +
      '/ai/run/' + CF_MODEL,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        // Documented REST fields only: prompt + steps. Do NOT add seed,
        // width, height, or guidance — an undocumented field can 400.
        body: JSON.stringify({ prompt, steps: 4 })
      }
    );
  } catch (e) {
    const fail = { ok: false, error: 'cloudflare_network', status: null, detail: 'fetch failed: ' + String((e && e.message) || e).slice(0, 120) };
    logCfFail(fail.error, null, fail.detail, prompt.length);
    return fail;
  }
  // Check the status FIRST. A 402/429/403 must never be passed on as an
  // image — that is exactly how the old service baked an error card
  // into the thumbnail.
  if (!r.ok) {
    const raw = await r.text().catch(() => '');
    const detail = sanitiseCfDetail(raw, accountId);
    let error = 'cloudflare_error';
    if (r.status === 429 || r.status === 402) error = 'cloudflare_quota';
    else if (r.status === 401 || r.status === 403) error = 'cloudflare_auth';
    const fail = { ok: false, error, status: r.status, detail };
    logCfFail(fail.error, r.status, detail, prompt.length);
    return fail;
  }
  const contentType = (r.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('image/')) {
    // Some Cloudflare responses return raw binary instead of JSON.
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 1000 || buf.length > 4000000) {
      const fail = { ok: false, error: 'cloudflare_bad_image', status: r.status, detail: 'raw image body was ' + buf.length + ' bytes' };
      logCfFail(fail.error, r.status, fail.detail, prompt.length);
      return fail;
    }
    return { ok: true, imageBase64: buf.toString('base64'), mime: contentType.split(';')[0] || 'image/jpeg' };
  }
  let data;
  try { data = await r.json(); } catch {
    const fail = { ok: false, error: 'cloudflare_bad_json', status: r.status, detail: 'response was not valid JSON' };
    logCfFail(fail.error, r.status, fail.detail, prompt.length);
    return fail;
  }
  if (data && data.success === false) {
    const msg = (data.errors && data.errors[0] && (data.errors[0].message || data.errors[0].code)) || data.message || '';
    const detail = sanitiseCfDetail(msg || JSON.stringify(data).slice(0, 300), accountId);
    const fail = { ok: false, error: 'cloudflare_error', status: r.status, detail: detail || 'Cloudflare returned success:false' };
    logCfFail(fail.error, r.status, fail.detail, prompt.length);
    return fail;
  }
  const b64 = data && data.result && data.result.image;
  if (!isBase64Image(b64)) {
    const fail = { ok: false, error: 'cloudflare_bad_image', status: r.status, detail: 'result.image was missing or too short; keys=' + Object.keys((data && data.result) || {}).join(',') };
    logCfFail(fail.error, r.status, fail.detail, prompt.length);
    return fail;
  }
  if (b64.length > 5000000) {
    const fail = { ok: false, error: 'cloudflare_bad_image', status: r.status, detail: 'result.image was ' + b64.length + ' chars, over the 5,000,000 limit' };
    logCfFail(fail.error, r.status, fail.detail, prompt.length);
    return fail;
  }
  return { ok: true, imageBase64: b64.replace(/\s/g, ''), mime: 'image/jpeg' };
}

async function tryOpenverse(topic, attempt) {
  // Openverse: no key, CC-licensed stock photos, license_type=commercial.
  // Anonymous limit is about 100-200/day, so this is a fallback only.
  let search;
  try {
    const url = 'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(topic) +
      '&license_type=commercial&filter_dead=true&page_size=5&aspect_ratio=wide';
    const r = await fetch(url, { headers: { 'User-Agent': 'YouTube-Automation-Studio/1.0 (thumbnail mock-up)' } });
    if (!r.ok) return { ok: false, error: 'openverse_search_failed' };
    search = await r.json();
  } catch { return { ok: false, error: 'openverse_network' }; }
  const results = (search && search.results) || [];
  const usable = results.filter((it) =>
    it && typeof it.url === 'string' && /^https:\/\//.test(it.url) &&
    /\.(jpe?g|png)(\?|$)/i.test(it.url));
  if (!usable.length) return { ok: false, error: 'openverse_no_result' };
  const pick = usable[attempt % usable.length];
  // Server-fetch the original and check it before returning it. Do not
  // return a URL the browser may fail to load, or a non-image response.
  let img;
  try {
    img = await fetch(pick.url, { headers: { 'User-Agent': 'YouTube-Automation-Studio/1.0 (thumbnail mock-up)' } });
  } catch { return { ok: false, error: 'openverse_fetch_failed' }; }
  if (!img.ok) return { ok: false, error: 'openverse_fetch_failed' };
  const type = (img.headers.get('content-type') || '').toLowerCase();
  if (!type.startsWith('image/')) return { ok: false, error: 'openverse_not_image' };
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length < 1000 || buf.length > 4000000) return { ok: false, error: 'openverse_bad_image' };
  return {
    ok: true,
    imageBase64: buf.toString('base64'),
    mime: type.split(';')[0] || 'image/jpeg',
    credit: pick.attribution || ''
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed', message: 'Use POST.' });
  }

  const ip = getIp(req);
  res.setHeader('x-rate-limit-store', UPSTASH_ENABLED ? 'upstash' : 'memory');
  if (!UPSTASH_ENABLED) console.log('[image-rate-limit] using in-memory store (no Upstash env vars set)');

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const topic = String(body.topic || '').trim();
  if (!topic) {
    return res.status(400).json({ ok: false, error: 'missing_topic', message: 'Please enter a video topic first.' });
  }
  if (topic.length > 200) {
    return res.status(400).json({ ok: false, error: 'input_too_long', message: 'The topic field is too long (max 200 characters). Please shorten it and try again.' });
  }
  const niche = String(body.niche || 'general').trim().slice(0, 30);
  const keyNumber = String(body.keyNumber || '').trim().slice(0, 60);
  if (keyNumber.length > 60) {
    return res.status(400).json({ ok: false, error: 'input_too_long', message: 'The keyNumber field is too long (max 60 characters).' });
  }
  const concept = String(body.concept || '').trim().slice(0, 60);
  let attempt = parseInt(body.attempt, 10);
  if (Number.isNaN(attempt) || attempt < 0 || attempt > 2) attempt = 0;

  // Rate limit: 3 images per IP per day, counted on ATTEMPT.
  // Regenerate counts, so a visitor cannot spam the free AI quota.
  const today = todayStr();
  let ipCount;
  let globalCount;
  if (UPSTASH_ENABLED) {
    [ipCount, globalCount] = await Promise.all([upstashGet(ipKey(ip)), upstashGet(globalKey())]);
  } else {
    let b = buckets.get(ip);
    if (!b || b.day !== today) { b = { day: today, count: 0 }; buckets.set(ip, b); }
    if (globalBucket.day !== today) globalBucket = { day: today, count: 0 };
    ipCount = b.count;
    globalCount = globalBucket.count;
  }
  if (globalCount >= GLOBAL_DAILY_CAP) {
    return res.status(429).json({ ok: false, error: 'global_rate_limited', fallback: 'flat', remainingToday: Math.max(0, DAILY_PER_IP - ipCount), message: 'The free image quota for everyone is used up for today (150 images). Please try again tomorrow — the colour mock-up still works.' });
  }
  if (ipCount >= DAILY_PER_IP) {
    return res.status(429).json({ ok: false, error: 'rate_limited', fallback: 'flat', remainingToday: 0, message: 'You have used your 3 thumbnail images for today. Please try again tomorrow — the colour mock-up still works.' });
  }
  // Record the attempt now, before calling Cloudflare.
  if (UPSTASH_ENABLED) {
    await Promise.all([upstashIncrDaily(ipKey(ip)), upstashIncrDaily(globalKey())]);
  } else {
    const b = buckets.get(ip);
    b.count += 1;
    globalBucket.count += 1;
  }
  const remainingToday = Math.max(0, DAILY_PER_IP - (ipCount + 1));

  const prompt = buildPrompt(topic, niche, concept, attempt);

  // 1. Cloudflare FLUX first.
  const cf = await tryCloudflare(prompt);
  // Safe diagnostic, returned with the fallback so a live curl test can
  // see the real Cloudflare reason without Vercel Logs access. Contains
  // only error code, HTTP status, and a sanitised 300-char detail.
  // Never contains the token, account ID, or prompt.
  const debugCloudflare = { error: cf.error || null, status: (cf.status === undefined ? null : cf.status), detail: cf.detail || '' };
  if (cf.ok) {
    return res.status(200).json({
      ok: true, imageBase64: cf.imageBase64, mime: cf.mime,
      source: 'cloudflare-flux', remainingToday, attempt
    });
  }

  // 2. Openverse stock photo fallback (no key). If Cloudflare is not
  // configured at all, this is the only path, and it still works.
  const ov = await tryOpenverse(topic, attempt);
  if (ov.ok) {
    return res.status(200).json({
      ok: true, imageBase64: ov.imageBase64, mime: ov.mime,
      source: 'openverse', credit: ov.credit || '', remainingToday, attempt,
      debug_cloudflare: debugCloudflare
    });
  }

  // 3. Nothing usable. Tell the frontend to draw flat colour, with a
  // clear owner message when the cause is a missing Cloudflare setup.
  if (cf.error === 'no_cloudflare_key') {
    return res.status(503).json({
      ok: false, error: 'image_unavailable', fallback: 'flat', remainingToday,
      debug_cloudflare: debugCloudflare,
      message: 'Thumbnail images are not configured yet: the site owner needs to add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in Vercel → Settings → Environment Variables, then redeploy. The colour mock-up still works.'
    });
  }
  if (cf.error === 'cloudflare_quota') {
    return res.status(429).json({
      ok: false, error: 'image_unavailable', fallback: 'flat', remainingToday,
      debug_cloudflare: debugCloudflare,
      message: 'The free image quota is used up for now. Please try again later — the colour mock-up still works.'
    });
  }
  return res.status(502).json({
    ok: false, error: 'image_unavailable', fallback: 'flat', remainingToday,
    debug_cloudflare: debugCloudflare,
    message: 'The thumbnail image could not be generated right now. Please try again later — the colour mock-up still works.'
  });
}
