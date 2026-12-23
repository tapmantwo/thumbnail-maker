# Architecture

## Shape

```
web/index.html, style.css
web/main.ts       upload, review of detected areas, generation
web/composer.ts   thumbnail editor and box on display (browser only)
src/server.ts     Express API, serves web/ through Vite middleware
src/pipeline.ts   prepare, detect, composeCanvas, background, logo
src/gemini.ts     the only code that talks to Google
compare/          model comparison and pipeline experiments
```

| Endpoint | In | Out |
| --- | --- | --- |
| `POST /api/scan` | `scan` | JSON: `upscaled`, detection, and the scan only if upscaled |
| `POST /api/background` | `scan`, `mask` PNG, art area, notes | JPG |
| `POST /api/logo` | `scan`, logo box, notes | PNG |

All requests are multipart.

Boxes are fractions (0-1) of the scan, so they are independent of preview size.

## Decisions

### 1. Local web app in TypeScript
Node runs the `.ts` files directly, so there is no build step. `sharp` does server-side image work. Imports between files need the `.ts` extension. No UI framework.

### 2. Cloud AI, not local
The PC only has Intel Iris Xe graphics, too weak for good local image models.

### 3. Nano Banana 3 for images
`gemini-nano-banana-3`, chosen after comparing on the Pipe Mania scan:

| Model | Result |
| --- | --- |
| Nano Banana 3 | Chosen. Kept the face and paint texture; also does transparency and upscaling. Added too much pipework with a naive prompt. |
| Nano Banana Pro | Washed out, large invented splashes, about twice the price |
| OpenAI `gpt-image-2.6-sunburst` | Clean and good, but off-centre and bluer |

One provider means one key. The free Google tier has zero image quota, so billing must be enabled. The app does not use `OPENAI_API_KEY`; only `compare/compare.mjs` does.

### 4. Separate vision model for detection
`gemini-4-hydrogen` returns boxes as structured JSON, falling back to `gemini-helium` when busy. 503 responses are retried.

### 5. The app controls the layout, the model only fills
`composeCanvas` places the art centred on a 1920x1080 canvas and paints everything to be filled magenta (`#ff00ff`). Asking the model to "make it 16:9 and remove things" gave off-centre art and invented content.

Nano Banana 3's hard mask editing was not tried. It is a candidate if fills drift.

Prompt lessons:
- Say that objects cut off at the art edge must be continued, or pipes end in a straight line.
- Say not to add new objects, or the sides fill with clutter.
- For the logo, call it a restoration and forbid embellishment, or it grows extra drips.

### 6. Logo is redrawn, then trimmed
The crop around the logo is sent with a transparent background requested. The result has faint alpha noise, so `trim` clears alpha below 16 before cropping.

### 7. Upscale before detection
Scans whose long edge is under 1600 px go through direct upsampling. It rejects any text prompt.

### 8. The server keeps nothing between requests
The browser holds the scan and sends it with every generation, because Vercel may run each request on a different instance. Nothing is written to disk.

API calls cost money, so cross-origin calls are rejected. Locally the server listens on 127.0.0.1 only. The app has **no login of its own**: when deployed it relies entirely on Vercel Deployment Protection.

### 9. Editor and box on display run in the browser
Canvas 2D only, so edits are instant and free. Box on display must not depend on any API call: `composer.setScan` is called before upload so it still works when the scan is refused.

`composer.ts` does not import from `main.ts`, so it works with saved files and no scan.

### 10. Same code locally and on Vercel
Locally `src/server.ts` serves `web/` through Vite middleware. On Vercel (`VERCEL` is set) it only exports the Express app: `npm run build` puts the page in `public/`, which Vercel serves as static files, and `api/index.ts` runs the app as a function for `/api/*` (see `vercel.json`). Vercel's Express preset is not used, because it deployed the server without the built page.

Vercel limits shape the code:
- Requests and responses are capped at 4.5 MB. The browser re-encodes scans as JPEG of at most 3000 px and 3.5 MB, upscaled scans come back under 3 MB, and generated images are written as a stream.
- Requests are capped at 300 s, so each Google call has a time limit that includes its retries.

## Costs (approximate)

| Action | USD |
| --- | --- |
| Background or logo, each attempt | 0.06 |
| Upscaling a small scan | 0.12 |

## API notes

Google Interactions API, `Api-Revision: 2026-05-20`. Docs: https://ai.google.dev/gemini-api/docs/image-generation. Model names change quickly, so check there before upgrading.
