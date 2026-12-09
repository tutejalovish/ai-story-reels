import fs from 'node:fs';
import path from 'node:path';
import { config, series, ROOT } from './config.js';
import { fetchJson, fetchRetry, extractJson, log } from './util.js';

const CAMERA_MOVES = ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'];

export function buildPrompt(plan) {
  const characterBlock = plan.characters
    ? `Recurring characters (reuse these exact descriptions in image prompts whenever they appear, and return them unchanged in "characters"):\n${Object.entries(
        plan.characters
      )
        .map(([name, desc]) => `- ${name}: ${desc}`)
        .join('\n')}`
    : `Invent 1 to 3 main characters that fit the genre. Give each a detailed, fixed visual description (age, face, hair, skin, clothes, colors; for animals: species, size, fur/feather colors, accessories) and return them in "characters". Reuse the exact description in every image prompt where that character appears.`;
  const isLast = plan.part === plan.totalParts;

  const continuity =
    plan.part === 1
      ? `Start a brand new story${plan.topic ? ` about this topic: ${plan.topic}` : ''}. Do not reuse these past titles: ${plan.pastTitles.slice(-30).join(', ') || 'none'}.`
      : `Continue the story "${plan.storyTitle}". What happened so far:\n${plan.previousParts.join('\n')}`;

  const ending = plan.totalParts === 1
    ? (plan.style.ending || 'End with a satisfying resolution and the clear spiritual or moral lesson.')
    : isLast
    ? 'This is the final part: resolve the mystery with a satisfying twist and a clear, warm moral.'
    : `End on a strong cliffhanger so viewers follow for part ${plan.part + 1}.`;

  return `You write viral short-form animated stories for ${plan.style.audience || series.audience}.
Channel: ${series.channelName}. Genre for this story: ${plan.style.genre}.
The art style is fixed by the system, so do not describe art style in image prompts; describe only the shot.${plan.style.notes ? `\nImportant for this genre: ${plan.style.notes}` : ''}
Narration language: ${series.language} (simple, spoken, emotional; Devanagari script).

${plan.totalParts === 1
  ? `${continuity}\nThis is a COMPLETE story told in one single reel, not a series: tell it fully from beginning to end. Never mention parts or "next part".`
  : `This is part ${plan.part} of ${plan.totalParts}. ${continuity}`}
${ending}

${characterBlock}

Rules:
- Exactly ${plan.scenes || series.scenesPerEpisode} scenes. ${plan.totalParts === 1 ? 'The whole reel must last 50 to 60 seconds: total narration of all scenes together 110 to 135 Hindi words (never more), hook and ending included.' : 'Total narration 25 to 40 seconds when spoken.'}
- Scene 1 must hook in the first 2 seconds (a surprising question, danger, or mystery).
- Each narration line: one or two short sentences, max 22 words.
- image_prompt: English, describes ONE cinematic shot (subject, action, emotion, setting, camera angle, lighting). Keep it simple for an image model: one main character, at most two, with one clear action; avoid hands touching another body, crowds and complex interactions. Include full character descriptions every time a character appears. No text in the image.
- motion_prompt: English, one short sentence describing what moves in the shot (character action, wind, light, camera).
- camera: one of ${CAMERA_MOVES.join(', ')}.
- hook_text: 2 to 4 word on-screen title in ${series.language}.
- caption: ${series.language} social caption, 1 to 2 lines, with a question to drive comments.
- youtube_title: catchy ${series.language} title under 70 characters, no hashtags.
- summary: 2 sentences in English describing what happened in this part (for continuity).

Reply with ONLY this JSON:
{
  "title": "story title in ${series.language}",
  "characters": { "Name": "fixed visual description in English" },
  "part": ${plan.part},
  "hook_text": "",
  "scenes": [{ "narration": "", "image_prompt": "", "motion_prompt": "", "camera": "zoom_in" }],
  "end_text": "${isLast ? 'short closing line (for example a short blessing or the lesson)' : 'short question like: what happened next?'} in ${series.language}",
  "cta_text": "${isLast ? 'नई कहानी के लिए फॉलो करें' : `भाग ${plan.part + 1} के लिए फॉलो करें`} (write it in ${series.language}, Devanagari)",
  "caption": "",
  "youtube_title": "",
  "summary": ""
}`;
}

async function askAnthropic(prompt) {
  const { anthropicKey, anthropicModel } = config.story;
  if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY is missing');
  const body = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': anthropicKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: anthropicModel,
      max_tokens: 4000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  return body.content.map((c) => c.text || '').join('');
}

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
let geminiModelInUse = null;

/** Available Flash text models for this key, newest first (full Flash before Flash-Lite). */
async function listFlashModels(key) {
  const list = await fetchJson(`${GEMINI_BASE}/models?pageSize=200&key=${key}`, {}, { retries: 2 });
  const names = (list.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n));
  const version = (n) => parseFloat(n.split('-')[1]);
  return names.sort((a, b) => (a.endsWith('lite') - b.endsWith('lite')) || version(b) - version(a));
}

async function callGemini(model, key, prompt, temperature = 1.0) {
  // prompt is plain text or a list of Gemini content parts (text and inline images)
  const parts = typeof prompt === 'string' ? [{ text: prompt }] : prompt;
  try {
    const res = await fetchRetry(
      `${GEMINI_BASE}/models/${model}:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature },
        }),
      },
      { retries: 1, baseDelay: 5000, timeoutMs: 90000 }
    );
    return { status: res.status, ok: res.ok, text: await res.text() };
  } catch (e) {
    // Retries exhausted on 503/429 or network errors: report as busy so another model is tried
    return { status: 503, ok: false, text: e.message };
  }
}

// Models that answered "daily quota used up" (free tier: about 20 requests per model per day)
const quotaDone = new Set();
let flashModels = null;

/**
 * Ask Gemini, moving through every available Flash model when one is overloaded, retired or out
 * of its free daily quota. preferLite starts with the Flash-Lite models (used by the image check,
 * so the bigger models stay free for writing stories).
 */
export async function askGemini(prompt, temperature = 1.0, { preferLite = false } = {}) {
  const { geminiKey, geminiModel } = config.story;
  if (!geminiKey) throw new Error('GEMINI_API_KEY is missing');
  if (!flashModels) flashModels = await listFlashModels(geminiKey).catch(() => []);
  const lite = flashModels.filter((m) => m.endsWith('lite'));
  const full = flashModels.filter((m) => !m.endsWith('lite'));
  const preferred = preferLite ? [...lite, geminiModelInUse, geminiModel, ...full] : [geminiModelInUse, geminiModel, ...full, ...lite];
  const order = [...new Set(preferred.filter(Boolean))].filter((m) => !quotaDone.has(m));

  let res = null;
  for (const model of order) {
    res = await callGemini(model, geminiKey, prompt, temperature);
    if (res.ok) {
      if (!preferLite) geminiModelInUse = model;
      const body = JSON.parse(res.text);
      return body.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
    }
    if (/per day|PerDay/i.test(res.text)) quotaDone.add(model);
    if (![404, 429, 503].includes(res.status)) break;
    log(`Gemini "${model}" failed (${res.status}${quotaDone.has(model) ? ', daily quota used up' : ''}), trying the next model`);
  }
  throw new Error(`Gemini HTTP ${res?.status}: ${(res?.text || 'no model available').slice(0, 800)}`);
}

function validate(ep, plan) {
  if (!ep.title || !Array.isArray(ep.scenes) || ep.scenes.length < 3) {
    throw new Error('Story JSON is missing title or scenes');
  }
  ep.part = plan.part;
  ep.totalParts = plan.totalParts;
  ep.standalone = Boolean(plan.standalone);
  ep.styleId = plan.style.id;
  ep.visualStyle = plan.style.visualStyle;
  // Keep established characters stable across parts; otherwise use what the model created
  ep.characters = plan.characters || (ep.characters && typeof ep.characters === 'object' ? ep.characters : {});
  ep.scenes = ep.scenes.map((s, i) => {
    if (!s.narration || !s.image_prompt) throw new Error(`Scene ${i + 1} is incomplete`);
    return {
      narration: s.narration.trim(),
      image_prompt: s.image_prompt.trim(),
      motion_prompt: (s.motion_prompt || '').trim(),
      camera: CAMERA_MOVES.includes(s.camera) ? s.camera : CAMERA_MOVES[i % CAMERA_MOVES.length],
    };
  });
  for (const key of ['hook_text', 'end_text', 'cta_text', 'caption', 'youtube_title', 'summary']) {
    ep[key] = (ep[key] || '').trim();
  }
  // On-screen text must be Hindi; replace English or instruction-like leftovers with a safe default
  const latinHeavy = (t) => (t.match(/[A-Za-z]/g) || []).length > (t.match(/[\u0900-\u097F]/g) || []).length;
  const isLast = plan.part === plan.totalParts;
  if (!ep.cta_text || latinHeavy(ep.cta_text) || /\(write it/i.test(ep.cta_text)) {
    ep.cta_text = isLast ? 'नई कहानी के लिए फॉलो करें' : `भाग ${plan.part + 1} के लिए फॉलो करें`;
  }
  if (latinHeavy(ep.end_text)) ep.end_text = isLast ? 'जय हो!' : 'आगे क्या हुआ?';
  if (latinHeavy(ep.hook_text)) ep.hook_text = ep.title;
  return ep;
}

export async function writeEpisode(plan, { mock = false } = {}) {
  if (mock) {
    const ep = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'mock-episode.json'), 'utf8'));
    return validate(ep, plan);
  }
  const prompt = buildPrompt(plan);
  const ask = config.story.provider === 'anthropic' ? askAnthropic : askGemini;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      log(`Writing story part ${plan.part} (attempt ${attempt}) via ${config.story.provider}`);
      return validate(extractJson(await ask(prompt)), plan);
    } catch (e) {
      lastErr = e;
      log(`Story attempt ${attempt} failed: ${e.message}`);
    }
  }
  throw lastErr;
}
