// YouTube Automation Studio — niche rulebooks
// One engine, one universal expert skeleton (in api/generate.js), one small
// rulebook per niche. The server composes the system prompt as:
//   UNIVERSAL[expert] + NICHE RULEBOOK + few-shot examples
// at request time. Gemini has no memory between calls, so the rulebook and
// examples are sent with every request. That is expected and cheap.
// This is few-shot prompting, NOT fine-tuning. No model is trained here.
// Crime / Scam documentary keeps Constantin's proven rules as ONE niche
// among many. It is never the default.
//
// How to add a niche: copy one entry, change the fields, add its id to the
// frontend niche select in public/index.html. Keep examples short (2-3),
// real, and pattern-describing. Never copy another creator's thumbnail,
// title, or script word for word into an example.

export const NICHES = {
  'general': {
    label: 'General / Any channel',
    tone: 'Clear, friendly, and direct',
    triggers: ['Curiosity', 'Value', 'Surprise'],
    titleFormat: 'Topic + clear benefit or outcome, under about 60 characters',
    thumbnailRule: 'One clear subject, uncluttered background, short text (2-4 words) that names the topic or benefit, max 3 elements',
    scriptStructure: 'Hook in the first 30 seconds, then the content in clear steps or sections, then a short close with the next step for the viewer',
    visualStyle: 'Clear subject shots, simple on-screen text, natural light, no clutter',
    examples: [
      'Title: "How to Start a Small Garden in a Weekend" - Thumbnail text: "WEEKEND GARDEN" - Trigger: Curiosity',
      'Title: "5 Mistakes Beginners Make (and How to Fix Them)" - Thumbnail text: "5 MISTAKES" - Trigger: Value'
    ]
  },
  'crime-scam': {
    label: 'Crime / Scam documentary',
    tone: 'Neutral, clear, calm, curious. No hype, no fear-mongering, no clickbait in the narration itself',
    triggers: ['Fear', 'Greed', 'Curiosity'],
    titleFormat: 'Name / keyword first, then money figure or consequence, under about 60 characters, no episode numbers',
    thumbnailRule: 'One large face, 25-30% of the frame, expression matches the topic (never smiling on loss / tragedy). Dark, high-contrast background. Text 2-4 words, names the TYPE of scam / topic + the AMOUNT, self-explanatory in 1 second, max 3 elements',
    scriptStructure: 'Cold-open hook (first 30 seconds), then the story in clear sections, then what it teaches us / closing line',
    visualStyle: 'Whiteboard / marker-doodle scenes, charcoal / off-white, yellow + teal accents, red for costs / losses, green for savings, 16:9',
    examples: [
      'Title: "Bernie Madoff: The $65 Billion Ponzi Scheme" - Thumbnail text: "$65B PONZI SCHEME" - Trigger: Curiosity',
      'Title: "Ruja Ignatova: The Cryptoqueen Who Stole $4 Billion and Vanished" - Thumbnail text: "SHE VANISHED / $4B CRYPTO PYRAMID" - Trigger: Curiosity',
      'Title: "Nikola: The $29 Billion Truck That Rolled Downhill" - Thumbnail text: "CONVICTED / NEVER JAILED / $29B SCAM" - Trigger: Curiosity'
    ]
  },
  'finance': {
    label: 'Personal finance (legit)',
    tone: 'Clear, practical, reassuring. No hype, no promises of easy money, no financial or investment advice',
    triggers: ['Curiosity', 'Savings', 'Proof'],
    titleFormat: 'Benefit + number ("Save $X", "Budget $2,000"), under about 60 characters. Never use fraud, scam, or victim words for legit advice',
    thumbnailRule: 'Face or money visual, clean background, text = benefit + amount, max 3 elements, readable at phone size',
    scriptStructure: 'Problem, then a simple system, then a worked example with real numbers, then action steps the viewer can do this week',
    visualStyle: 'Clean charts, a budget table, screen capture of a spreadsheet, calm colours',
    examples: [
      'Title: "How I Budget $2,000 a Month in 2026" - Thumbnail text: "$2,000 BUDGET" - Trigger: Proof',
      'Title: "Save $500 a Month Without Feeling Broke" - Thumbnail text: "SAVE $500" - Trigger: Savings'
    ]
  },
  'cooking': {
    label: 'Cooking / Food',
    tone: 'Warm, sensory, encouraging. Talk about taste, smell, and texture',
    triggers: ['Craving', 'Speed', 'Wow'],
    titleFormat: 'Dish + benefit or time ("15-Min Garlic Butter Pasta"), under about 60 characters',
    thumbnailRule: 'The dish is the hero, bright and appetising, steam or freshness visible. Short text = dish or time. Max 3 elements. No dark, worried-face crime style',
    scriptStructure: 'Ingredients first, then steps in order, then tips and swaps, then a tasting close',
    visualStyle: 'Overhead food shots, close-ups, hands cooking, bright natural light',
    examples: [
      'Title: "15-Minute Garlic Butter Chicken Pasta" - Thumbnail text: "15-MIN PASTA" - Trigger: Craving',
      'Title: "The Crispiest Roast Potatoes, Every Time" - Thumbnail text: "SO CRISPY" - Trigger: Wow'
    ]
  },
  'fitness': {
    label: 'Fitness / Health',
    tone: 'Motivational, direct, safe, encouraging. Never shame the viewer, never give unsafe advice',
    triggers: ['Transformation', 'Challenge', 'Proof'],
    titleFormat: 'Goal + time / level ("30-Day Beginner Workout, No Equipment"), under about 60 characters',
    thumbnailRule: 'Energetic person mid-move, bright background, action or before/after shot, text = result or time, max 3 elements',
    scriptStructure: 'Warm-up, then the workout in order with form cues and safety notes, then cool-down and what to do next',
    visualStyle: 'Exercise demos, a timer on screen, form close-ups, bright and clean',
    examples: [
      'Title: "30-Day Beginner Home Workout, No Equipment" - Thumbnail text: "DAY 1 TO 30" - Trigger: Challenge',
      'Title: "I Walked 10,000 Steps Every Day for 30 Days" - Thumbnail text: "10,000 STEPS" - Trigger: Proof'
    ]
  },
  'tech': {
    label: 'Tech review',
    tone: 'Honest, specific, hands-on. Give real trade-offs, not just praise',
    triggers: ['Curiosity', 'Comparison', 'Upgrade'],
    titleFormat: 'Product + test or verdict ("Pixel 10 vs iPhone 17 Camera Test"), under about 60 characters',
    thumbnailRule: 'Product hero, clean background, text = spec or verdict, max 3 elements. No face-only crime style',
    scriptStructure: 'First look, then a spec table, then hands-on tests, then pros and cons, then a verdict and who it is for',
    visualStyle: 'Product close-ups, screen capture, side-by-side comparison shots',
    examples: [
      'Title: "Pixel 10 vs iPhone 17 Camera Test" - Thumbnail text: "48MP vs 24MP" - Trigger: Comparison',
      'Title: "Is the $999 Laptop Worth It in 2026?" - Thumbnail text: "WORTH $999?" - Trigger: Curiosity'
    ]
  },
  'gaming': {
    label: 'Gaming',
    tone: 'Energetic, funny, high-stakes. Play up the challenge, keep it fun',
    triggers: ['Challenge', 'Stakes', 'Humour'],
    titleFormat: 'Challenge + game ("I Survived 100 Days in Hardcore Minecraft"), under about 60 characters',
    thumbnailRule: 'Character or gameplay moment, bold colours, exaggerated expression, text = the challenge, max 3 elements',
    scriptStructure: 'Rules and stakes first, then a day-by-day or attempt-by-attempt arc, then best moments, then the outcome',
    visualStyle: 'Gameplay capture, facecam reaction, on-screen counters',
    examples: [
      'Title: "I Survived 100 Days in Hardcore Minecraft" - Thumbnail text: "100 DAYS" - Trigger: Challenge',
      'Title: "Beating the Hardest Boss With No Damage" - Thumbnail text: "NO DAMAGE" - Trigger: Stakes'
    ]
  },
  'education': {
    label: 'Education / How-to',
    tone: 'Patient, clear, step-by-step. Assume the viewer is a beginner',
    triggers: ['Curiosity', 'Clarity', 'Outcome'],
    titleFormat: 'Skill + outcome ("Learn Spanish in 30 Days"), under about 60 characters',
    thumbnailRule: 'Clear subject, uncluttered background, text = the outcome, max 3 elements',
    scriptStructure: 'What you will learn, then steps in order, then common mistakes, then a practice task',
    visualStyle: 'Screen capture or whiteboard, diagrams, worked examples',
    examples: [
      'Title: "Learn Spanish in 30 Days (Beginner Plan)" - Thumbnail text: "30 DAYS" - Trigger: Outcome',
      'Title: "How Photos Actually Work, Explained Simply" - Thumbnail text: "HOW IT WORKS" - Trigger: Curiosity'
    ]
  },
  'business': {
    label: 'Business / Entrepreneurship',
    tone: 'Practical, ambitious, honest. Show real numbers and real mistakes',
    triggers: ['Opportunity', 'Proof', 'Mistake'],
    titleFormat: 'Outcome + proof ("How I Got My First 10 Clients"), under about 60 characters',
    thumbnailRule: 'Founder or result visual, clean background, text = the outcome, max 3 elements',
    scriptStructure: 'Problem, then what was tried, then what worked, then the numbers, then lessons',
    visualStyle: 'Talking head, slides, real dashboards (blurred where needed)',
    examples: [
      'Title: "How I Got My First 10 Clients With No Ads" - Thumbnail text: "10 CLIENTS" - Trigger: Proof',
      'Title: "3 Mistakes That Cost Me My First Business" - Thumbnail text: "3 MISTAKES" - Trigger: Mistake'
    ]
  },
  'history': {
    label: 'History / Documentary',
    tone: 'Storytelling, measured, vivid. Respect the people and events',
    triggers: ['Curiosity', 'Drama', 'Revelation'],
    titleFormat: 'Event or person + twist ("The Night That Changed Everything"), under about 60 characters',
    thumbnailRule: 'Period image, map, or portrait, cinematic feel, text = the event, max 3 elements',
    scriptStructure: 'Context, then key people, then the turning point, then the aftermath, then why it matters',
    visualStyle: 'Archive images, maps, timelines, re-enactment stills',
    examples: [
      'Title: "The Night That Changed the Roman Empire" - Thumbnail text: "ONE NIGHT" - Trigger: Drama',
      'Title: "How the First Subway Was Built" - Thumbnail text: "FIRST SUBWAY" - Trigger: Curiosity'
    ]
  },
  'travel': {
    label: 'Travel / Vlog',
    tone: 'Personal, vivid, inviting. Make the viewer feel they are there',
    triggers: ['Wanderlust', 'Discovery', 'Wow'],
    titleFormat: 'Place + experience ("48 Hours in Tokyo"), under about 60 characters',
    thumbnailRule: 'Place hero, bright, person in the landscape, text = the place, max 3 elements',
    scriptStructure: 'Arrival, then highlights in order, then practical tips and costs, then a verdict',
    visualStyle: 'Location B-roll, maps, food and street shots',
    examples: [
      'Title: "48 Hours in Tokyo on $100" - Thumbnail text: "TOKYO $100" - Trigger: Wanderlust',
      'Title: "The Village Nobody Visits (and Why You Should)" - Thumbnail text: "HIDDEN VILLAGE" - Trigger: Discovery'
    ]
  }
};

// The trigger set for each niche, for the frontend dropdown.
export const NICHE_TRIGGERS = Object.fromEntries(
  Object.entries(NICHES).map(([id, n]) => [id, n.triggers])
);

// Resolve a niche id + optional free-text custom niche into a rulebook.
// Custom niche: the model derives tone, triggers, title format, thumbnail
// rule, structure, and visuals from the niche name itself. The caller can
// also pass up to 2 user examples; this function does not invent them.
// 'other' is kept as an alias for 'custom': older frontend builds sent
// niche='other' for the free-text niche. It is not dead code — it maps
// to the same custom-niche rulebook as 'custom'.
export function getNiche(nicheId, customNiche) {
  const id = String(nicheId || '').trim();
  if (id === 'custom' || id === 'other') {
    const name = String(customNiche || '').trim() || 'the creator\'s niche';
    return {
      id: 'custom',
      label: 'Custom niche: ' + name,
      tone: 'Match the tone that fits this niche. If unsure, use clear and friendly.',
      triggers: ['Curiosity', 'Value', 'Surprise'],
      titleFormat: 'Derive the title format from the niche: topic + the benefit or outcome viewers in this niche care about, under about 60 characters',
      thumbnailRule: 'Derive the thumbnail rule from the niche: one clear subject, uncluttered background, short text (2-4 words) that fits the niche, max 3 elements',
      scriptStructure: 'Derive the structure from the niche: a hook in the first 30 seconds, then the content in clear steps or sections, then a short close',
      visualStyle: 'Derive the visual style from the niche. Use the channel style the creator picked.',
      examples: []
    };
  }
  return NICHES[id] || NICHES['general'];
}

// Compose the niche layer of the system prompt.
export function nichePrompt(nicheId, customNiche, channelStyle, tone) {
  const n = getNiche(nicheId, customNiche);
  const lines = [
    'NICHE RULEBOOK (' + n.label + '):',
    '- Tone: ' + n.tone,
    '- Title triggers for this niche: ' + n.triggers.join(' / ') + '. Use ONLY these triggers, not the triggers of another niche.',
    '- Title format: ' + n.titleFormat,
    '- Thumbnail rule: ' + n.thumbnailRule,
    '- Script structure: ' + n.scriptStructure,
    '- Visual / scene style: ' + n.visualStyle
  ];
  if (channelStyle && channelStyle !== 'auto') {
    lines.push('- Channel style: ' + channelStyle + '. Shape the script and the scene plan for this style (faceless = voiceover + visuals only, no presenter on screen; on-camera = presenter speaks to camera; mixed = presenter + B-roll; animated = drawn / animated visuals).');
  }
  if (tone && tone !== 'auto') {
    lines.push('- Tone override chosen by the creator: ' + tone + '. Use this tone instead of the niche default tone above.');
  }
  if (n.examples && n.examples.length) {
    lines.push('FEW-SHOT EXAMPLES IN THIS NICHE (copy the pattern, do not copy the words):');
    n.examples.forEach((e) => lines.push('- ' + e));
  }
  return lines.join('\n');
}
