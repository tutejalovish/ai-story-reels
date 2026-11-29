// Check the image reviewer on the reel in the 'preview' branch: one frame per scene.
import fs from 'node:fs';
import path from 'node:path';
import { reviewImage } from '../src/review.js';
import { run, probeDuration } from '../src/util.js';

const dir = process.argv[2];
const episode = JSON.parse(fs.readFileSync(path.join(dir, 'episode.json'), 'utf8'));
const reel = path.join(dir, 'reel.mp4');
const total = await probeDuration(reel);
const n = episode.scenes.length;
for (let i = 0; i < n; i++) {
  const frame = path.join(dir, `frame_${i}.jpg`);
  const t = ((i + 0.5) * total) / (n + 1);
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(t), '-i', reel, '-frames:v', '1', frame]);
  const v = await reviewImage(frame, episode.scenes[i], episode.characters);
  console.log(`Scene ${i + 1} at ${t.toFixed(1)}s: ${v.ok ? 'OK' : 'REJECTED'} ${v.problems.join('; ')}`);
}
