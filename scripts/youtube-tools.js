// One-off YouTube tasks: `test` uploads the newest local reel as a PRIVATE video,
// `banner` sets the channel banner from assets/branding.
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { config, ROOT } from '../src/config.js';

const task = process.argv[2];
const { clientId, clientSecret, refreshToken } = config.publish.youtube;
if (!clientId || !clientSecret || !refreshToken) {
  console.error('YouTube secrets are missing');
  process.exit(1);
}
const auth = new google.auth.OAuth2(clientId, clientSecret);
auth.setCredentials({ refresh_token: refreshToken });
const youtube = google.youtube({ version: 'v3', auth });

const me = await youtube.channels.list({ part: ['snippet', 'brandingSettings'], mine: true });
const channel = me.data.items?.[0];
if (!channel) throw new Error('No YouTube channel found for this Google account');
console.log(`Connected to channel: ${channel.snippet.title} (${channel.id})`);

if (task === 'test') {
  const outDir = path.join(ROOT, 'output');
  const dirs = fs.readdirSync(outDir).sort();
  const reel = path.join(outDir, dirs[dirs.length - 1], 'reel.mp4');
  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: { title: 'Test upload (private) #Shorts', description: 'Automation test', categoryId: '24' },
      status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
    },
    media: { body: fs.createReadStream(reel) },
  });
  console.log(`Private test video uploaded: https://youtube.com/shorts/${res.data.id}`);
} else if (task === 'banner') {
  const file = path.join(ROOT, 'assets', 'branding', 'kahani_kaarkhana_youtube_banner_2560x1440.jpg');
  const up = await youtube.channelBanners.insert({ media: { mimeType: 'image/jpeg', body: fs.createReadStream(file) } });
  const branding = channel.brandingSettings || {};
  await youtube.channels.update({
    part: ['brandingSettings'],
    requestBody: {
      id: channel.id,
      brandingSettings: { ...branding, image: { ...(branding.image || {}), bannerExternalUrl: up.data.url } },
    },
  });
  console.log('Channel banner updated');
} else {
  console.error('Usage: node scripts/youtube-tools.js test|banner');
  process.exit(1);
}
