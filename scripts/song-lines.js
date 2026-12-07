// Ask Gemini to listen to a song and list its sung sections with timestamps and a short summary of each
// (what the lines are about), so a reel can use the part that fits the pictures.
// Usage: node scripts/song-lines.js <audio file>
import fs from 'node:fs';
import { config } from '../src/config.js';

const file = process.argv[2];
if (!file) throw new Error('Usage: node scripts/song-lines.js <audio file>');
const data = fs.readFileSync(file).toString('base64');
const mime = file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/ogg';
const prompt = 'Listen to this Hindi/English song. Split it into short sung phrases of 4 to 12 seconds each (one or two lines each), covering the whole song. '
  + 'For each section give start and end time in seconds, the section type, the language, who is singing (male/female voice), '
  + 'and a short summary in English (max 12 words) of what the lines are about. Do not write out the lyrics. '
  + 'Mark with "love": true the sections that are about a boy and a girl / lovers / missing a partner. '
  + 'Answer only with JSON: [{"start":0,"end":0,"type":"","voice":"","language":"","summary":"","love":false}]';
const models = [config.story.geminiModel, 'gemini-3.7-flash', 'gemini-2.5-flash'];
for (const model of models) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.story.geminiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ inlineData: { mimeType: mime, data } }, { text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
    }),
  });
  const body = await res.json();
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  if (text) {
    console.log(`MODEL ${model}`);
    console.log(`SECTIONS ${text.replace(/\s+/g, ' ')}`);
    process.exit(0);
  }
  console.log(`FAIL ${model}: ${res.status} ${JSON.stringify(body.error || body).slice(0, 200)}`);
}
process.exit(1);
