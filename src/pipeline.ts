import sharp from 'sharp';
import { generateImage, generateJson, image, text } from './gemini.ts';

/** Fractions (0-1) of the scan's width and height. */
export type Box = { x: number; y: number; width: number; height: number };
export type Detection = { artArea: Box; logo: Box; remove: (Box & { label: string })[] };

const WIDTH = 1920;
const HEIGHT = 1080;
const MARKER = { r: 255, g: 0, b: 255 };
const MAX_BYTES = 2_000_000;

export async function prepare(scan: Buffer): Promise<{ scan: Buffer; upscaled: boolean }> {
  const png = await sharp(scan).rotate().flatten({ background: 'white' }).png().toBuffer();
  const { width, height } = await sharp(png).metadata();
  if (Math.max(width, height) >= 1600) return { scan: png, upscaled: false };
  // Direct upsampling rejects any text input.
  // Leaves time for detection in the same request.
  const larger = await generateImage([image(png)], { image_size: '4K' }, 140_000);
  return { scan: await sharp(larger).png().toBuffer(), upscaled: true };
}

const boxSchema = { type: 'array', items: { type: 'integer' }, minItems: 4, maxItems: 4 };

const toBox = ([top, left, bottom, right]: number[]): Box => ({
  x: left / 1000,
  y: top / 1000,
  width: (right - left) / 1000,
  height: (bottom - top) / 1000,
});

export async function detect(scan: Buffer): Promise<Detection> {
  const small = await sharp(scan).resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const found = await generateJson<{ art_area: number[]; game_logo: number[]; remove: { label: string; box_2d: number[] }[] }>(
    [
      image(small),
      text(`This is the front cover of a video game box. Return boxes as [ymin, xmin, ymax, xmax] scaled 0-1000.
art_area: the rectangle containing the illustration, excluding any outer box border or frame around it.
game_logo: the game's title logo, including every decorative part of it.
remove: every other thing that is not part of the illustration, one entry each: publisher and developer logos, console or format banners, age ratings, quality seals, award badges and the lines framing them, price labels, stickers, taglines, blurbs and any other text. Do not include the game logo, or characters and objects belonging to the illustration.`),
    ],
    {
      type: 'object',
      properties: {
        art_area: boxSchema,
        game_logo: boxSchema,
        remove: {
          type: 'array',
          items: { type: 'object', properties: { label: { type: 'string' }, box_2d: boxSchema }, required: ['label', 'box_2d'] },
        },
      },
      required: ['art_area', 'game_logo', 'remove'],
    },
  );
  return {
    artArea: toBox(found.art_area),
    logo: toBox(found.game_logo),
    remove: found.remove.map((item) => ({ label: item.label, ...toBox(item.box_2d) })),
  };
}

async function pixels(scan: Buffer, box: Box) {
  const { width, height } = await sharp(scan).metadata();
  const left = Math.min(Math.max(Math.round(box.x * width), 0), width - 1);
  const top = Math.min(Math.max(Math.round(box.y * height), 0), height - 1);
  return {
    left,
    top,
    width: Math.max(1, Math.min(Math.round(box.width * width), width - left)),
    height: Math.max(1, Math.min(Math.round(box.height * height), height - top)),
  };
}

/**
 * Centres the art on a 16:9 canvas, with everything the model has to paint filled in magenta.
 * The mask is a PNG matching the scan, opaque wherever something is to be removed.
 */
export async function composeCanvas(scan: Buffer, mask: Buffer, artArea: Box): Promise<Buffer> {
  const { width, height } = await sharp(scan).metadata();
  const alpha = await sharp(mask).resize(width, height, { fit: 'fill' }).ensureAlpha().extractChannel('alpha').threshold(32).toBuffer();
  const marker = await sharp({ create: { width, height, channels: 3, background: MARKER } })
    .joinChannel(alpha)
    .png()
    .toBuffer();
  const marked = await sharp(scan).composite([{ input: marker }]).png().toBuffer();
  const art = await sharp(marked)
    .extract(await pixels(scan, artArea))
    .resize(WIDTH, HEIGHT, { fit: 'inside' })
    .png()
    .toBuffer();
  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: MARKER } })
    .composite([{ input: art, gravity: 'centre' }])
    .png()
    .toBuffer();
}

export async function background(canvas: Buffer, notes = ''): Promise<Buffer> {
  const painted = await generateImage(
    [
      image(canvas),
      text(`The solid magenta areas of this picture are blank and must be painted in. Everything else is finished retro video game box art.
Fill the magenta so the result looks like one seamless original illustration.
- Behind removed items, continue whatever surrounds them.
- Every object that touches the edge of the existing art (pipes, limbs, scenery and so on) is cropped there and MUST be continued into the magenta until it ends naturally or leaves the picture. Nothing may stop in a straight line where the art used to end.
- Apart from that, fill the sides with the plain backdrop, matching its colours, lighting and paint texture so no seam is visible. Keep it calm and uncluttered: do not add new characters, objects, splashes or structures.
- Do not move, resize or restyle the existing art.
- No text, logos, badges, frames or borders. No magenta may remain.${notes && `\nAlso: ${notes}`}`),
    ],
    { aspect_ratio: '16:9', image_size: '2K' },
  );
  const resized = await sharp(painted).resize(WIDTH, HEIGHT).png().toBuffer();
  for (let quality = 94; ; quality -= 6) {
    const jpg = await sharp(resized).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer();
    if (jpg.length < MAX_BYTES || quality <= 60) return jpg;
  }
}

export async function logo(scan: Buffer, box: Box, notes = ''): Promise<Buffer> {
  const pad = 0.02;
  const region = { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 };
  const crop = await sharp(scan).extract(await pixels(scan, region)).png().toBuffer();
  const extracted = await generateImage(
    [
      image(crop),
      text(`Extract only the game's title logo from this picture, including all of its decorative parts.
This is a faithful restoration, not a redesign: trace the exact outline of every letter, dot and drip, with the same count, size and position, and keep the same colours. Never add, lengthen or embellish anything.
Make it sharp and clean, on a transparent background. Complete any part hidden by something in front of it. No other artwork, outer glow or drop shadow that is not in the original.${notes && `\nAlso: ${notes}`}`),
    ],
    { background: 'transparent', image_size: '2K' },
  );
  return trim(extracted);
}

/** Crops to the visible pixels. The model leaves faint alpha noise in empty areas, so it is cleared first. */
async function trim(png: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const alpha = (y * info.width + x) * 4 + 3;
      if (data[alpha] < 16) {
        data[alpha] = 0;
        continue;
      }
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) throw new Error('The extracted logo was empty. Try again.');
  return sharp(data, { raw: info })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .png()
    .toBuffer();
}
