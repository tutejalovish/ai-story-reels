# AI Story Reels

Fully automated 3D-animated Hindi story reels:

```
LLM story (series continuity) -> 3D scene images -> cinematic camera moves
-> Hindi voiceover -> captions + transitions + music -> reel.mp4
-> YouTube Shorts + Instagram Reels + Facebook Reels
```

Every run makes the next episode of the running story (Part 1, 2, 3 with cliffhangers), then starts a new story.

## Requirements

- Node.js 18+
- FFmpeg built with libass (`ffmpeg -filters | grep " ass "`)
- Python 3 + `pip install edge-tts` (free Hindi neural voice)

```bash
npm install
cp .env.example .env   # fill in keys
npm run mock           # offline test: placeholder images, no posting
npm run episode:dry    # real AI story + images + voice, no posting
npm run episode        # full run including posting
pm2 start ecosystem.config.cjs   # runs daily on POST_CRON (IST)
```

Output for every run lands in `output/<date>_partN/` (`reel.mp4`, `episode.json`, `caption.txt`, `posted.json`).

## Run free on GitHub Actions (no server)

The workflow in `.github/workflows/daily-reel.yml` makes and posts one reel every day at 6 PM IST.

1. Create a GitHub repo (public = unlimited free Actions minutes; private = about 2,000 free minutes/month, enough for one reel a day) and push this folder.
2. Repo -> **Settings -> Secrets and variables -> Actions -> Secrets**, add the ones you use:

   | Secret | Needed for |
   |---|---|
   | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` | Story |
   | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Free 3D images (Workers AI) |
   | `KAGGLE_USERNAME`, `KAGGLE_API_TOKEN` | Free motion: animates each image on a Kaggle GPU |
   | `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN` | YouTube |
   | `META_PAGE_ACCESS_TOKEN`, `FACEBOOK_PAGE_ID`, `INSTAGRAM_USER_ID` | Instagram + Facebook |

   Get `YOUTUBE_REFRESH_TOKEN` once on your own computer with `npm run youtube:auth` (it needs a browser).
3. Same page -> **Variables** tab (optional, non-secret settings): `STORY_PROVIDER`, `IMAGE_PROVIDER`, `PLATFORMS`, `YOUTUBE_PRIVACY`, `EDGE_VOICE`. Anything unset uses the defaults from `.env.example`.
4. **Actions** tab -> *Daily story reel* -> **Run workflow** with mode `dry`. Download the reel from the run's *Artifacts* and check it.
5. Happy with it? Run once with mode `post`. After that the schedule posts daily on its own.

Series progress is saved in `data/state.json`, which the workflow commits back after each posted episode, so Part 2 continues from Part 1. To change the time, edit the `cron` line (it is in UTC: IST minus 5:30).

## Motion (free)

With Kaggle secrets set, each scene image is sent to a private Kaggle notebook that animates it with LTX-Video on Kaggle's free weekly GPU quota (phone-verified account needed). If Kaggle is busy or fails, the reel still renders with camera moves. LTX-Video is free for creators under its revenue threshold; videos must be disclosed as AI-generated (done automatically on YouTube). Set the variable `MOTION_PROVIDER=none` to turn it off.

## Images

`IMAGE_PROVIDER=auto` (default) uses Cloudflare Workers AI when its keys are set, otherwise the slower keyless Pollinations service. Both are free.

## Getting the keys

**Images (free): Cloudflare Workers AI**
1. Sign up free at dash.cloudflare.com.
2. Open *AI -> Workers AI*, click *Use REST API*: copy the Account ID and create a Workers AI API token.
3. Add them as `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The free daily quota easily covers one episode a day.

**Story (pick one)**
- Gemini: get an API key at Google AI Studio -> `GEMINI_API_KEY`.
- Claude: get an API key at console.anthropic.com -> `ANTHROPIC_API_KEY`, set `STORY_PROVIDER=anthropic`.

**YouTube**
1. Google Cloud Console -> new project -> enable *YouTube Data API v3*.
2. OAuth consent screen (External) -> add yourself as a test user, then publish the app (testing-mode refresh tokens expire after 7 days).
3. Credentials -> OAuth client ID -> *Web application*, redirect URI `http://localhost:5173/callback`.
4. Put client ID/secret in `.env`, run `npm run youtube:auth`, open the link, copy the printed `YOUTUBE_REFRESH_TOKEN`.
5. Note: new API projects may upload as private until the project passes Google's API audit. Default quota allows about 6 uploads/day.

**Instagram + Facebook (one token for both)**
1. Make Instagram a Professional (Creator/Business) account and link it to a Facebook Page.
2. developers.facebook.com -> create an app (Business) -> add *Instagram Graph API* and *Facebook Login for Business*.
3. Graph API Explorer: generate a user token with `pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish, business_management`.
4. Exchange it for a long-lived user token, then call `GET /me/accounts` to get the never-expiring **Page access token** and Page ID.
5. `GET /{page-id}?fields=instagram_business_account` gives `INSTAGRAM_USER_ID`.

## Customizing

- `config/series.json`: channel name, genre, characters (keep descriptions detailed for consistency), visual style, parts per story, scenes per episode, hashtags.
- `assets/music/`: drop royalty-free tracks (e.g. YouTube Audio Library); one is picked at random and mixed under the voice.
- `POST_CRON`: e.g. `0 9,18 * * *` for two posts a day.

## Monetization notes

- YouTube can demonetize "mass-produced or repetitive" content. Keep stories original, characters consistent, and vary hooks; review a few episodes by hand each week.
- AI content is disclosed automatically on YouTube (`containsSyntheticMedia`). Keep Meta's AI label on as well.
- Only use music you have rights to.
