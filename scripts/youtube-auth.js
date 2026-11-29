// One-time helper: opens Google consent and prints a YouTube refresh token for .env
import 'dotenv/config';
import http from 'node:http';
import { google } from 'googleapis';

const PORT = 5173;
const REDIRECT = `http://localhost:${PORT}/callback`;
const { YOUTUBE_CLIENT_ID: id, YOUTUBE_CLIENT_SECRET: secret } = process.env;

if (!id || !secret) {
  console.error('Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in .env first.');
  process.exit(1);
}

const oauth = new google.auth.OAuth2(id, secret, REDIRECT);
const url = oauth.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  scope: ['https://www.googleapis.com/auth/youtube.upload'],
});

http
  .createServer(async (req, res) => {
    if (!req.url.startsWith('/callback')) return res.end();
    const code = new URL(req.url, REDIRECT).searchParams.get('code');
    const { tokens } = await oauth.getToken(code);
    res.end('Done. You can close this tab.');
    console.log('\nAdd this to .env:\nYOUTUBE_REFRESH_TOKEN=' + tokens.refresh_token);
    process.exit(0);
  })
  .listen(PORT, () => console.log(`Open this URL in your browser and allow access:\n\n${url}\n`));
