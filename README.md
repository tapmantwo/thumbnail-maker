# Box Art Thumbnails

Turns a scan of a game's front cover into two files for a YouTube thumbnail:

- `<name>-background.jpg`: the artwork at 1920x1080 with logos, badges and stickers removed
- `<name>-logo.png`: the game logo on a transparent background

You can then combine them in the app: drag, resize and rotate the logo, add effects, and download `<name>-thumbnail.jpg`. Previously downloaded files can be loaded back in, and editing costs nothing.

If the AI refuses a box (for example, licensed characters), or you would rather not use it, **box on display** shows the scan exactly as it is on a simple backdrop. It runs in the browser and costs nothing.

## Run it

1. Put your Google API key (with billing enabled) in `.env` as `GEMINI_API_KEY=...`
2. `npm install`
3. `npm start`, then open http://localhost:5173

## Deploy to Vercel

The app has no login, so anyone who can open it can spend your Google credit. Keep this order:

1. Create the Vercel project (`npx vercel link`, or import the Git repository). Do not add the key yet; the first deployment will fail to start, which is expected.
2. In **Settings > Deployment Protection**, choose **Vercel Authentication** and **All Deployments**. The default leaves the main address public.
3. Add `GEMINI_API_KEY` in **Settings > Environment Variables**, then redeploy (`npx vercel --prod`).
4. Set a spending limit with Google.
5. Open the address while signed out and check that it asks you to log in.

Vercel's Hobby plan is for non-commercial use only.

Scans are sent to Google for processing. The app itself saves nothing; download the results you want to keep.

Each generation is charged, including retries: roughly $0.06 per image, plus about $0.12 when a low resolution scan has to be upscaled.
