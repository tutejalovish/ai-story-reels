// One-off YouTube tasks: `test` uploads the newest local reel as a PRIVATE video,
// `banner` sets the channel banner from assets/branding.
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { config, ROOT } from '../src/config.js';
import { buildCaption } from '../src/run.js';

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
  const branding = channel.brandingSettings || {};
  const channelSettings = {
    ...(branding.channel || {}),
    title: 'Kahani Kaarkhana',
    description:
      'हर दिन एक नई जादुई कहानी ✨ बच्चों से लेकर बड़ों तक, पूरे परिवार के लिए मज़ेदार और सीख भरी कहानियाँ। Follow करो और अगला भाग मत छोड़ना!',
    defaultLanguage: 'hi',
  };

  // Name and description first, so a banner failure does not block them
  try {
    await youtube.channels.update({
      part: ['brandingSettings'],
      requestBody: { id: channel.id, brandingSettings: { ...branding, channel: channelSettings } },
    });
    console.log('Channel name and description update sent');
  } catch (e) {
    console.error(`Name/description update failed: ${e.message}`);
  }

  try {
    const file = path.join(ROOT, 'assets', 'branding', 'kahani_kaarkhana_youtube_banner_2560x1440.jpg');
    const up = await youtube.channelBanners.insert({ media: { mimeType: 'image/jpeg', body: fs.createReadStream(file) } });
    await youtube.channels.update({
      part: ['brandingSettings'],
      requestBody: {
        id: channel.id,
        brandingSettings: { ...branding, channel: channelSettings, image: { bannerExternalUrl: up.data.url } },
      },
    });
    console.log('Channel banner updated');
  } catch (e) {
    console.error(`Banner update failed: ${e.message}`);
  }

  const after = await youtube.channels.list({ part: ['snippet'], mine: true });
  console.log(`Channel title now: ${after.data.items?.[0]?.snippet?.title}`);
} else if (task === 'list') {
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads
    || (await youtube.channels.list({ part: ['contentDetails'], mine: true })).data.items[0].contentDetails.relatedPlaylists.uploads;
  const items = (await youtube.playlistItems.list({ part: ['snippet', 'status'], playlistId: uploads, maxResults: 20 })).data.items || [];
  for (const it of items) {
    console.log(`${it.snippet.resourceId.videoId} | ${it.status.privacyStatus} | ${it.snippet.publishedAt} | ${it.snippet.title}`);
  }
} else if (task === 'publish') {
  // Make an uploaded test video public with the real title and description of an episode file
  const videoId = process.argv[3];
  const episodeFile = process.argv[4] || path.join(ROOT, 'examples', 'mock-episode.json');
  if (!videoId) throw new Error('Usage: node scripts/youtube-tools.js publish <videoId> [episode.json]');
  const episode = JSON.parse(fs.readFileSync(episodeFile, 'utf8'));
  const { description, tags } = buildCaption(episode);
  const base = episode.youtube_title || `${episode.title} - Part ${episode.part}`;
  await youtube.videos.update({
    part: ['snippet', 'status'],
    requestBody: {
      id: videoId,
      snippet: {
        title: `${base.slice(0, 88)} #Shorts`,
        description,
        tags: tags.slice(0, 15),
        categoryId: '24',
        defaultLanguage: 'hi',
        defaultAudioLanguage: 'hi',
      },
      status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
    },
  });
  console.log(`Video is now public: https://youtube.com/shorts/${videoId}`);
} else {
  console.error('Usage: node scripts/youtube-tools.js test|banner|list|publish');
  process.exit(1);
}
