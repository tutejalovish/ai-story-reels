// Make one test scene image with the configured provider chain and run the Gemini check on it.
import { makeSceneImage } from '../src/images.js';
import { reviewImage } from '../src/review.js';
import { series } from '../src/config.js';

const style = series.styles.find((s) => s.id === (process.argv[2] || 'mythology-cartoon'));
const scene = {
  narration: 'हनुमान जी ने माता सीता को माँग में सिंदूर लगाते देखा।',
  image_prompt: 'Young Lord Hanuman with orange fur, golden crown and mace, kneeling respectfully and curious, '
    + 'watching Mata Sita in a red saree in a royal palace garden at sunrise, wide shot',
};
const img = await makeSceneImage(scene, 0, 'test_image.png', style.visualStyle);
console.log(`Image made: ${img.file}`);
const v = await reviewImage(img.file, scene, null);
console.log(`Check: ${v.ok ? 'OK' : 'REJECTED'} ${v.problems.join('; ')}`);
