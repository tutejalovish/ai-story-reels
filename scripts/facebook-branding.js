// One-off: set the Facebook Page profile picture and cover photo from assets/branding.
import fs from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../src/config.js';
import { pageAccessToken } from '../src/publish/meta.js';

const { graphVersion, pageId } = config.publish.meta;
if (!config.publish.meta.pageToken || !pageId) {
  console.error('META_PAGE_ACCESS_TOKEN and FACEBOOK_PAGE_ID are required');
  process.exit(1);
}
const graph = (p) => `https://graph.facebook.com/${graphVersion}/${p}`;
const pageToken = await pageAccessToken();

async function call(url, form) {
  const res = await fetch(url, { method: 'POST', body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(`${res.status} ${JSON.stringify(body.error || body)}`);
  return body;
}

/** Upload a photo to the Page without posting it to the feed; returns its photo id. */
async function uploadUnpublished(file) {
  const form = new FormData();
  form.append('access_token', pageToken);
  form.append('published', 'false');
  form.append('source', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), path.basename(file));
  const body = await call(graph(`${pageId}/photos`), form);
  return body.id;
}

const dir = path.join(ROOT, 'assets', 'branding');
let failed = false;

try {
  const photoId = await uploadUnpublished(path.join(dir, 'kahani_kaarkhana_profile_1080.jpg'));
  const form = new FormData();
  form.append('access_token', pageToken);
  form.append('photo', photoId);
  await call(graph(`${pageId}/picture`), form);
  console.log('Profile picture updated');
} catch (e) {
  failed = true;
  console.error(`Profile picture failed: ${e.message}`);
}

try {
  const photoId = await uploadUnpublished(path.join(dir, 'kahani_kaarkhana_facebook_cover_1640x624.jpg'));
  const form = new FormData();
  form.append('access_token', pageToken);
  form.append('cover', photoId);
  await call(graph(pageId), form);
  console.log('Cover photo updated');
} catch (e) {
  failed = true;
  console.error(`Cover photo failed: ${e.message}`);
}

process.exit(failed ? 1 : 0);
