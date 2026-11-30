// Find a Gemini model that can make images on this (free) API key, and try one image.
import fs from 'node:fs';
import { config } from '../src/config.js';

const key = config.story.geminiKey;
const base = 'https://generativelanguage.googleapis.com/v1beta';
const list = await (await fetch(`${base}/models?pageSize=200&key=${key}`)).json();
const names = (list.models || []).map((m) => m.name.replace('models/', ''));
const candidates = names.filter((n) => /image|imagen/i.test(n));
console.log(`Image-capable models: ${candidates.join(', ') || 'none'}`);

const prompt = 'Stylized 2.5D cartoon illustration of Lord Hanuman, smiling and devoted, orange skin, golden crown and mace, '
  + 'snowy Himalayan peaks behind, warm sunrise light, vertical 9:16, no text';
for (const model of candidates.filter((n) => !/imagen/i.test(n))) {
  const res = await fetch(`${base}/models/${model}:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['IMAGE', 'TEXT'], imageConfig: { aspectRatio: '9:16' } },
    }),
  });
  const body = await res.json();
  const img = body.candidates?.[0]?.content?.parts?.find((p) => p.inlineData || p.inline_data);
  if (img) {
    const data = (img.inlineData || img.inline_data).data;
    fs.writeFileSync('gemini_test.png', Buffer.from(data, 'base64'));
    console.log(`OK ${model}: image ${Math.round(data.length * 0.75 / 1024)} KB`);
  } else {
    console.log(`FAIL ${model}: ${res.status} ${JSON.stringify(body.error || body).slice(0, 300)}`);
  }
}
for (const model of candidates.filter((n) => /imagen/i.test(n)).slice(0, 2)) {
  const res = await fetch(`${base}/models/${model}:predict?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '9:16' } }),
  });
  const body = await res.json();
  console.log(`${body.predictions ? 'OK' : 'FAIL'} ${model}: ${res.status} ${JSON.stringify(body.error || {}).slice(0, 300)}`);
}
