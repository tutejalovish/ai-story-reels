import fs from 'node:fs';
import { google } from 'googleapis';
import { config } from '../config.js';

export async function publishYouTube({ file, episode, description, tags }) {
  const { clientId, clientSecret, refreshToken, privacy } = config.publish.youtube;
  if (!clientId || !clientSecret || !refreshToken) throw new Error('YouTube credentials are missing');

  const auth = new google.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });
  const youtube = google.youtube({ version: 'v3', auth });

  const base = episode.youtube_title || (episode.totalParts === 1 ? episode.title : `${episode.title} - Part ${episode.part}`);
  const title = `${base.slice(0, 88)} #Shorts`;

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title,
        description,
        tags: tags.slice(0, 15),
        categoryId: '24', // Entertainment
        defaultLanguage: 'hi',
        defaultAudioLanguage: 'hi',
      },
      status: {
        privacyStatus: privacy,
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: true, // AI-generated content disclosure
      },
    },
    media: { body: fs.createReadStream(file) },
  });
  return { id: res.data.id, url: `https://youtube.com/shorts/${res.data.id}` };
}
