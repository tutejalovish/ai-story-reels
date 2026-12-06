// Make 16:9 character reference sheet candidates (Cloudflare FLUX.2 klein + Gemini image models).
// Usage: node scripts/character-sheet.js <out dir>
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';

const out = process.argv[2] || 'sheet_out';
fs.mkdirSync(out, { recursive: true });

const PROMPT = `Character reference sheet for an animated romantic film, wide 16:9 horizontal layout, plain warm cream background, no text, no letters, no labels.
Two characters, each shown in a row of three full-body poses: front view, three-quarter view and side view, plus a row of three small head-and-shoulder expression close-ups for each (shy smile, laughing, soft lovestruck).
HIM (left half): a 23-year-old Indian young man, soft messy black hair, warm brown skin, kind dark eyes, cream shirt with rolled-up sleeves.
HER (right half): a 22-year-old Indian young woman, long flowing dark hair, big expressive eyes, a small gold jhumka earring, mustard-yellow kurta with a deep red dupatta.
Exactly the same faces and outfits in every pose.
Style: modern Japanese anime feature-film look, crisp clean line art with soft cel shading, richly detailed, dramatic golden-hour lighting, glowing warm light, high colour contrast of deep crimson red against bright golden yellow, vivid saturated colours, deep shadows, emotional, romantic, hopeful.
Perfect hands with five fingers, clean natural faces, no watermark, no logo, no chibi, no flat cartoon, no 3D render.`;

async function klein(seed, dest) {
  const { cfAccountId, cfToken } = config.image;
  const form = new FormData();
  form.append('prompt', PROMPT);
  form.append('width', '1344');
  form.append('height', '768');
  form.append('seed', String(seed));
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
    { method: 'POST', headers: { Authorization: `Bearer ${cfToken}` }, body: form });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  const b64 = JSON.parse(text).result?.image;
  if (!b64) throw new Error('no image');
  fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
}

if (process.argv[3] === 'strips') {
  const STYLE = 'modern Japanese anime feature-film look, crisp clean line art with soft cel shading, richly detailed, dramatic golden-hour lighting, '
    + 'warm glowing light, high colour contrast of deep crimson red against bright golden yellow, vivid saturated colours, emotional, romantic, hopeful, '
    + 'perfect hands with five fingers, clean natural faces, no text, no letters, no watermark, no chibi, no flat cartoon, no 3D render';
  const who = {
    him: 'a 23-year-old Indian young man, soft messy black hair, warm brown skin, kind dark eyes, cream shirt with rolled-up sleeves, dark trousers',
    her: 'a 22-year-old Indian young woman, long flowing dark hair, big expressive eyes, a small gold jhumka earring, mustard-yellow kurta with a deep red dupatta over her shoulders, churidar',
  };
  async function strip(prompt, seed, dest) {
    const { cfAccountId, cfToken } = config.image;
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', '1920');
    form.append('height', '512');
    form.append('seed', String(seed));
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
      { method: 'POST', headers: { Authorization: `Bearer ${cfToken}` }, body: form });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
    fs.writeFileSync(dest, Buffer.from(JSON.parse(text).result.image, 'base64'));
  }
  for (const [name, d] of Object.entries(who)) {
    for (const seed of [5, 66, 777]) {
      const prompt = `Character model sheet strip on a plain warm cream background, one single character only: ${d}. `
        + 'Left to right: full-body front view, full-body three-quarter view, full-body side view, then three head close-up expressions (shy smile, laughing, soft lovestruck). '
        + `The same face and outfit in every drawing, evenly spaced, nothing else. Style: ${STYLE}`;
      try { await strip(prompt, seed, path.join(out, `${name}_${seed}.png`)); console.log(`${name} ${seed}: ok`); } catch (e) { console.log(`${name} ${seed}: ${e.message}`); }
    }
  }
  process.exit(0);
}

for (const seed of [11, 222, 3333]) {
  const dest = path.join(out, `klein_${seed}.png`);
  try { await klein(seed, dest); console.log(`klein ${seed}: ok`); } catch (e) { console.log(`klein ${seed}: ${e.message}`); }
}

const key = config.story.geminiKey;
const base = 'https://generativelanguage.googleapis.com/v1beta';
if (key) {
  const list = await (await fetch(`${base}/models?pageSize=200&key=${key}`)).json();
  const models = (list.models || []).map((m) => m.name.replace('models/', '')).filter((n) => /image/i.test(n) && !/imagen/i.test(n));
  console.log(`Gemini image models: ${models.join(', ') || 'none'}`);
  for (const model of models.slice(0, 2)) {
    for (let i = 0; i < 2; i++) {
      const res = await fetch(`${base}/models/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: PROMPT }] }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: '16:9' } } }),
      });
      const body = await res.json();
      const img = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
      if (img) {
        fs.writeFileSync(path.join(out, `gemini_${model.replace(/[^\w]/g, '_')}_${i}.png`), Buffer.from((img.inlineData || img.inline_data).data, 'base64'));
        console.log(`gemini ${model} ${i}: ok`);
      } else console.log(`gemini ${model} ${i}: ${res.status} ${JSON.stringify(body.error || body).slice(0, 150)}`);
    }
  }
}
