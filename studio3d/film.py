"""Film a studio3d story. Usage: film.py <story> <work dir> [--stills]
The work dir holds voice files v0.wav.. and gets shot_N.mp4 files plus timeline.json."""
import base64, functools, http.server, json, os, subprocess, sys, threading, time, wave
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
story, work = sys.argv[1], sys.argv[2]; stills = '--stills' in sys.argv; FPS = 30; LEAD, TAIL = 0.12, 0.28
only = [int(a) for a in sys.argv[3:] if a.isdigit()]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
def dur(p):
    with wave.open(p) as w: return w.getnframes() / w.getframerate()
segs = []; t = 0; i = 0
while os.path.exists(f'{work}/v{i}.wav'):
    v = dur(f'{work}/v{i}.wav'); n = round((LEAD + v + TAIL) * FPS); segs.append({'start': t / FPS, 'frames': n, 'voice': v, 'lead': LEAD}); t += n; i += 1
segs[-1]['frames'] += 15; json.dump(segs, open(f'{work}/timeline.json', 'w'))
with sync_playwright() as p:
    chrome = next((c for c in ('/usr/bin/google-chrome', '/usr/bin/chromium') if os.path.exists(c)), None)
    b = p.chromium.launch(executable_path=chrome, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(); pg.on('console', lambda m: print('PAGE', m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: print('ERR', e))
    pg.goto(f'http://127.0.0.1:{srv.server_port}/studio3d/film.html?story={story}'); pg.wait_for_function('window.ready', timeout=60000)
    for k, s in enumerate(pg.evaluate('window.shots')):
        if only and k not in only: continue
        n = segs[s['seg']]['frames']; a, z = round(n * s['from']), round(n * s['to']); m = z - a; t0 = time.time()
        if stills:
            for f in (0.3, 0.8): open(f'{work}/still_{k:02d}_{int(f*10)}.jpg', 'wb').write(base64.b64decode(pg.evaluate('([i,t,d])=>frame(i,t,d)', [k, m * f / FPS, m / FPS])))
            print(k, round(time.time() - t0, 1), flush=True); continue
        out = f'{work}/shot_{k:02d}.mp4'
        if os.path.exists(out): continue
        ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', out + '.tmp.mp4'], stdin=subprocess.PIPE)
        for j in range(m): ff.stdin.write(base64.b64decode(pg.evaluate('([i,t,d])=>frame(i,t,d)', [k, j / FPS, m / FPS])))
        ff.stdin.close(); assert ff.wait() == 0; os.rename(out + '.tmp.mp4', out); print('shot', k, m, 'frames', round(time.time() - t0), 's', flush=True)
    b.close()
