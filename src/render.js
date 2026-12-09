import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { run, log } from './util.js';

const { width: W, height: H, fps: FPS } = config.render;
const TRANSITIONS = ['fade', 'smoothleft', 'circleopen', 'dissolve', 'smoothup', 'radial'];

/** Escape a path for use inside an FFmpeg filter argument. */
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

/** Cinematic camera move on a still (upscaled first so the movement is smooth, not jittery). */
function stillFilter(idx, camera, frames) {
  const n = Math.max(frames - 1, 1);
  const z = {
    zoom_in: `1+0.14*on/${n}`,
    zoom_out: `1.14-0.14*on/${n}`,
    pan_left: '1.12',
    pan_right: '1.12',
  }[camera] || `1+0.14*on/${n}`;
  const x = {
    pan_left: `(iw-iw/zoom)*(1-on/${n})`,
    pan_right: `(iw-iw/zoom)*on/${n}`,
  }[camera] || 'iw/2-(iw/zoom/2)';
  const y = 'ih/2-(ih/zoom/2)';
  return (
    `[${idx}:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},` +
    `zoompan=z='${z}':x='${x}':y='${y}':d=${frames}:s=${W}x${H}:fps=${FPS},setsar=1,format=yuv420p`
  );
}

/** Animated clip stretched (up to 1.8x slow motion) to fill its scene, then held on the last frame. */
function clipFilter(idx, seconds, clipDuration) {
  const stretch = Math.min(Math.max(seconds / clipDuration, 1), 1.8);
  return (
    `[${idx}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},` +
    `setpts=${stretch.toFixed(3)}*(PTS-STARTPTS),fps=${FPS},setsar=1,` +
    `tpad=stop_mode=clone:stop_duration=${seconds.toFixed(3)},trim=duration=${seconds.toFixed(3)},` +
    `setpts=PTS-STARTPTS,format=yuv420p`
  );
}

function pickMusic() {
  try {
    const files = fs.readdirSync(config.render.musicDir).filter((f) => /\.(mp3|m4a|wav|ogg)$/i.test(f));
    if (!files.length) return null;
    return path.join(config.render.musicDir, files[Math.floor(Math.random() * files.length)]);
  } catch {
    return null;
  }
}

/**
 * Render the final vertical reel in a single FFmpeg pass.
 * segments: [{ image, clip: { file, duration } | null, camera, voice: { file, duration }, duration }]
 * Each segment's `duration` is its share of the timeline; transitions overlap into the next one.
 */
export async function renderReel({ segments, captionsFile, silent = false, outFile }) {
  const X = config.render.transition;
  const args = ['-y', '-loglevel', 'error'];
  const filters = [];

  // Video inputs
  segments.forEach((seg) => args.push('-i', seg.clip ? seg.clip.file : seg.image));
  // Voice inputs
  const voiceBase = segments.length;
  const total0 = segments.reduce((s, seg) => s + seg.duration, 0);
  // Silent reels get one empty stereo track instead of the voice lines (music is added on Instagram)
  if (silent) args.push('-f', 'lavfi', '-t', total0.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
  else segments.forEach((seg) => args.push('-i', seg.voice.file));
  // Optional background music (never on silent reels)
  const music = silent ? null : pickMusic();
  const musicIdx = voiceBase + segments.length;
  if (music) args.push('-stream_loop', '-1', '-i', music);

  // Per-segment video, each extended by the transition overlap (except the last)
  segments.forEach((seg, i) => {
    const len = seg.duration + (i < segments.length - 1 ? X : 0);
    const frames = Math.round(len * FPS);
    filters.push(
      `${seg.clip ? clipFilter(i, len, seg.clip.duration) : stillFilter(i, seg.camera, frames)}[v${i}]`
    );
  });

  // Transition chain
  let last = 'v0';
  let offset = 0;
  for (let i = 1; i < segments.length; i++) {
    offset += segments[i - 1].duration;
    const out = `x${i}`;
    const t = TRANSITIONS[(i - 1) % TRANSITIONS.length];
    filters.push(`[${last}][v${i}]xfade=transition=${t}:duration=${X}:offset=${offset.toFixed(3)}[${out}]`);
    last = out;
  }
  const total = segments.reduce((s, seg) => s + seg.duration, 0);

  // Color grade, vignette and burned-in captions
  filters.push(
    `[${last}]eq=contrast=1.05:saturation=1.12,vignette=PI/6,` +
      (captionsFile ? `ass='${esc(captionsFile)}':fontsdir='${esc(config.render.fontsDir)}':shaping=complex,` : '') +
      'format=yuv420p[vout]'
  );

  // Voice track: each line placed at the start of its segment
  const lead = config.render.leadIn;
  if (silent) filters.push(`[${voiceBase}:a]anull[voice]`);
  else segments.forEach((seg, i) => {
    filters.push(
      `[${voiceBase + i}:a]aresample=48000,aformat=channel_layouts=stereo,` +
        `adelay=${Math.round(lead * 1000)}:all=1,apad,atrim=duration=${seg.duration.toFixed(3)}[a${i}]`
    );
  });
  if (!silent) filters.push(`${segments.map((_, i) => `[a${i}]`).join('')}concat=n=${segments.length}:v=0:a=1[voice]`);

  if (music) {
    filters.push(
      `[${musicIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${config.render.musicVolume},` +
        `atrim=duration=${total.toFixed(3)},afade=t=out:st=${Math.max(total - 1.5, 0).toFixed(3)}:d=1.5[music]`
    );
    filters.push('[voice][music]amix=inputs=2:duration=first:normalize=0[mix]');
  } else {
    filters.push('[voice]anull[mix]');
  }
  filters.push(silent ? '[mix]aresample=48000[aout]' : '[mix]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]');

  const tmp = outFile.replace(/\.mp4$/, '.part.mp4');
  args.push(
    '-filter_complex', filters.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-t', total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '192k',
    '-movflags', '+faststart',
    tmp
  );

  log(`Rendering ${segments.length} segments, ${total.toFixed(1)}s${music ? ' with music' : ''}`);
  await run('ffmpeg', args);
  fs.renameSync(tmp, outFile);
  return { file: outFile, duration: total };
}
