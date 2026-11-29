import fs from 'node:fs';
import { config } from './config.js';

const { width: W, height: H, fontName } = config.render;

function ts(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const cs = Math.round((s - Math.floor(s)) * 100);
  const whole = Math.floor(s % 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(Math.min(cs, 99)).padStart(2, '0')}`;
}

const clean = (t) => t.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();

/** Split narration into short punchy chunks (2-3 words), the style that keeps viewers reading. */
function chunk(text, maxWords = 3) {
  const words = clean(text).split(' ');
  const out = [];
  for (let i = 0; i < words.length; i += maxWords) out.push(words.slice(i, i + maxWords).join(' '));
  return out;
}

/**
 * Build an ASS subtitle file.
 * segments: [{ start, voiceStart, voiceDuration, narration, kind }] in final-video seconds.
 */
export function writeCaptions(dest, { segments, hookText, endText, ctaText, totalDuration }) {
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,${fontName},140,&H00FFFFFF,&H000000FF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,7,4,2,80,80,520,1
Style: Hot,${fontName},140,&H0033DDFF,&H000000FF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,7,4,2,80,80,520,1
Style: Hook,${fontName},170,&H0033DDFF,&H000000FF,&H00101040,&H96000000,0,0,0,0,100,100,0,0,1,9,5,8,60,60,260,1
Style: End,${fontName},185,&H0033DDFF,&H000000FF,&H00101040,&H96000000,0,0,0,0,100,100,0,0,1,9,5,5,60,60,0,1
Style: Cta,${fontName},112,&H00FFFFFF,&H000000FF,&H003030D0,&H003030D0,0,0,0,0,100,100,0,0,3,22,0,5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = [];
  const pop = '{\\fscx118\\fscy118\\t(0,140,\\fscx100\\fscy100)}';

  if (hookText) {
    lines.push(
      `Dialogue: 1,${ts(0.1)},${ts(2.8)},Hook,,0,0,0,,{\\fad(150,250)\\fscx125\\fscy125\\t(0,220,\\fscx100\\fscy100)}${clean(hookText)}`
    );
  }

  for (const seg of segments) {
    if (seg.kind === 'end') continue;
    const parts = chunk(seg.narration);
    const totalChars = parts.reduce((n, p) => n + p.length, 0) || 1;
    let t = seg.voiceStart;
    parts.forEach((p, i) => {
      const d = (p.length / totalChars) * seg.voiceDuration;
      const style = i % 3 === 1 ? 'Hot' : 'Cap';
      lines.push(`Dialogue: 0,${ts(t)},${ts(t + d)},${style},,0,0,0,,${pop}${p}`);
      t += d;
    });
  }

  const end = segments.find((s) => s.kind === 'end');
  if (end) {
    const s = end.start + 0.2;
    lines.push(
      `Dialogue: 1,${ts(s)},${ts(totalDuration)},End,,0,0,0,,{\\pos(${W / 2},${H * 0.4})\\fad(200,0)\\fscx130\\fscy130\\t(0,250,\\fscx100\\fscy100)}${clean(endText)}`
    );
    lines.push(`Dialogue: 1,${ts(s + 0.6)},${ts(totalDuration)},Cta,,0,0,0,,{\\pos(${W / 2},${H * 0.52})\\fad(200,0)}${clean(ctaText)}`);
  }

  fs.writeFileSync(dest, header + lines.join('\n') + '\n', 'utf8');
  return dest;
}
