// Make 3 images from a free-form prompt (maintenance task 'custom-image', prompt = arg).
// Not part of the daily reel; just a way to try a one-off picture with the provider chain.
import { makeSceneImage } from '../src/images.js';

const prompt = (process.env.CUSTOM_PROMPT || '').trim();
if (!prompt) { console.error('Error: give the prompt in arg'); process.exit(1); }
const style = process.env.CUSTOM_STYLE
  || 'soft romantic anime illustration, hand-drawn Ghibli-inspired, detailed faces, warm golden light, pastel colours, no text, no watermark';
let made = 0;
for (let i = 0; i < 3; i++) {
  try {
    const img = await makeSceneImage({ image_prompt: prompt }, i, `custom_${i + 1}.png`, style);
    console.log(`Image made: ${img.file || `custom_${i + 1}.png`}`);
    made++;
  } catch (e) {
    console.log(`Image ${i + 1} failed: ${e.message.slice(0, 300)}`);
  }
}
if (!made) process.exit(1);
