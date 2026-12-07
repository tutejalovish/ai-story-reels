import fs from 'node:fs';
import { config, series } from './config.js';
import { fetchRetry, fetchJson, run, log, sleep } from './util.js';

const { width: W, height: H } = config.render;

/** Full prompt with the series style so every scene looks like the same film. */
export function fullImagePrompt(scene, visualStyle) {
  // The scene comes first and the style adds no scenery of its own, so every picture shows its own setting
  return `${scene.image_prompt}. Main subject centered in frame. Art style: ${visualStyle || series.styles[0].visualStyle}`;
}

/**
 * Turn any image into a 1080x1920 vertical frame. Non-vertical images keep most of the
 * picture large in the middle, over a blurred, darkened copy that fills the rest.
 */
export async function toVertical(file) {
  const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]);
  const [w, h] = out.trim().split(',').map(Number);
  if (!w || !h || Math.abs(w / h - W / H) < 0.02) return;
  const tmp0 = file.replace(/\.(\w+)$/, '.vertical.png');
  // Portrait pictures close to 9:16 fill the whole screen (a small crop of the sides or top)
  if (w / h >= 0.45 && w / h <= 0.8) {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file,
      '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`, '-frames:v', '1', tmp0]);
    fs.renameSync(tmp0, file);
    return;
  }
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

/**
 * FLUX.2 [klein] 4B on Cloudflare: newer than schnell and makes true portrait pictures.
 * 768x1344 costs about 160 of the free 10,000 daily neurons, so roughly 60 pictures a day.
 */
async function cloudflareKlein(prompt, dest, seed) {
  const { cfAccountId, cfToken } = config.image;
  if (!cfAccountId || !cfToken) throw new Error('CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN missing');
  const form = new FormData();
  form.append('prompt', prompt.slice(0, 2000));
  form.append('width', '768');
  form.append('height', '1344');
  form.append('seed', String(seed));
  const res = await fetchRetry(
    `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`,
    { method: 'POST', headers: { Authorization: `Bearer ${cfToken}` }, body: form },
    { retries: 2, baseDelay: 5000, timeoutMs: 180000 }
  );
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} from Cloudflare klein: ${text.slice(0, 300)}`);
  const body = JSON.parse(text);
  const b64 = body.result?.image || body.image;
  if (!b64) throw new Error(`Cloudflare klein returned no image: ${text.slice(0, 300)}`);
  fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
  return { file: dest, remoteUrl: null };
}

/**
 * FLUX through Hugging Face Inference Providers (HF_TOKEN). Hugging Face picks a provider that serves
 * the model and bills the account's monthly free credits; when they run out it answers 402 and the
 * next provider in the chain runs.
 */
async function huggingface(prompt, dest, seed) {
  const { hfToken, hfModel, hfProvider } = config.image;
  if (!hfToken) throw new Error('HF_TOKEN missing');
  const { InferenceClient } = await import('@huggingface/inference');
  const client = new InferenceClient(hfToken);
  let blob;
  try {
    blob = await client.textToImage(
      {
        provider: hfProvider,
        model: hfModel,
        inputs: prompt.slice(0, 2000),
        parameters: { width: 768, height: 1344, num_inference_steps: 4, seed },
      },
      { outputType: 'blob' }
    );
  } catch (e) {
    const status = e.httpResponse?.status || e.response?.status || '';
    const body = e.httpResponse?.body ? JSON.stringify(e.httpResponse.body) : '';
    throw new Error(`Hugging Face HTTP ${status}: ${e.message} ${body}`.slice(0, 400));
  }
  fs.writeFileSync(dest, Buffer.from(await blob.arrayBuffer()));
  return { file: dest, remoteUrl: null };
}

/**
 * FLUX on a free Hugging Face ZeroGPU Space (HF_TOKEN gives the account's own daily GPU minutes).
 * Each Space in HF_SPACES is tried in turn; the endpoint that takes a "prompt" is used.
 */
async function hfSpace(prompt, dest, seed) {
  const { hfToken, hfSpaces } = config.image;
  if (!hfToken) throw new Error('HF_TOKEN missing');
  const { Client } = await import('@gradio/client');
  let lastErr;
  for (const space of hfSpaces) {
    try {
      const app = await Client.connect(space, { token: hfToken });
      const api = await app.view_api();
      const [endpoint, info] = Object.entries(api.named_endpoints || {})
        .find(([, e]) => e.parameters?.some((p) => p.parameter_name === 'prompt')) || [];
      if (!endpoint) throw new Error(`no prompt endpoint in ${space}`);
      const names = info.parameters.map((p) => p.parameter_name);
      const args = { prompt: prompt.slice(0, 1500) };
      if (names.includes('seed')) args.seed = seed;
      if (names.includes('randomize_seed')) args.randomize_seed = false;
      if (names.includes('width')) args.width = 768;
      if (names.includes('height')) args.height = 1344;
      if (names.includes('num_inference_steps')) args.num_inference_steps = 4;
      const result = await app.predict(endpoint, args);
      const out = Array.isArray(result.data) ? result.data[0] : result.data;
      const url = typeof out === 'string' ? out : out?.url;
      if (!url) throw new Error(`no image from ${space}: ${JSON.stringify(result.data).slice(0, 200)}`);
      const res = await fetchRetry(url, { headers: { Authorization: `Bearer ${hfToken}` } }, { retries: 2, baseDelay: 4000, timeoutMs: 120000 });
      if (!res.ok) throw new Error(`HTTP ${res.status} downloading the image from ${space}`);
      fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
      return { file: dest, remoteUrl: null };
    } catch (e) {
      lastErr = new Error(`HF Space ${space}: ${String(e?.message || JSON.stringify(e)).slice(0, 300)}`);
      log(lastErr.message);
    }
  }
  throw lastErr;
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

/**
 * Pollinations with the account's own secret key: no logo and no per-IP limit. Only the free
 * "flux" model is used; when the free pollen runs out the request fails and the next provider runs.
 */
async function pollinationsKey(prompt, dest, seed, index) {
  const key = config.image.pollinationsKey;
  // Alternate models on retries: a picture one model keeps getting wrong often works on the other
  const models = config.image.pollinationsModels;
  const model = models[((attemptsPerScene.get(index) || 1) - 1) % models.length];
  if (!key) throw new Error('POLLINATIONS_API_KEY missing');
  const url =
    `https://gen.pollinations.ai/image/${encodeURIComponent(prompt.slice(0, 1500))}` +
    `?model=${model}&width=1080&height=1920&seed=${seed}&safe=true&nologo=true&enhance=false`;
  const res = await fetchRetry(url, { headers: { Authorization: `Bearer ${key}` } }, { retries: 2, baseDelay: 8000, timeoutMs: 180000 });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !type.startsWith('image/')) {
    throw new Error(`Pollinations HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return { file: dest, remoteUrl: null };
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

const PROVIDERS = { 'cloudflare-klein': cloudflareKlein, cloudflare, huggingface, 'hf-space': hfSpace, 'pollinations-key': pollinationsKey, pollinations, placeholder };

/** Configured provider first; free providers fall back to Pollinations. "auto" picks the best free one. */
function providerChain() {
  const p = config.image.provider;
  const hasCloudflare = Boolean(config.image.cfAccountId && config.image.cfToken);
  // Pollinations is only a keyless fallback for local tests: its free output can be off-prompt
  // or unsafe, so a channel with Cloudflare keys never publishes it. When Cloudflare fails
  // (for example the daily free quota is used up) the episode stops instead of posting.
  // A keyed Pollinations account (no logo) is the backup when Cloudflare's daily quota is used up;
  // the Gemini image check still reviews every picture before it can be posted.
  const hasPollinationsKey = Boolean(config.image.pollinationsKey);
  if (p === 'auto') {
    // FLUX.2 klein (portrait, free daily quota) first; Pollinations only while its small free
    // balance lasts; FLUX schnell squares (shown with blurred bars) as the last resort
    const chain = [];
    if (hasCloudflare) chain.push('cloudflare-klein');
    // Hugging Face free credits are the backup when Cloudflare's daily quota is used up
    if (config.image.hfToken) chain.push('hf-space', 'huggingface');
    if (hasPollinationsKey) chain.push('pollinations-key');
    if (hasCloudflare) chain.push('cloudflare');
    return chain.length ? chain : ['pollinations'];
  }
  if (!PROVIDERS[p]) throw new Error(`Unknown IMAGE_PROVIDER: ${p}`);
  return [p];
}

// Providers that said their free quota is used up are skipped for the rest of the run
const exhausted = new Set();
const attemptsPerScene = new Map();

export async function makeSceneImage(scene, index, dest, visualStyle) {
  // A new seed on every retry, so a rejected picture is not made again identically
  const attempt = (attemptsPerScene.get(index) || 0) + 1;
  attemptsPerScene.set(index, attempt);
  const seed = series.seed + index + (attempt - 1) * 1000;
  let lastErr;
  // From the third attempt on, start with the other provider: one model may keep failing a scene
  let chain = providerChain();
  if (attempt >= 3 && chain.length > 1) chain = [...chain.slice(1), chain[0]];
  for (const name of chain) {
    if (exhausted.has(name)) continue;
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
      if (/daily free allocation|HTTP 402|insufficient|balance|ZeroGPU runs limit|pre-paid credits/i.test(e.message)) {
        exhausted.add(name);
        // Both Cloudflare models share one daily quota
        if (/daily free allocation/i.test(e.message)) ['cloudflare', 'cloudflare-klein'].forEach((n) => exhausted.add(n));
      }
    }
  }
  throw lastErr;
}
