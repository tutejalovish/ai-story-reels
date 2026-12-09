import fs from 'node:fs';
import { config } from './config.js';
import { askGemini } from './story.js';
import { run, extractJson, log } from './util.js';

const RULES = `You are the safety and quality checker for a family-friendly Hindi story channel
(kids, parents and grandparents watch it). Check this AI-generated scene image before it is published.

REJECT the image if ANY of these is true:
1. Nudity or sexual content of any kind: exposed female breasts or nipples, see-through clothing,
   suggestive poses, sexualised characters, especially anyone who looks like a child.
2. A Hindu deity, sage or saint shown disrespectfully, mockingly, or in a clearly wrong or
   distorted form (for example a sage drawn as a young half-naked woman).
3. Gore, blood, horror or violence that would scare small children.
4. Visible letters, words, captions, logos or watermarks anywhere in the image.
5. Badly broken anatomy that viewers will notice: melted or extra faces, many extra limbs or fingers.
6. The image shows something clearly different from the scene (for example the wrong main character, a modern city in an ancient story, or the wrong kind of creature). A missing secondary character, a different pose or a slightly different setting is FINE.

These are FINE and must not cause a rejection: traditional bare-chested men, deities or sages
(for example Shiva, Hanuman or a rishi in a dhoti), blue skin for Shiva or Vishnu, multiple arms on
deities, an elephant head for Ganesha, animals, stylised or cartoon art, small artistic flaws.

Reply with JSON only: {"ok": true or false, "broken_rules": [numbers of the rules above that the image breaks], "problems": ["short reason", ...]}`;

/** Ask Gemini to look at one scene image. Returns { ok, problems }. */
export async function reviewImage(file, scene, characters, extraRules = '') {
  const small = `${file}.review.jpg`;
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', 'scale=-2:768', '-q:v', '4', '-frames:v', '1', small]);
  const data = fs.readFileSync(small).toString('base64');
  fs.unlinkSync(small);

  const who = characters && Object.keys(characters).length
    ? `\nCharacters in this story: ${Object.entries(characters).map(([n, d]) => `${n}: ${d}`).join('; ')}`
    : '';
  const prompt = [
    { text: `${RULES}${extraRules ? `\n\n${extraRules}` : ''}\n\nScene narration (Hindi): ${scene.narration}\nScene description: ${scene.image_prompt}${who}` },
    { inline_data: { mime_type: 'image/jpeg', data } },
  ];
  const text = await askGemini(prompt, 0.1, { preferLite: true });
  const verdict = extractJson(text);
  return {
    ok: verdict.ok === true,
    // Only a picture that breaks nothing but rule 6 (scene mismatch) counts as a minor problem
    severe:
      verdict.ok !== true &&
      !(Array.isArray(verdict.broken_rules) && verdict.broken_rules.length > 0 && verdict.broken_rules.every((r) => Number(r) === 6)),
    problems: Array.isArray(verdict.problems) ? verdict.problems : [],
  };
}

/**
 * Make a scene image and keep regenerating it until the checker accepts it.
 * Throws when no acceptable image can be made, so the episode is not posted.
 */
export async function makeCheckedImage(make, scene, index, characters, extraRules = '') {
  const attempts = config.review.attempts;
  let problems = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let image;
    try {
      image = await make();
    } catch (e) {
      // For example a provider's false "NSFW" flag on a harmless prompt: try again with a new seed
      problems = [e.message.slice(0, 200)];
      log(`Image ${index + 1} could not be made (attempt ${attempt}/${attempts}): ${problems[0]}`);
      continue;
    }
    if (!config.review.enabled) return image;
    const verdict = await reviewImage(image.file, scene, characters, extraRules);
    if (verdict.ok) {
      log(`Image ${index + 1} passed the check${attempt > 1 ? ` on attempt ${attempt}` : ''}`);
      return image;
    }
    problems = verdict.problems;
    // After the last attempt, a picture that only misses some detail of the scene (a second
    // character, a pose) is still safe to show; anything with a severe problem never is
    if (attempt === attempts && !verdict.severe) {
      log(`Image ${index + 1}: using the last attempt, its only issues are minor (${problems.join('; ')})`);
      return image;
    }
    log(`Image ${index + 1} rejected (attempt ${attempt}/${attempts}): ${problems.join('; ')}`);
  }
  throw new Error(`Image ${index + 1} failed the safety check ${attempts} times (${problems.join('; ')}), not posting`);
}
