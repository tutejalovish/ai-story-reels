import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, series } from './config.js';
import { log, mapLimit, run, probeDuration } from './util.js';
import { loadState, saveState, nextEpisodePlan, standalonePlan, recordEpisode } from './state.js';
import { writeEpisode } from './story.js';
import { speak } from './tts.js';
import { makeSceneImage } from './images.js';
import { makeCheckedImage } from './review.js';
import { makeMotionClips } from './kaggleMotion.js';
import { makeParallaxClips } from './parallaxMotion.js';
import { writeCaptions } from './captions.js';
import { renderReel } from './render.js';
import { publishYouTube } from './publish/youtube.js';
import { publishInstagram, publishFacebook, publishFacebookStory } from './publish/meta.js';

const PUBLISHERS = {
  youtube: publishYouTube,
  instagram: publishInstagram,
  facebook: publishFacebook,
  facebook_story: publishFacebookStory,
};

function stamp() {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // IST
  return d.toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/^(\d{8})/, '$1_');
}

export function buildCaption(episode) {
  const style = series.styles.find((s) => s.id === episode.styleId);
  const tags = [...new Set([...(style?.hashtags || series.hashtags), ...(episode.totalParts === 1 ? [] : [`part${episode.part}`])])];
  const hashtagLine = tags.map((t) => `#${t}`).join(' ');
  return {
    caption: `${episode.caption}\n\n${hashtagLine}`,
    description: `${episode.caption}\n\n${episode.totalParts === 1 ? episode.title : `${episode.title} - Part ${episode.part}`}\n\n${hashtagLine}`,
    tags,
  };
}

export async function runEpisode({
  mock = false,
  post = true,
  advance = false,
  platforms = config.publish.platforms,
  standaloneStyle = null,
  topic = null,
} = {}) {
  const state = loadState();
  // Scheduled runs: skip when a series reel already went out in the last 16 hours
  if (process.env.SCHEDULED === 'true' && !standaloneStyle) {
    const last = state.history.filter((h) => !h.standalone && h.date).map((h) => Date.parse(h.date)).sort().pop();
    if (last && Date.now() - last < 16 * 3600 * 1000) {
      log(`A series reel was posted ${((Date.now() - last) / 3600000).toFixed(1)} hours ago, nothing to do`);
      return;
    }
  }
  const plan = standaloneStyle ? standalonePlan(state, standaloneStyle, topic) : nextEpisodePlan(state);

  // 1. Story and script
  const episode = await writeEpisode(plan, { mock });
  const dir = path.join(config.paths.output, `${stamp()}_${episode.standalone ? 'single' : `part${episode.part}`}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'episode.json'), JSON.stringify(episode, null, 2));
  log(`Episode: "${episode.title}" part ${episode.part}, style ${episode.styleId}, ${episode.scenes.length} scenes -> ${dir}`);

  // 2. Voiceover for every scene, plus the end card line
  const lines = [...episode.scenes.map((s) => s.narration), `${episode.end_text} ${episode.cta_text}`];
  const voices = await mapLimit(lines, 3, (text, i) => speak(text, path.join(dir, `voice_${i}`), plan.style.voice || {}));

  // Single-part stories must stay within one minute: speed the narration up a little if needed
  if (episode.totalParts === 1) {
    const { leadIn, tailPad } = config.render;
    const padding = voices.length * (leadIn + tailPad);
    const spoken = voices.reduce((sum, v) => sum + v.duration, 0);
    const limit = Number(process.env.MAX_REEL_SECONDS || 56);
    if (spoken + padding > limit) {
      const tempo = Math.min((spoken / (limit - padding)), 1.2);
      log(`Reel would be ${(spoken + padding).toFixed(1)}s, speeding narration by x${tempo.toFixed(2)}`);
      for (const v of voices) {
        const faster = v.file.replace(/(\.\w+)$/, '_fast$1');
        await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', v.file, '-filter:a', `atempo=${tempo.toFixed(3)}`, faster]);
        v.file = faster;
        v.duration = await probeDuration(faster);
      }
    }
  }

  // 3. Scene images, each checked by Gemini before use (regenerated when rejected)
  const images = [];
  for (let i = 0; i < episode.scenes.length; i++) {
    const scene = episode.scenes[i];
    const make = () => makeSceneImage(scene, i, path.join(dir, `scene_${i}.png`), episode.visualStyle);
    // Mock runs without a Gemini key (local tests) skip the check
    const check = !mock || config.story.geminiKey;
    images.push(check ? await makeCheckedImage(make, scene, i, episode.characters, series.styles.find((s) => s.id === episode.styleId)?.reviewRules) : await make());
  }

  // 3b. Motion (falls back to camera moves on stills on any failure)
  const { leadIn, tailPad, transition } = config.render;
  // Music-video styles: no voice-over or captions, every scene the same short length; music is added on Instagram
  const styleConf = series.styles.find((s) => s.id === episode.styleId) || {};
  const musicOnly = Boolean(styleConf.musicOnly);
  const sceneSec = styleConf.sceneSeconds || 3.2;
  const imageFiles = images.map((im) => im.file);
  let clips = null;
  if (config.motion.provider === 'parallax') {
    const seconds = voices.slice(0, episode.scenes.length).map((v) => (musicOnly ? sceneSec : leadIn + v.duration + tailPad) + transition + 0.2);
    clips = await makeParallaxClips(episode.scenes, imageFiles, seconds, dir);
  } else if (!mock && config.motion.provider === 'kaggle') {
    clips = await makeMotionClips(episode.scenes, imageFiles, dir, episode.characters);
    // Scenes whose video clip failed the check get sharp parallax motion instead of a plain still
    const missing = episode.scenes.map((_, i) => i).filter((i) => !clips?.[i]);
    if (missing.length) {
      const seconds = missing.map((i) => leadIn + voices[i].duration + tailPad + transition + 0.2);
      const filled = await makeParallaxClips(missing.map((i) => episode.scenes[i]), missing.map((i) => imageFiles[i]), seconds, dir);
      if (filled) {
        clips = clips || episode.scenes.map(() => null);
        missing.forEach((i, k) => { clips[i] = filled[k]; });
      }
    }
  }

  // 4. Timeline
  const segments = episode.scenes.map((scene, i) => ({
    kind: 'scene',
    narration: scene.narration,
    camera: scene.camera,
    image: images[i].file,
    clip: clips?.[i] || null,
    voice: voices[i],
    duration: musicOnly ? sceneSec : leadIn + voices[i].duration + tailPad,
  }));
  const endVoice = voices[voices.length - 1];
  if (!musicOnly) segments.push({
    kind: 'end',
    narration: '',
    camera: 'zoom_in',
    image: images[images.length - 1].file,
    voice: endVoice,
    duration: leadIn + endVoice.duration + 1.2,
  });
  let t = 0;
  for (const seg of segments) {
    seg.start = t;
    seg.voiceStart = t + leadIn;
    seg.voiceDuration = seg.voice.duration;
    t += seg.duration;
  }

  // 5. Captions and render
  const captionsFile = musicOnly ? null : writeCaptions(path.join(dir, 'captions.ass'), {
    segments,
    hookText: episode.part === 1 ? episode.hook_text : `${episode.hook_text}`,
    endText: episode.end_text,
    ctaText: episode.cta_text,
    totalDuration: t,
  });
  const video = await renderReel({ segments, captionsFile, silent: musicOnly, outFile: path.join(dir, 'reel.mp4') });
  log(`Reel ready: ${video.file} (${video.duration.toFixed(1)}s)`);

  const { caption, description, tags } = buildCaption(episode);
  fs.writeFileSync(path.join(dir, 'caption.txt'), caption);

  // 6. Publish (each platform independent, one failure does not stop the others)
  const posted = {};
  if (post) {
    // Every Facebook reel also goes to the Page story (FACEBOOK_STORY=off turns it off)
    const targets = [...platforms];
    if (targets.includes('facebook') && !targets.includes('facebook_story') && process.env.FACEBOOK_STORY !== 'off') {
      targets.push('facebook_story');
    }
    for (const p of targets) {
      const publisher = PUBLISHERS[p];
      if (!publisher) {
        log(`Unknown platform skipped: ${p}`);
        continue;
      }
      try {
        posted[p] = await publisher({ file: video.file, episode, caption, description, tags });
        log(`Posted to ${p}`, posted[p]);
      } catch (e) {
        posted[p] = { error: e.message };
        log(`Posting to ${p} failed: ${e.message}`);
      }
    }
  }
  fs.writeFileSync(path.join(dir, 'posted.json'), JSON.stringify(posted, null, 2));

  // 7. Advance the series only when the episode actually went out (or when forced with --advance)
  const anyPosted = Object.values(posted).some((r) => r && !r.error);
  if (!mock && (anyPosted || advance)) {
    recordEpisode(state, episode, { date: new Date().toISOString(), dir, posted });
    saveState(state);
  }
  return { episode, dir, video: video.file, posted };
}

// CLI entry
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const platformsArg = argv.find((a) => a.startsWith('--platforms='));
  const singleArg = argv.find((a) => a.startsWith('--single='));
  const topicArg = process.env.STORY_TOPIC || null;
  runEpisode({
    mock: argv.includes('--mock'),
    post: !argv.includes('--no-post'),
    advance: argv.includes('--advance'),
    platforms: platformsArg ? platformsArg.split('=')[1].split(',') : config.publish.platforms,
    standaloneStyle: singleArg ? singleArg.split('=')[1] : null,
    topic: topicArg,
  })
    .then((r) => log('Done', r ? r.video : '(nothing posted)'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
