"""Join filmed shots, add voice, original music, effects and captions. Usage: finish.py <work dir> <episode.json> <out.mp4>"""
import glob, json, os, subprocess, sys, wave
import numpy as np
work, ep, out = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]; HERE = os.path.dirname(os.path.abspath(__file__)); FONTS = os.path.join(HERE, '..', 'assets', 'fonts')
segs = json.load(open(f'{work}/timeline.json')); SR = 48000; total = sum(s['frames'] for s in segs) / 30; N = int(total * SR); rnd = np.random.default_rng(3)
def load(p):
    with wave.open(p) as w: a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768; r = w.getframerate()
    return np.interp(np.arange(int(len(a) * SR / r)) * r / SR, np.arange(len(a)), a)
voice = np.zeros(N, np.float32); mus = np.zeros(N, np.float32); fx = np.zeros(N, np.float32)
def add(buf, a, t, g=1.0):
    i = int(t * SR); n = min(len(a), N - i)
    if n > 0 and i >= 0: buf[i:i + n] += a[:n] * g
for i, s in enumerate(segs): v = load(f'{work}/v{i}.wav'); add(voice, v / max(1e-4, np.sqrt(np.mean(v ** 2))) * 0.13, s['start'] + s['lead'])
def pluck(f, d, br=0.5):
    t = np.arange(int(d * SR)) / SR; return sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (0.9 + k * br)) / k ** 1.1 for k in range(1, 9)) * np.minimum(1, t * 400)
def flute(f, d):
    t = np.arange(int(d * SR)) / SR; vib = np.cumsum(f * (1 + 0.006 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t * 2))) / SR; e = np.minimum(1, t / 0.09) * np.minimum(1, (d - t) / 0.18)
    return (np.sin(2 * np.pi * vib) + 0.25 * np.sin(4 * np.pi * vib) + 0.08 * np.sin(6 * np.pi * vib) + rnd.normal(0, 0.02, len(t))) * e
SA = 146.83; t = 0; k = 0
while t < total: add(mus, pluck(SA * [0.75, 1, 1, 0.5][k % 4], 3.2, 0.35), t, 0.10); t += 0.62; k += 1
scale = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2, 9 / 4, 5 / 2]; phr = [[3, 4, 5, 4, 3], [2, 3, 4, 3, 2, 1], [5, 6, 7, 6, 5], [3, 2, 1, 0]]; t = 0.6; k = 0
while t < total - 1:
    for n in phr[k % 4]:
        d = [0.62, 0.62, 1.24][rnd.integers(3)]; add(mus, flute(SA * 2 * scale[n], d + 0.1), t, 0.055); t += d
    t += 1.24; k += 1
def bell(f=520, d=3.5):
    t = np.arange(int(d * SR)) / SR; return sum(np.sin(2 * np.pi * f * r * t) * np.exp(-t * q) * g for r, q, g in [(1, 1.1, 1), (2.01, 1.6, .6), (2.76, 2.2, .45), (4.1, 3.5, .25), (5.43, 5, .15)])
def noise(d, lo, hi):
    n = int(d * SR); F = np.fft.rfft(rnd.normal(0, 1, n)); f = np.fft.rfftfreq(n, 1 / SR); F[(f < lo) | (f > hi)] = 0; a = np.fft.irfft(F, n); return a / np.std(a)
def boom(d=2.4): t = np.arange(int(d * SR)) / SR; return noise(d, 25, 190) * np.exp(-t * 1.7) * np.minimum(1, t * 30)
for e in ep.get('sfx', []):
    s = segs[e['seg']]; t0 = s['start'] + e.get('at', 0); d = s['frames'] / 30; g = e.get('gain', 1); kind = e['kind']
    if kind == 'bell': add(fx, bell(), t0, 0.06 * g)
    if kind == 'boom': add(fx, boom(), t0, 0.12 * g)
    if kind == 'whoosh': n = noise(0.9, 300, 3500); add(fx, n * np.hanning(len(n)) ** 2, t0, 0.05 * g)
    if kind == 'rain': n = noise(d, 900, 9000); m = len(n); add(fx, n * np.minimum(1, np.minimum(np.arange(m), m - np.arange(m)) / 9000), s['start'], 0.02 * g)
    if kind == 'shimmer':
        for j in range(14): add(fx, pluck(SA * 4 * scale[j % 8] * (2 if j > 7 else 1), 1.4, 1.5), t0 + j * 0.07, 0.022 * g)
env = np.convolve(np.abs(voice[::480]), np.ones(25) / 25, 'same'); duck = 1 - 0.45 * np.clip(np.interp(np.arange(N) / 480, np.arange(len(env)), env) / 0.06, 0, 1)
fade = np.minimum(1, (N - np.arange(N)) / SR / 1.5); L = voice + (mus * 0.9 * duck + fx) * fade; d = int(0.013 * SR); R = voice + (np.roll(mus, d) * 0.9 * duck + np.roll(fx, d // 2)) * fade
a = np.stack([L, R], 1); a = np.tanh(a / np.max(np.abs(a)) * 1.3)
with wave.open(f'{work}/mix.wav', 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((a * 30000).astype(np.int16).tobytes())
def ts(x): c = int(round(x * 100)); return f'{c // 360000}:{c // 6000 % 60:02d}:{c // 100 % 60:02d}.{c % 100:02d}'
# Captions end at y = 1270 of 1920: below that YouTube and Facebook put the channel name, title and buttons.
F = 'Noto Sans Devanagari ExtraBold'; st = lambda n, sz, col, al, mv, o=7, bd=1, oc='&H00101020', mh=70: f'Style: {n},{F},{sz},{col},&H0,{oc},&H78000000,0,0,0,0,100,100,0,0,{bd},{o},3,{al},{mh},{mh},{mv},1'
L = ['[Script Info]', 'ScriptType: v4.00+', 'PlayResX: 1080', 'PlayResY: 1920', 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '[V4+ Styles]', 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
     st('Cap', 132, '&H00FFFFFF', 2, 650, mh=170), st('Hot', 132, '&H0040DCFF', 2, 650, mh=170), st('Hook', 140, '&H0040DCFF', 8, 230, 9), st('End', 160, '&H0040DCFF', 5, 0, 9), st('Cta', 84, '&H00FFFFFF', 5, 0, 20, 3, '&H003030D0'), '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text']
ev = lambda a, b, s, x: L.append(f'Dialogue: 0,{ts(a)},{ts(b)},{s},,0,0,0,,{x}'); pop = r'{\fscx114\fscy114\t(0,130,\fscx100\fscy100)}'
if ep.get('hook_text'): ev(0, 2.6, 'Hook', r'{\fad(0,200)}' + ep['hook_text'])
for i, s in enumerate(ep['scenes']):
    words = s['narration'].split(); groups = []; g = []
    for w in words:
        g.append(w)
        if len(g) == 3 or w[-1] in '।?,!': groups.append(' '.join(g)); g = []
    if g: groups.append(' '.join(g))
    q = [len(x) + (4 if x[-1] in '।?,!' else 0) for x in groups]; t = segs[i]['start'] + segs[i]['lead']
    for j, x in enumerate(groups): d = segs[i]['voice'] * q[j] / sum(q); ev(t, t + d, 'Hot' if j % 3 == 1 else 'Cap', pop + x); t += d
e = segs[-1]['start']; ev(e + 0.1, total, 'End', r'{\pos(540,1130)\fad(200,0)}' + ep['end_text']); ev(e + 0.8, total, 'Cta', r'{\pos(540,1330)\fad(200,0)}' + ep['cta_text'])
open(f'{work}/cap.ass', 'w').write('\n'.join(L) + '\n'); open(f'{work}/list.txt', 'w').write(''.join(f"file '{os.path.abspath(p)}'\n" for p in sorted(glob.glob(f'{work}/shot_??.mp4'))))
if '--audio' not in sys.argv:
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', f'{work}/list.txt', '-i', f'{work}/mix.wav', '-vf', f"eq=saturation=1.08:contrast=1.03,vignette=PI/7,ass={work}/cap.ass:fontsdir={FONTS}:shaping=complex,format=yuv420p", '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out + '.part.mp4'], check=True); os.rename(out + '.part.mp4', out)
print('total', round(total, 2))
