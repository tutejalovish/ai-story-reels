import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const series = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'series.json'), 'utf8'));

// Empty values (e.g. unset GitHub secrets) fall back to the default.
const env = (key, fallback = '') => (process.env[key] || '').trim() || fallback;

export const config = {
  story: {
    provider: env('STORY_PROVIDER', 'gemini'),
    anthropicKey: env('ANTHROPIC_API_KEY'),
    anthropicModel: env('ANTHROPIC_MODEL', 'claude-sonnet-5-5'),
    geminiKey: env('GEMINI_API_KEY'),
    geminiModel: env('GEMINI_MODEL', 'gemini-3.8-flash'),
  },
  image: {
    provider: env('IMAGE_PROVIDER', 'auto'),
    cfAccountId: env('CLOUDFLARE_ACCOUNT_ID'),
    cfToken: env('CLOUDFLARE_API_TOKEN'),
    cfModel: env('CLOUDFLARE_IMAGE_MODEL', '@cf/black-forest-labs/flux-1-schnell'),
    pollinationsKey: env('POLLINATIONS_API_KEY'),
    hfToken: env('HF_TOKEN'),
    hfModel: env('HF_IMAGE_MODEL', 'black-forest-labs/FLUX.1-schnell'),
    hfProvider: env('HF_IMAGE_PROVIDER', 'auto'),
    hfSpaces: env('HF_SPACES', 'black-forest-labs/FLUX.1-schnell,evalstate/flux1_schnell').split(',').map((s) => s.trim()).filter(Boolean),
    pollinationsModels: env('POLLINATIONS_MODELS', 'flux,zimage').split(',').map((m) => m.trim()).filter(Boolean),
  },
  motion: {
    // parallax (2.5D depth motion on the CPU, sharp) | kaggle (free GPU, LTX-Video) | none (camera moves on stills)
    provider: env('MOTION_PROVIDER', 'parallax'),
    depthModel: env('DEPTH_MODEL', path.join(ROOT, 'models', 'depth-anything-v2-small.onnx')),
    kaggleUser: env('KAGGLE_USERNAME'),
    kaggleToken: env('KAGGLE_API_TOKEN') || env('KAGGLE_KEY'),
    // ltx (LTX-Video 2B, fast but soft) | wan (Wan 2.2 TI2V 5B, real character motion, slower)
    engine: env('MOTION_ENGINE', 'ltx'),
    ltxModel: env('LTX_MODEL', 'Lightricks/LTX-Video'),
    wanModel: env('WAN_MODEL', 'Wan-AI/Wan2.2-TI2V-5B-Diffusers'),
    ...(env('MOTION_ENGINE', 'ltx') === 'wan'
      ? { width: 480, height: 832, frames: 81, fps: 24, steps: Number(env('WAN_STEPS', '20')), guidance: 5 }
      : { width: 544, height: 960, frames: 97, fps: 24, steps: Number(env('LTX_STEPS', '20')), guidance: 3 }),
    timeoutMin: Number(env('KAGGLE_TIMEOUT_MIN', '75')),
  },
  tts: {
    provider: env('TTS_PROVIDER', 'edge'),
    edgeVoice: env('EDGE_VOICE', 'hi-IN-MadhurNeural'),
    edgeRate: env('EDGE_RATE', '+5%'),
    kokoroDir: path.resolve(ROOT, env('KOKORO_MODEL_DIR', './models')),
    kokoroVoice: env('KOKORO_VOICE', 'hm_omega'),
  },
  publish: {
    platforms: env('PLATFORMS', 'youtube,instagram,facebook')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    youtube: {
      clientId: env('YOUTUBE_CLIENT_ID'),
      clientSecret: env('YOUTUBE_CLIENT_SECRET'),
      refreshToken: env('YOUTUBE_REFRESH_TOKEN'),
      privacy: env('YOUTUBE_PRIVACY', 'public'),
    },
    meta: {
      graphVersion: env('GRAPH_API_VERSION', 'v21.0'),
      pageToken: env('META_PAGE_ACCESS_TOKEN'),
      pageId: env('FACEBOOK_PAGE_ID'),
      igUserId: env('INSTAGRAM_USER_ID'),
    },
  },
  review: {
    // Gemini looks at every scene image before posting (nudity, disrespect, text, wrong subject)
    enabled: env('REVIEW_IMAGES', 'on') !== 'off',
    attempts: Number(env('REVIEW_ATTEMPTS', '5')),
  },
  render: {
    width: 1080,
    height: 1920,
    fps: 30,
    transition: 0.5,
    leadIn: 0.3,
    tailPad: 0.45,
    fontsDir: path.join(ROOT, 'assets', 'fonts'),
    fontName: 'Noto Sans Devanagari ExtraBold',
    musicDir: path.join(ROOT, 'assets', 'music'),
    musicVolume: 0.12,
  },
  schedule: {
    cron: env('POST_CRON', '0 18 * * *'),
    timezone: 'Asia/Kolkata',
  },
  paths: {
    output: path.join(ROOT, 'output'),
    state: path.join(ROOT, 'data', 'state.json'),
  },
};
