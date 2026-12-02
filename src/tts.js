import path from 'node:path';
import { config, ROOT } from './config.js';
import { run, probeDuration, sleep, log } from './util.js';

/** Remove characters TTS engines choke on (emoji, symbols), keep Devanagari, Latin and punctuation. */
export function cleanForSpeech(text) {
  return text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[*_#"“”«»<>{}[\]|~^]/g, '')
    .replace(/\.{2,}|…/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function edge(text, dest, voice = {}) {
  await run('edge-tts', [
    '--voice', voice.name || config.tts.edgeVoice,
    `--rate=${voice.rate || config.tts.edgeRate}`,
    `--pitch=${voice.pitch || '+0Hz'}`,
    '--text', text,
    '--write-media', dest,
  ]);
}

async function gtts(text, dest) {
  await run('gtts-cli', ['--lang', 'hi', '--output', dest, text]);
}

async function kokoro(text, dest) {
  await run('python3', [
    path.join(ROOT, 'scripts', 'kokoro_tts.py'),
    '--model-dir', config.tts.kokoroDir,
    '--voice', config.tts.kokoroVoice,
    '--out', dest,
    '--text', text,
  ]);
}

const PROVIDERS = {
  edge: { fn: edge, ext: 'mp3' },
  gtts: { fn: gtts, ext: 'mp3' },
  kokoro: { fn: kokoro, ext: 'wav' },
};

/** Provider order: the configured one first, then free fallbacks so one outage never kills a run. */
function providerChain() {
  const first = config.tts.provider;
  if (!PROVIDERS[first]) throw new Error(`Unknown TTS_PROVIDER: ${first}`);
  return first === 'kokoro' ? ['kokoro'] : [first, ...['edge', 'gtts'].filter((p) => p !== first)];
}

/** Speak one line and return { file, duration, provider }. */
/** voice: optional { name, rate, pitch } for edge-tts, set per style in config/series.json */
export async function speak(rawText, destBase, voice = {}) {
  const text = cleanForSpeech(rawText);
  if (!text) throw new Error('Nothing to speak after cleaning the text');
  let lastErr;
  for (const name of providerChain()) {
    const { fn, ext } = PROVIDERS[name];
    const dest = `${destBase}.${ext}`;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await fn(text, dest, voice);
        return { file: dest, duration: await probeDuration(dest), provider: name };
      } catch (e) {
        lastErr = e;
        const reason = e.message.split('\n').filter(Boolean).pop();
        log(`TTS ${name} attempt ${attempt} failed: ${reason}`);
        await sleep(3000 * attempt);
      }
    }
    log(`TTS ${name} gave up, trying next provider`);
  }
  throw lastErr;
}
