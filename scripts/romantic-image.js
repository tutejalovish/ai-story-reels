// Make a few candidate pictures for a romantic "song edit" reel (one still picture, gentle motion,
// music is chosen later in the Instagram app). Each picture goes through the Gemini check.
// Usage: node scripts/romantic-image.js <out dir>
import fs from 'node:fs';
import path from 'node:path';
import { makeSceneImage } from '../src/images.js';
import { reviewImage } from '../src/review.js';

const out = process.argv[2] || 'romantic_out';
fs.mkdirSync(out, { recursive: true });

const STYLE = 'soft digital illustration, semi-realistic anime-inspired art, clean line art, smooth shading, '
  + 'cinematic warm lighting, rich deep color palette, aesthetic Instagram couple art, no text, no watermark, portrait 9:16';

const kurmai = [
  {
    narration: 'एक जोड़ा सगाई में एक-दूसरे को अंगूठी पहना रहा है।',
    image_prompt: 'A young Indian couple at their engagement ceremony, the girl in an elegant pink and gold lehenga with a dupatta and '
      + 'jhumka earrings, the boy in a cream sherwani, he gently slides a ring on her finger while both smile shyly at each other, '
      + 'marigold flower decoration and warm fairy lights behind them, soft golden glow, fully clothed, modest, no text',
  },
  {
    narration: 'सगाई के मंच पर जोड़ा खुश होकर मुस्कुरा रहा है।',
    image_prompt: 'A young Indian couple standing close on a flower-decorated stage at their engagement, the girl in a deep red '
      + 'lehenga with gold jewelry holding up her hand to show a ring, the boy in a maroon kurta looking at her lovingly, '
      + 'rose and marigold backdrop, warm lights, family guests softly blurred behind, fully clothed, modest, no text',
  },
];

const ideas = [
  {
    narration: 'एक प्यारा जोड़ा शादी के संगीत में नाच रहा है।',
    image_prompt: 'A young Indian couple dancing happily at a wedding sangeet night, the girl in a deep red anarkali suit with '
      + 'silver jhumka earrings and red bangles, one hand raised while she dances with eyes closed and a smile, the boy in a black '
      + 'shirt smiling at her, blurred crowd of dancing guests behind them, deep red monochrome background, fully clothed, modest',
  },
  {
    narration: 'बारिश में एक छाते के नीचे एक जोड़ा मुस्कुरा रहा है।',
    image_prompt: 'A young Indian couple sharing one umbrella on a rainy evening street, the girl in a mustard yellow kurta with '
      + 'a dupatta and jhumkas laughing, the boy in a white kurta looking at her with a shy smile, warm street lights, rain drops, '
      + 'deep blue and golden colors, fully clothed, modest',
  },
  {
    narration: 'छत पर दीयों के बीच एक जोड़ा चाँद देख रहा है।',
    image_prompt: 'A young Indian couple sitting together on a rooftop at night among glowing diyas and fairy lights, the girl in '
      + 'a maroon lehenga with a dupatta resting her head on the boy\'s shoulder, the boy in a cream kurta, a big full moon in a '
      + 'purple night sky, dreamy warm glow, fully clothed, modest',
  },
];

const list = process.argv[3] === 'kurmai' ? kurmai : ideas;
for (let i = 0; i < list.length; i++) {
  const scene = list[i];
  const dest = path.join(out, `option_${i + 1}.png`);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await makeSceneImage(scene, i, dest, STYLE);
      const v = await reviewImage(dest, scene, null);
      console.log(`Option ${i + 1} attempt ${attempt}: ${v.ok ? 'OK' : `rejected: ${v.problems.join('; ')}`}`);
      if (v.ok) break;
    } catch (e) {
      console.log(`Option ${i + 1} attempt ${attempt} failed: ${e.message.slice(0, 200)}`);
    }
    if (attempt === 4 && fs.existsSync(dest)) fs.renameSync(dest, path.join(out, `option_${i + 1}_REJECTED.png`));
  }
}
