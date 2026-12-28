# studio3d: code-made 3D story reels

A reel is one story module plus one episode file. Everything is free and runs on a CPU.

    npm ci && pip install --break-system-packages kokoro-onnx soundfile numpy playwright
    python3 studio3d/tts.py studio3d/stories/NAME.json WORK          # Hindi voice, one wav per scene + end card
    python3 studio3d/film.py NAME WORK --stills                      # two test frames per shot: look at them first
    python3 studio3d/film.py NAME WORK                               # full film, resumes at the first missing shot
    python3 studio3d/finish.py WORK studio3d/stories/NAME.json OUT/reel.mp4

- `engine.js`: `makeChar` (IK hands and feet, faces, crowns, four arms), sets (`palace`, `tree`, `ground`, `grass`,
  `clouds`, `lotus`), `sky`, `stars`, `trails`, `rain`, `motes`, `diya`, props (`conch`, `chakra`, `gada`, `veena`).
- Added for `stories/vaman.js`: `dhoti` legs with `kneel`/`cross`/`three`/`fist`, `bigFoot`, `mandap`, `fire`, `river`, `globe`,
  `nebula`, `umbrella`, `waterPot`, `marigolds`, `crystals`, `crownMesh`.
- Added for `stories/amma.js`: `ghat`, `boat` (rides `waves`), `oar`, `lamps` (hundreds of lit diyas), `moon`, `bolt`, `sheet` (wind cloth),
  `brightFlame`, and character options `old`, `veilEdge`, `pallu`, `turban`, `braids`.
- Added for `stories/ganga.js`: `torrent` (river in the air), `stream` (river on the ground), `spray`, `snow`, `peaks`, `beams` (soft light rays),
  `shiva` (`open` spreads the locks), `trishul`, `horse`, `rath` (chariot), `ashHeaps`, `taper` (tube with changing radius), and character options `beard: 2`, `beardLen`, `hairline`.
- Added for `stories/ghanti.js`: `elephant` (`baby`, posable `trunk`, `look`, `walk`, `tears`), `bell`, `ruin` (jungle gate, `shrine: false` opens the view), `pitLand` (`dig` cuts a ramp),
  `hut` (`door`, `light`), `ferns`, `vines`, `mist`, `lantern`, `torch`, `hose` (tube that changes every frame).
- Added for `stories/govardhan.js`: `giri` (whole hill floating on a rock keel, `top` / `keel` heights), `storm` (rain ring with a dry middle, `hail`), `cloudBank`,
  `cow` (`calf`, `walk`, `look`, `tears`, `graze`), `airavata`, `vajra`, `morpankh`, `flute`, and character methods `pinky`, `reach` (longer arm).
- Added for `stories/matsya.js`: `fish` (golden, `baby`, `horn`; `pose` swims, bends and arches it), `ocean` (rolling waves, foam, `shine` puts light under the water, `opacity` for clear water),
  `ark` (`ride` floats it on an ocean, `bow` is the rope point), `vasuki` (serpent rope with hooded head), `banks` (river land), `seedPot`, `matsyaDev` (four-armed Matsya form), character option `kindMouth`.
- Added for `stories/parikrama.js`: `ganesha` (four arms, broken right tusk; `iconic`, `fold`, `trunkTo`, `ears`, `tears`; `brow` 0.3 to 0.45 gives kind eyes, negative looks angry), `mushak` (`scurry`, `sit`),
  `mayura` (`train` fan, `fly`, `neck`, rider `seat`), `kartikeya` (`ride`, `grip`), `vel`, `parvati` (`seated`), `kailashCourt`, `lampTower`, `petals`, `planet`, `galaxy`, `modak`, `parashu`.
- Added for `stories/bandar.js`: `monkey` (`sit`, `pose`, `hand`, `foot`, `tailUp`/`tailDown`, `look` with an open grin when `smile` > 0.3; call `solve()` last), `croc` (`swim`, `jaw`, `ride` on an ocean, `tears`, `seat` for a rider, `lady`),
  `jamunTree` (level branch over the water, `perch(x)`), `jamun`, `heart` (`tick` beats it), `reeds`.
- `stories/dhruv.js` is the reference story: a list of shots `{ seg, from, to, make() -> { sc, tick(t,u), cam(u) } }`.
  `seg` is the narration line; the last seg is the end card. `t` is seconds in the shot, `u` runs 0 to 1.
- Episode JSON: see `stories/dhruv.json` (hook_text, scenes, end_text, cta_text, sfx, caption, youtube_title, summary).

## Quality rules
- 45 to 58 seconds. The first shot shows the most striking picture and asks one real question; no intro.
- New sets, props, palettes and camera moves for each story. Do not reuse a story's shots with other names.
- A new shot every 2 to 5 seconds, characters always doing something, one emotional close-up, one big reveal.
- Captions sit at y = 1130 to 1270 of 1920 (above the YouTube buttons): keep faces and key action above y = 1100.
- Deities: calm, correctly shown, modest dress, never comic. No English text on screen.

## Posting
Force-push `reel.mp4` and `episode.json` alone to the `upload` branch, then dispatch `post-ready.yml`.
