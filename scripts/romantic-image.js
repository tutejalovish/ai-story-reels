// Make a few candidate pictures for a romantic "song edit" reel (one still picture, gentle motion,
// music is chosen later in the Instagram app). Each picture goes through the Gemini check.
// Usage: node scripts/romantic-image.js <out dir> "<set> [image provider]"
import fs from 'node:fs';
import path from 'node:path';

// The task passes one argument like "home pollinations": the picture set, then an optional provider.
const [setName, providerName] = (process.argv[3] || '').trim().split(/\s+/);
if (providerName) process.env.IMAGE_PROVIDER = providerName;
const { makeSceneImage } = await import('../src/images.js');
const { reviewImage } = await import('../src/review.js');

const out = process.argv[2] || 'romantic_out';
fs.mkdirSync(out, { recursive: true });

const STYLE = 'soft digital illustration, semi-realistic anime-inspired art, clean line art, smooth shading, '
  + 'cinematic warm lighting, rich deep color palette, aesthetic Instagram couple art, no text, no watermark, portrait 9:16';

const HIM = 'a 23-year-old Indian young man with soft messy black hair, warm brown skin, kind dark eyes, cream shirt with rolled-up sleeves';
const HER = 'a 22-year-old Indian young woman with long flowing dark hair, big expressive eyes, a small gold jhumka earring, mustard-yellow kurta and a long deep red dupatta';
const ANIME_STYLE = 'modern Japanese anime feature-film still, hyper-detailed luminous sky, dramatic golden-hour light, glowing lens flares and light streaks, '
  + 'crisp clean character line art with soft cel shading, rich painterly detailed background, cinematic composition, high colour contrast of deep crimson red '
  + 'against bright golden yellow, vivid saturated colours, emotional, romantic, hopeful, perfect hands, no text, no letters, no watermark, fully clothed, modest';
const anime = [
  { narration: 'छत पर खड़ा लड़का सूरज डूबते देख रहा है।', image_prompt: `${HIM}, standing alone on a rooftop looking toward a huge red-orange sunset sky with golden clouds, wind in his hair, wide cinematic shot` },
  { narration: 'सुनहरे खेतों में लड़की का लाल दुपट्टा हवा में उड़ रहा है।', image_prompt: `${HER}, standing in golden wheat fields at sunset, her long red dupatta flowing in the wind, looking up with a gentle smile, glowing sun flare` },
  { narration: 'पुल पर दोनों एक-दूसरे को देख रहे हैं।', image_prompt: `${HIM} and ${HER} facing each other on an old stone bridge at sunset, her red dupatta flying between them, golden light, deep red sky` },
  { narration: 'लड़की प्यार भरी नज़रों से मुस्कुरा रही है।', image_prompt: `close-up portrait of ${HER}, soft lovestruck smile, eyes sparkling, sunlight streaming through her hair, lens flare, red and gold bokeh behind her` },
  { narration: 'गेंदे के खेत में दोनों साथ चल रहे हैं।', image_prompt: `${HIM} and ${HER} walking side by side through a field of marigold flowers at golden hour, seen from behind and slightly to the side, red dupatta fluttering, warm glowing sky` },
  { narration: 'छत पर दोनों साथ बैठे सपने देख रहे हैं।', image_prompt: `${HIM} and ${HER} sitting close on a rooftop edge watching a crimson and golden sunset, her red dupatta resting on his shoulder, hopeful peaceful mood, wide shot` },
];

// "Long way from home": he lives far away in the city, she waits at home, then he comes back.
const home = [
  { narration: 'लड़का शहर में खिड़की के पास अकेला बैठा है।', image_prompt: `${HIM}, sitting alone by a big window in a small city apartment at dusk, looking at glowing city lights far below, missing someone, melancholic blue and orange light` },
  { narration: 'लड़की घर की छत पर बैठी चाँद देख रही है।', image_prompt: `${HER}, sitting alone on the rooftop of a small village house at twilight, red dupatta around her shoulders, looking at a big rising moon, waiting, soft purple and golden sky` },
  { narration: 'लड़का ट्रेन की खिड़की से बाहर देख रहा है।', image_prompt: `${HIM}, sitting at the window of a moving Indian train, warm golden sunset light falling on his face, green fields and sun passing by outside, a small smile, going home` },
  { narration: 'लड़की आंगन में खड़ी दरवाज़े की तरफ देख रही है।', image_prompt: `${HER}, standing in the courtyard of an old village house with a tulsi plant and marigold garlands on the door, looking hopefully toward the gate, golden hour light` },
  { narration: 'लड़का गाँव की कच्ची सड़क पर बैग लेकर चल रहा है।', image_prompt: `${HIM}, walking on a dirt village road with a travel bag on his shoulder, mustard fields on both sides, huge glowing sunset ahead of him, wide cinematic shot from behind` },
  { narration: 'दोनों दरवाज़े पर एक-दूसरे को देखकर रुक गए।', image_prompt: `${HIM} and ${HER} seeing each other again at the wooden gate of her house, both stopped in surprise, her red dupatta fluttering, warm golden light and floating petals between them` },
  { narration: 'लड़की खुशी से मुस्कुरा रही है, आँखों में आँसू।', image_prompt: `close-up portrait of ${HER}, happy tearful smile, eyes shining with joy, sunset light in her hair, lens flare, red and gold bokeh behind her` },
  { narration: 'दोनों छत पर साथ बैठे सूरज डूबते देख रहे हैं।', image_prompt: `${HIM} and ${HER} sitting together on a village rooftop, her head resting on his shoulder, watching a crimson and golden sunset over the fields, peaceful, finally home, wide shot` },
];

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

const sets = { anime, home, kurmai };
const list = sets[setName] || ideas;
const style = ['anime', 'home'].includes(setName) ? ANIME_STYLE : STYLE;
for (let i = 0; i < list.length; i++) {
  const scene = list[i];
  const dest = path.join(out, `option_${i + 1}.png`);
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      await makeSceneImage(scene, i, dest, style);
      const v = await reviewImage(dest, scene, null);
      console.log(`Option ${i + 1} attempt ${attempt}: ${v.ok ? 'OK' : `rejected: ${v.problems.join('; ')}`}`);
      if (v.ok) break;
    } catch (e) {
      console.log(`Option ${i + 1} attempt ${attempt} failed: ${String(e?.message ?? e).slice(0, 200)}`);
    }
    if (attempt === 4 && fs.existsSync(dest)) fs.renameSync(dest, path.join(out, `option_${i + 1}_REJECTED.png`));
  }
}
