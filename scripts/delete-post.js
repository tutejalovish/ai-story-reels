// Delete one posted reel: `youtube <videoId>` or `facebook <videoId>`.
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { pageAccessToken } from '../src/publish/meta.js';

const [platform, id] = process.argv.slice(2);
if (!platform || !id) throw new Error('Usage: node scripts/delete-post.js youtube|facebook <id>');

if (platform === 'youtube') {
  const { clientId, clientSecret, refreshToken } = config.publish.youtube;
  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  await google.youtube({ version: 'v3', auth }).videos.delete({ id });
  console.log(`YouTube video deleted: ${id}`);
} else if (platform === 'facebook') {
  const token = await pageAccessToken();
  const res = await fetch(`https://graph.facebook.com/${config.publish.meta.graphVersion}/${id}?access_token=${token}`, { method: 'DELETE' });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`Facebook delete failed: ${JSON.stringify(body.error || body)}`);
  console.log(`Facebook video deleted: ${id}`);
} else {
  throw new Error(`Unknown platform: ${platform}`);
}
