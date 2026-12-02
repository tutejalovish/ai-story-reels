import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { run, sleep, log, probeDuration } from './util.js';
import { reviewImage } from './review.js';

const NEGATIVE =
  'worst quality, blurry, jittery, distorted face, deformed hands, extra limbs, text, watermark, flicker';

const kaggle = (args) => run('kaggle', args, { env: process.env });

/**
 * Video models sometimes melt faces, stretch bodies or drift into a blurry zoom. Gemini checks
 * frames from the middle and the end of every clip; a rejected clip falls back to the clean still.
 */
async function clipLooksGood(clip, scene, duration, characters) {
  for (const t of [duration / 2, Math.max(duration - 0.2, 0)]) {
    const frame = `${clip}.check.jpg`;
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t.toFixed(2), '-i', clip, '-frames:v', '1', frame]);
    try {
      const v = await reviewImage(frame, scene, characters, CLIP_RULES);
      if (!v.ok) return { ok: false, why: v.problems.join('; ') };
    } catch (e) {
      return { ok: false, why: `check unavailable: ${e.message.slice(0, 120)}` };
    } finally {
      fs.rmSync(frame, { force: true });
    }
  }
  return { ok: true };
}

const CLIP_RULES = `This picture is one frame of a short AI animation made from the scene image.
Also REJECT it if faces or bodies look melted, smeared, stretched or warped, if the frame is very blurry,
or if the main character has lost its shape. Normal motion blur on a small moving part is fine.`;

/** Scale and compress a scene image to the model's input size before embedding it. */
async function encodeImage(file, w, h) {
  const tmp = `${file}.motion.jpg`;
  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', file,
    '-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`,
    '-q:v', '3', '-frames:v', '1', tmp,
  ]);
  const b64 = fs.readFileSync(tmp).toString('base64');
  fs.unlinkSync(tmp);
  return b64;
}

function motionPrompt(scene) {
  const move = scene.motion_prompt || 'subtle natural movement, characters breathe and blink';
  return `${move}. ${scene.image_prompt}. animated film, smooth motion, consistent characters, cinematic lighting`;
}

/**
 * Animate every scene image on a free Kaggle GPU with LTX-Video.
 * Returns an array of clip paths (null where a clip could not be made), or null when
 * motion is off or Kaggle fails — the renderer then uses camera moves on the stills.
 */
export async function makeMotionClips(scenes, imageFiles, dir, characters = null) {
  const m = config.motion;
  if (m.provider !== 'kaggle') return null;
  if (!m.kaggleUser || !m.kaggleToken) {
    log('Motion skipped: KAGGLE_USERNAME / KAGGLE_API_TOKEN not set');
    return null;
  }

  try {
    const slug = 'story-reel-motion';
    const kernelId = `${m.kaggleUser}/${slug}`;
    const jobDir = path.join(dir, 'kaggle_job');
    const outDir = path.join(dir, 'kaggle_out');
    fs.mkdirSync(jobDir, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    const job = {
      engine: m.engine,
      model: m.engine === 'wan' ? m.wanModel : m.ltxModel,
      width: m.width,
      height: m.height,
      num_frames: m.frames,
      fps: m.fps,
      steps: m.steps,
      // Leave time for model download (~8 min) and output transfer inside the overall timeout
      deadline_s: Math.max(m.timeoutMin - 20, 10) * 60,
      // The kernel exits by itself at this point, so it always finishes before the launcher gives up
      hard_limit_s: Math.max(m.timeoutMin - 8, 12) * 60,
      guidance: m.guidance,
      seed: 4242,
      negative_prompt: NEGATIVE,
      scenes: await Promise.all(
        scenes.map(async (scene, i) => ({
          prompt: motionPrompt(scene),
          image_b64: await encodeImage(imageFiles[i], m.width, m.height),
        }))
      ),
    };
    const template = fs.readFileSync(path.join(ROOT, 'kaggle', 'motion_kernel.py'), 'utf8');
    fs.writeFileSync(path.join(jobDir, 'motion.py'), template.replace('__JOB_JSON__', JSON.stringify(job).replace(/'/g, '\\u0027')));
    fs.writeFileSync(
      path.join(jobDir, 'kernel-metadata.json'),
      JSON.stringify(
        {
          id: kernelId,
          title: slug,
          code_file: 'motion.py',
          language: 'python',
          kernel_type: 'script',
          is_private: true,
          enable_gpu: true,
          enable_internet: true,
          dataset_sources: [],
          competition_sources: [],
          kernel_sources: [],
        },
        null,
        2
      )
    );

    log(`Pushing motion job to Kaggle (${scenes.length} clips, ${m.width}x${m.height})`);
    log((await kaggle(['kernels', 'push', '-p', jobDir])).trim());

    // Wait for the kernel to finish
    const started = Date.now();
    let status = '';
    while (Date.now() - started < m.timeoutMin * 60 * 1000) {
      await sleep(Number(process.env.KAGGLE_POLL_MS || 30000));
      try {
        status = (await kaggle(['kernels', 'status', kernelId])).trim();
      } catch (e) {
        log(`Kaggle status check failed: ${e.message.slice(0, 200)}`);
        continue;
      }
      if (/complete/i.test(status) || /error|cancel/i.test(status)) break;
      // The free GPU queue can be long; do not hold the daily post for it
      if (/queued/i.test(status) && Date.now() - started > Number(process.env.KAGGLE_QUEUE_MIN || 15) * 60 * 1000) {
        log('Kaggle GPU still queued, giving up on motion for this episode');
        break;
      }
    }
    log(`Kaggle kernel status: ${status}`);

    await kaggle(['kernels', 'output', kernelId, '-p', outDir]).catch((e) =>
      log(`Kaggle output download failed: ${e.message.slice(0, 300)}`)
    );
    const logFile = fs.readdirSync(outDir).find((f) => f.endsWith('.log'));
    if (!/complete/i.test(status)) {
      if (/running|queued/i.test(status)) {
        // Do not leave a stuck run burning the weekly free GPU hours; the next push recreates it
        await kaggle(['kernels', 'delete', '-y', kernelId]).catch(() => {});
        log('Stopped the unfinished Kaggle run');
      }
      if (logFile) log(`Kaggle log tail:\n${fs.readFileSync(path.join(outDir, logFile), 'utf8').slice(-3000)}`);
      throw new Error(`Kaggle job did not complete (${status || 'timeout'})`);
    }

    const clips = [];
    for (let i = 0; i < scenes.length; i++) {
      const file = path.join(outDir, `clip_${i}.mp4`);
      if (fs.existsSync(file) && fs.statSync(file).size > 10000) {
        const duration = await probeDuration(file);
        const check = await clipLooksGood(file, scenes[i], duration, characters);
        if (check.ok) {
          clips.push({ file, duration });
        } else {
          log(`Clip ${i + 1} rejected (${check.why}), using the still image`);
          clips.push(null);
        }
      } else {
        clips.push(null);
      }
    }
    const made = clips.filter(Boolean).length;
    log(`Motion clips ready: ${made}/${scenes.length}`);
    if (made < scenes.length && logFile) {
      // Show why clips are missing: the kernel prints its own [motion] lines and tracebacks
      const text = fs.readFileSync(path.join(outDir, logFile), 'utf8');
      const lines = text.split('\n').filter((l) => /\[motion\]|Error|error|Traceback|CUDA|memory/.test(l));
      log(`Kaggle log (filtered):\n${lines.slice(-40).join('\n').slice(-4000)}`);
    }
    return clips;
  } catch (e) {
    // The useful part of a Python traceback is at the end
    log(`Motion failed, using camera moves instead: ${e.message.slice(0, 120)} ... ${e.message.slice(-700)}`);
    return null;
  }
}
