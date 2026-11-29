// Post an existing reel file to the Facebook Page, with the caption of an episode file.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { publishFacebook } from '../src/publish/meta.js';
import { buildCaption } from '../src/run.js';

const file = process.argv[2];
const episodeFile = process.argv[3] || path.join(ROOT, 'examples', 'mock-episode.json');
if (!file || !fs.existsSync(file)) throw new Error('Usage: node scripts/facebook-post-file.js <video.mp4> [episode.json]');
const episode = JSON.parse(fs.readFileSync(episodeFile, 'utf8'));
const { caption } = buildCaption(episode);
const res = await publishFacebook({ file, caption });
console.log(`Facebook reel posted: ${res.id}`);
