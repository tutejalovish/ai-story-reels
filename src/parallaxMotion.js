import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.js';
import { run, log, probeDuration, mapLimit } from './util.js';

const SCRIPT = path.join(ROOT, 'scripts', 'parallax.py');

/**
 * Free 2.5D motion on the CPU: each still gets a depth-based parallax camera move.
 * The clips stay as sharp as the images. Returns [{ file, duration }] or null on failure.
 */
export async function makeParallaxClips(scenes, imageFiles, seconds, dir) {
  const model = config.motion.depthModel && fs.existsSync(config.motion.depthModel) ? config.motion.depthModel : '';
  log(`Parallax motion for ${scenes.length} scenes (${model ? 'depth model' : 'simple depth guess'})`);
  try {
    return await mapLimit(scenes, 2, async (scene, i) => {
      const out = path.join(dir, `parallax_${path.basename(imageFiles[i], path.extname(imageFiles[i]))}.mp4`);
      const args = [SCRIPT, imageFiles[i], out, seconds[i].toFixed(2), scene.camera || 'zoom_in'];
      if (model) args.push(model);
      await run('python3', args);
      return { file: out, duration: await probeDuration(out) };
    });
  } catch (e) {
    log(`Parallax motion failed, using camera moves on stills: ${e.message.slice(0, 300)}`);
    return null;
  }
}
