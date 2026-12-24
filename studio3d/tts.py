"""Free offline Hindi narration (Kokoro). Usage: tts.py <episode.json> <work dir> [voice]"""
import json, os, sys, urllib.request
import soundfile as sf
from kokoro_onnx import Kokoro
ep = json.load(open(sys.argv[1])); work = sys.argv[2]; voice = sys.argv[3] if len(sys.argv) > 3 else 'hm_omega'; os.makedirs(work, exist_ok=True)
cache = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'models'); os.makedirs(cache, exist_ok=True)
for f in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
    p = os.path.join(cache, f)
    if not os.path.exists(p): urllib.request.urlretrieve(f'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/{f}', p + '.tmp'); os.rename(p + '.tmp', p)
k = Kokoro(os.path.join(cache, 'kokoro-v1.0.onnx'), os.path.join(cache, 'voices-v1.0.bin')); total = 0
for i, t in enumerate([s['narration'] for s in ep['scenes']] + [f"{ep['end_text']}। {ep['cta_text']}।"]):
    a, r = k.create(t, voice=voice, speed=0.95, lang='hi'); sf.write(f'{work}/v{i}.wav', a, r, subtype='PCM_16'); total += len(a) / r + 0.4; print(i, round(len(a) / r, 2), t)
print('reel length about', round(total + 0.5, 1), 's')
