import fs from 'node:fs';
import { config } from '../config.js';
import { fetchJson, sleep, log, run } from '../util.js';

const graph = (p) => `https://graph.facebook.com/${config.publish.meta.graphVersion}/${p}`;

let resolvedToken = null;

/**
 * The secret may hold a user token or a Page token. Posting as the Page needs the Page
 * token, so ask Graph for the Page's own token; if that fails, the secret already is one.
 */
export async function pageAccessToken() {
  if (resolvedToken) return resolvedToken;
  const { pageToken, pageId } = config.publish.meta;
  resolvedToken = pageToken;
  if (pageId) {
    try {
      const res = await fetchJson(graph(`${pageId}?fields=access_token&access_token=${pageToken}`), {}, { retries: 1 });
      if (res.access_token) resolvedToken = res.access_token;
    } catch {
      // Keep the token as given
    }
  }
  return resolvedToken;
}

function requireMeta(...keys) {
  for (const k of keys) {
    if (!config.publish.meta[k]) throw new Error(`Meta setting missing: ${k}`);
  }
}

/**
 * INSTAGRAM_USER_ID if set; otherwise ask Graph for the Instagram professional account
 * linked to the Facebook Page.
 */
async function instagramUserId(token) {
  const { igUserId, pageId } = config.publish.meta;
  if (igUserId) return igUserId;
  if (!pageId) throw new Error('Meta setting missing: igUserId (and no pageId to look it up)');
  const res = await fetchJson(graph(`${pageId}?fields=instagram_business_account&access_token=${token}`), {}, { retries: 1 });
  const id = res.instagram_business_account?.id;
  if (!id) {
    throw new Error('No Instagram professional account is linked to the Facebook Page (or the token lacks instagram_basic). Link it in Meta Business settings or set INSTAGRAM_USER_ID.');
  }
  log(`Instagram account found from the Page: ${id}`);
  return id;
}

/** Upload raw bytes to Meta's resumable upload endpoint. */
async function uploadBytes(uploadUrl, file, token) {
  const data = fs.readFileSync(file);
  return fetchJson(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${token}`,
      offset: '0',
      file_size: String(data.length),
      'Content-Type': 'application/octet-stream',
    },
    body: data,
  }, { retries: 2, timeoutMs: 10 * 60 * 1000 });
}

/** Instagram Reel via resumable upload (no public video URL needed). */
export async function publishInstagram({ file, caption }) {
  requireMeta('pageToken');
  const { graphVersion } = config.publish.meta;
  const token = await pageAccessToken();
  const igUserId = await instagramUserId(token);

  const params = new URLSearchParams({
    media_type: 'REELS',
    upload_type: 'resumable',
    caption,
    share_to_feed: 'true',
    access_token: token,
  });
  const container = await fetchJson(graph(`${igUserId}/media?${params}`), { method: 'POST' });
  const uploadUrl = container.uri || `https://rupload.facebook.com/ig-api-upload/${graphVersion}/${container.id}`;
  await uploadBytes(uploadUrl, file, token);

  // Wait for Instagram to finish processing the video
  for (let i = 0; i < 60; i++) {
    const st = await fetchJson(graph(`${container.id}?fields=status_code,status&access_token=${token}`));
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') {
      throw new Error(`Instagram processing failed: ${JSON.stringify(st)}`);
    }
    if (i === 59) throw new Error('Instagram processing timed out');
    await sleep(10000);
  }

  const pub = await fetchJson(
    graph(`${igUserId}/media_publish?creation_id=${container.id}&access_token=${token}`),
    { method: 'POST' }
  );
  log(`Instagram published: ${pub.id}`);
  return { id: pub.id };
}

/** Facebook Page Reel via the video_reels upload flow. */
export async function publishFacebook({ file, caption }) {
  requireMeta('pageToken', 'pageId');
  const { pageId } = config.publish.meta;
  const token = await pageAccessToken();

  const start = await fetchJson(graph(`${pageId}/video_reels`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ upload_phase: 'start', access_token: token }),
  });
  await uploadBytes(start.upload_url, file, token);

  const finish = await fetchJson(graph(`${pageId}/video_reels`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      upload_phase: 'finish',
      video_id: start.video_id,
      video_state: 'PUBLISHED',
      description: caption,
      access_token: token,
    }),
  });
  if (finish.success === false) throw new Error(`Facebook reel finish failed: ${JSON.stringify(finish)}`);
  log(`Facebook reel published: ${start.video_id}`);
  return { id: start.video_id };
}

/**
 * The same reel as a Facebook Page story. Stories allow at most 60 seconds and want stereo
 * 48 kHz AAC and a short keyframe interval, so a story copy of the reel is encoded first.
 */
export async function publishFacebookStory({ file }) {
  requireMeta('pageToken', 'pageId');
  const { pageId } = config.publish.meta;
  const token = await pageAccessToken();
  const storyFile = file.replace(/\.mp4$/, '_story.mp4');
  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', file, '-t', '59.5',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-g', '60',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', storyFile,
  ]);

  const start = await fetchJson(graph(`${pageId}/video_stories`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ upload_phase: 'start', access_token: token }),
  });
  await uploadBytes(start.upload_url, storyFile, token);
  const finish = await fetchJson(graph(`${pageId}/video_stories`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ upload_phase: 'finish', video_id: start.video_id, access_token: token }),
  });
  if (finish.success === false) throw new Error(`Facebook story finish failed: ${JSON.stringify(finish)}`);
  log(`Facebook story published: ${finish.post_id || start.video_id}`);
  return { id: finish.post_id || start.video_id };
}
