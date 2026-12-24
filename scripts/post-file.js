// Post an already made reel (from a dry run) to YouTube and Facebook, and record it in the history.
import fs from 'node:fs';
import { publishYouTube } from '../src/publish/youtube.js';
import { publishFacebook, publishFacebookStory } from '../src/publish/meta.js';
import { buildCaption } from '../src/run.js';
import { loadState, saveState, recordEpisode } from '../src/state.js';

const [file, episodeFile] = process.argv.slice(2);
if (!file || !episodeFile) throw new Error('Usage: node scripts/post-file.js <reel.mp4> <episode.json>');
const episode = JSON.parse(fs.readFileSync(episodeFile, 'utf8'));
const { caption, description, tags } = buildCaption(episode);
const posted = {};
try {
  posted.youtube = await publishYouTube({ file, episode, description, tags });
  console.log(`Posted to youtube ${JSON.stringify(posted.youtube)}`);
} catch (e) {
  console.error(`YouTube failed: ${e.message}`);
}
try {
  posted.facebook = await publishFacebook({ file, caption });
  console.log(`Posted to facebook ${JSON.stringify(posted.facebook)}`);
} catch (e) {
  console.error(`Facebook failed: ${e.message}`);
}
if (posted.facebook && process.env.FACEBOOK_STORY !== 'off') {
  try {
    posted.facebook_story = await publishFacebookStory({ file });
    console.log(`Posted to facebook_story ${JSON.stringify(posted.facebook_story)}`);
  } catch (e) {
    console.error(`Facebook story failed: ${e.message}`);
  }
}
if (!Object.keys(posted).length) process.exit(1);
const state = loadState();
recordEpisode(state, episode, { date: new Date().toISOString(), posted });
saveState(state);
