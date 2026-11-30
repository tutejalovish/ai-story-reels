import fs from 'node:fs';
import { config, series } from './config.js';
import { fetchRetry, fetchJson, run, log, sleep } from './util.js';

const { width: W, height: H } = config.render;

/** Full prompt with the series style so every scene looks like the same film. */
export function fullImagePrompt(scene, visualStyle) {
  return `${scene.image_prompt}. Main subject centered in frame. ${visualStyle || series.styles[0].visualStyle}`;
}

/**
 * Turn any image into a 1080x1920 vertical frame. Non-vertical images keep most of the
 * picture large in the middle, over a blurred, darkened copy that fills the rest.
 */
export async function toVertical(file) {
  const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]);
  const [w, h] = out.trim().split(',').map(Number);
  if (!w || !h || Math.abs(w / h - W / H) < 0.02) return;
  const fgH = Math.round(H * 0.72);
  const tmp = file.replace(/\.(\w+)$/, '.vertical.png');
  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', file,
    '-filter_complex',
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=40:2,eq=brightness=-0.12[bg];` +
      `[0:v]scale=-2:${fgH},crop='min(iw,${W})':${fgH}[fg];` +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2`,
    '-frames:v', '1', tmp,
  ]);
  fs.renameSync(tmp, file);
}

async function cloudflare(prompt, dest) {
  const { cfAccountId, cfToken, cfModel } = config.image;
  if (!cfAccountId || !cfToken) throw new Error('CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN missing');
  const body = await fetchJson(
    `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/${cfModel}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfToken}`, 'Content-Type': 'application/json' },
      // FLUX schnell is distilled for 1-4 steps; each extra step costs about 9.6 neurons of the free daily 10k
      body: JSON.stringify({ prompt: prompt.slice(0, 2000), steps: Number(process.env.CF_STEPS || 4) }),
    },
    { retries: 3, baseDelay: 5000, timeoutMs: 180000 }
  );
  const b64 = body.result?.image || body.image;
  if (!b64) throw new Error(`Cloudflare returned no image: ${JSON.stringify(body).slice(0, 300)}`);
  fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
  return { file: dest, remoteUrl: null };
}

// Keyless Pollinations allows one request at a time with a gap of about 45s per IP.
let lastPollinations = 0;
async function pollinations(prompt, dest, seed) {
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 1500))}` +
    `?width=768&height=1365&model=flux&nologo=true&seed=${seed}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const wait = lastPollinations + 47000 - Date.now();
    if (wait > 0) await sleep(wait);
    lastPollinations = Date.now();
    const res = await fetchRetry(url, {}, { retries: 1, baseDelay: 10000, timeoutMs: 180000 });
    if (res.ok) {
      fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      return { file: dest, remoteUrl: null };
    }
    const retryAfter = Number(res.headers.get('retry-after')) || 60;
    log(`Pollinations HTTP ${res.status}, waiting ${retryAfter}s (attempt ${attempt})`);
    await sleep(Math.min(retryAfter, 180) * 1000);
  }
  throw new Error('Pollinations kept refusing (rate limit). Use IMAGE_PROVIDER=cloudflare.');
}

/** Offline test image: a colored gradient with the scene number. */
async function placeholder(_prompt, dest, _seed, index) {
  const hues = ['#1d3557', '#6a4c93', '#2a9d8f', '#e76f51', '#264653', '#8338ec', '#3a0ca3'];
  const c1 = hues[index % hues.length];
  const c2 = hues[(index + 3) % hues.length];
  await run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `gradients=s=1080x1920:c0=${c1}:c1=${c2}:x0=0:y0=0:x1=1080:y1=1920:d=1`,
    '-vf', `drawtext=text='SCENE ${index + 1}':fontcolor=white@0.5:fontsize=120:x=(w-tw)/2:y=600`,
    '-frames:v', '1', dest,
  ]);
  return { file: dest, remoteUrl: null };
}

const PROVIDERS = { cloudflare, pollinations, placeholder };

/** Configured provider first; free providers fall back to Pollinations. "auto" picks the best free one. */
function providerChain() {
  const p = config.image.provider;
  const hasCloudflare = Boolean(config.image.cfAccountId && config.image.cfToken);
  // Pollinations is only a keyless fallback for local tests: its free output can be off-prompt
  // or unsafe, so a channel with Cloudflare keys never publishes it. When Cloudflare fails
  // (for example the daily free quota is used up) the episode stops instead of posting.
  if (p === 'auto') return hasCloudflare ? ['cloudflare'] : ['pollinations'];
  if (!PROVIDERS[p]) throw new Error(`Unknown IMAGE_PROVIDER: ${p}`);
  return [p];
}

export async function makeSceneImage(scene, index, dest, visualStyle) {
  const seed = series.seed + index;
  let lastErr;
  for (const name of providerChain()) {
    try {
      log(`Image ${index + 1} via ${name}`);
      const result = await PROVIDERS[name](fullImagePrompt(scene, visualStyle), dest, seed, index);
      if (!fs.existsSync(dest) || fs.statSync(dest).size < 5000) {
        throw new Error(`Image ${index + 1} looks empty or broken`);
      }
      await toVertical(dest);
      return result;
    } catch (e) {
      lastErr = e;
      log(`Image ${index + 1} via ${name} failed: ${e.message.slice(0, 300)}`);
    }
  }
  throw lastErr;
}
