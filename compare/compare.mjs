import { readFile, writeFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';

process.loadEnvFile('.env');
const OUT = 'compare/out';
await mkdir(OUT, { recursive: true });

const source = await readFile('samples/image.png');

const BACKGROUND = `This is a scan of a retro video game box cover. Turn it into a clean 16:9 wide illustration.
Remove all of the following: the "Pipe Mania!!" title logo, the Empire publisher logo, every magazine award badge and the thin yellow lines around them, the "Commodore 64/128 DISK" sticker, the yellow frame and the white box border.
Keep the original illustration (screaming face, plumber with wrench, orange pipes, green slime) centred at full height, in the same art style and composition, and repair whatever was hidden behind the removed items.
Extend the artwork naturally to the left and right to fill the whole frame. No text, no logos, no borders.`;

const LOGO = `Extract only the "Pipe Mania!!" title logo from this box cover, including its green slime drips and dots.
Reproduce the lettering, shape and colours exactly, sharp and clean, on a fully transparent background. Nothing else.`;

async function gemini(model, prompt, image, format) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'x-goog-api-key': process.env.GEMINI_API_KEY,
      'Content-Type': 'application/json',
      'Api-Revision': '2026-05-20',
    },
    body: JSON.stringify({
      model,
      input: [
        ...(prompt ? [{ type: 'text', text: prompt }] : []),
        { type: 'image', mime_type: 'image/png', data: image.toString('base64') },
      ],
      response_format: { type: 'image', ...format },
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(json));
  const images = (json.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content)
    .filter((c) => c.type === 'image');
  if (!images.length) throw new Error(`No image returned: ${JSON.stringify(json).slice(0, 500)}`);
  return { data: Buffer.from(images.at(-1).data, 'base64'), usage: json.usage };
}

async function openai(prompt, image, options) {
  const form = new FormData();
  form.set('model', 'gpt-image-2.6-sunburst');
  form.set('prompt', prompt);
  form.set('image[]', new Blob([image], { type: 'image/png' }), 'cover.png');
  for (const [key, value] of Object.entries(options)) form.set(key, value);
  const res = await fetch('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(JSON.stringify(json));
  return { data: Buffer.from(json.data[0].b64_json, 'base64'), usage: json.usage };
}

async function run(name, job) {
  if (!name.startsWith(process.argv[2] ?? '')) return;
  const started = Date.now();
  try {
    const { data, usage } = await job();
    const meta = await sharp(data).metadata();
    const file = `${OUT}/${name}.${meta.format === 'jpeg' ? 'jpg' : meta.format}`;
    await writeFile(file, data);
    const alpha = meta.hasAlpha ? (await sharp(data).stats()).channels[3].min : 255;
    console.log(JSON.stringify({ name, file, size: `${meta.width}x${meta.height}`, transparent: alpha < 255, seconds: Math.round((Date.now() - started) / 1000), usage }));
    return data;
  } catch (error) {
    console.log(JSON.stringify({ name, error: String(error.message).slice(0, 600) }));
  }
}

const wide = { aspect_ratio: '16:9', image_size: '2K' };

const [nb3Background] = await Promise.all([
  run('nb3-background', () => gemini('gemini-nano-banana-3', BACKGROUND, source, wide)),
  run('nbpro-background', () => gemini('gemini-3-pro-image', BACKGROUND, source, wide)),
  run('openai-background', () => openai(BACKGROUND, source, { size: '2048x1152', quality: 'high' })),
  run('nb3-logo', () => gemini('gemini-nano-banana-3', LOGO, source, { background: 'transparent', image_size: '2K' })),
  run('openai-logo', () => openai(LOGO, source, { size: '2048x1152', quality: 'high', background: 'transparent', output_format: 'png' })),
]);

// The sample scan is high resolution, so shrink it to simulate a poor one.
const small = await sharp(source).resize({ width: 425 }).png().toBuffer();
await writeFile(`${OUT}/lowres-input.png`, small);
await run('nb3-upscale', () => gemini('gemini-nano-banana-3', null, small, { image_size: '4K' }));

if (nb3Background) {
  await sharp(nb3Background).resize(1920, 1080).jpeg({ quality: 92 }).toFile(`${OUT}/nb3-thumbnail-background.jpg`);
}
