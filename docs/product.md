# Product decisions

Recorded December 2026.

## Goal

From a flat scan of a game box front, produce the parts of a YouTube thumbnail and combine them in the app, replacing a manual step in Canva.

## Terms

| Term | Meaning |
| --- | --- |
| Scan | The flat image of the box front that the user supplies |
| Art area | The illustration, without the outer box border |
| Removal | Anything to erase: publisher and developer logos, console banners, ratings, seals, badges, stickers, prices, taglines, blurbs |
| Game logo | The game's title lettering, produced as its own image |
| Background | The 1920x1080 artwork with removals and game logo gone |
| Box on display | A no-AI scene: the scan, unaltered, on a simple backdrop |
| Thumbnail | Background (or box on display) plus logo and effects |

## Agreed behaviour

**Input**
- The user supplies the scan. No photo cleanup and no searching by game name.
- One game at a time. No batch queue and no history of past games.

**Background**
- AI may invent artwork to fill removals and extend to 16:9, but it should still clearly be the original picture.
- Art is always centred at full height, with the sides extended.
- Exact original pixels do not matter; finished quality does.
- Low resolution scans are upscaled properly, not just stretched.
- Output: 1920x1080 JPG under 2 MB.

**Logo**
- Output: tightly trimmed transparent PNG.
- Originally agreed: cut out from the scan, with AI rebuild as a fallback. **As built: always an AI redraw.** A cutout option can be added if wanted.

**Review**
- Auto-detect, then the user reviews: untick items, add boxes, paint, erase, redraw logo or art area.
- Retry with optional typed instructions.

**Thumbnail editor**
- Drag, resize (proportions kept), rotate. Snaps to centre and margins. Arrow keys nudge.
- Logo effects: drop shadow, coloured outline.
- Background effects: darken and blur, either around the logo or over the whole image.
- Each new game starts with the logo bottom centre and no effects. No remembered settings or presets.
- Regenerating for the same game keeps placement and effects.
- Previously downloaded background and logo files can be loaded back.
- Downloads: thumbnail JPG, plus the separate background and logo.

**Box on display**
- Added because Google refused a game based on Marvel characters ("prohibited content guidelines").
- Scan shown verbatim, **centred by default**, with position, tilt and backdrop (blurred cover or colour) controls.
- Available at any time, costs nothing, works when the AI refuses.

**Feedback**
- Every slow action shows a spinner and elapsed time next to where it was started. Without this the app looked like it had crashed.

**Hosting**
- The owner wants to use it from several devices, including when the PC is off, so it is to be deployed to Vercel. Chosen over Tailscale or a private server.
- Only the owner may use it: Vercel Authentication on **All Deployments**.

## Declined or deferred

- YouTube timestamp guide, small-size preview
- Extra text or images on the thumbnail
- OpenAI as a fallback for refused boxes (offered, not taken up)
- Disguising or altering artwork to get past a content filter (not to be done)

## Status

Built and in use.

**Not yet verified**
- Deployment to Vercel: prepared, never deployed
- Use on a phone or tablet
- Painting, erasing, adding removal boxes and unticking items in the browser
- Automatic upscaling inside the app (only tried in the model comparison)
- Box on display with the real Marvel scan

**Known limitations**
- Logo colour varies noticeably between generations.
- Backgrounds occasionally show a faint vertical seam in plain areas.
- Upscaling can garble small lettering.
- Refreshing the page loses the editor layout.
