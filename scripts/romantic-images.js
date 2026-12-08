// One-off: make the scene pictures for a romantic couple reel (no posting).
import fs from 'node:fs';
import { makeSceneImage } from '../src/images.js';

const couple = 'the same young Indian couple: man about 27 with short black hair, light stubble, white linen shirt; '
  + 'woman about 25 with long wavy black hair, small bindi, flowing blush pink chiffon saree, both fully clothed';
const style = 'cinematic photorealistic romantic film still, warm golden hour light, soft bokeh, 85mm lens, shallow depth of field, '
  + 'gentle film grain, pastel warm tones, tasteful, vertical 9:16, no text, no watermark';
const scenes = [
  `${couple}, standing on a rooftop at sunset, the man hugs the woman from behind, his hand resting gently on her belly, her hand on his, both smiling with eyes closed`,
  `${couple}, close-up, foreheads touching, soft smiles, fairy lights glowing behind them at dusk`,
  `${couple}, walking hand in hand along a quiet beach at sunset, seen from behind, waves at their feet`,
  `${couple}, the man tucks a strand of hair behind the woman's ear, she laughs shyly, garden with marigold flowers`,
  `${couple}, sitting close on a balcony swing under fairy lights, her head on his shoulder, sharing a cup of chai, evening`,
  `${couple}, wide shot, silhouettes holding each other under a sky full of stars and soft glowing lanterns, the man's hand on her belly`,
];
fs.mkdirSync('romantic', { recursive: true });
for (let i = 0; i < scenes.length; i++) {
  try {
    await makeSceneImage({ image_prompt: scenes[i] }, i, `romantic/scene${i + 1}.png`, style);
    console.log(`made scene ${i + 1}`);
  } catch (e) { console.log(`scene ${i + 1} failed: ${e.message.slice(0, 300)}`); }
}
