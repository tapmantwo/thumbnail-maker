import { existsSync } from 'node:fs';
import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { background, composeCanvas, detect, logo, prepare } from './pipeline.ts';

// On Vercel the key comes from the project settings and there is no .env file.
if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');

const PORT = Number(process.env.PORT ?? 5173);
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4_500_000 } });
const generation = upload.fields([{ name: 'scan', maxCount: 1 }, { name: 'mask', maxCount: 1 }]);

// Vercel rejects responses over 4.5 MB, and base64 adds a third.
const MAX_SCAN_BYTES = 3_000_000;

// The server keeps nothing between requests, so the browser sends the scan every time.
const part = (req: express.Request, name: 'scan' | 'mask') => {
  const file = (req.files as Record<string, Express.Multer.File[]> | undefined)?.[name]?.[0];
  if (!file) throw new Error(`No ${name} received.`);
  return file.buffer;
};

async function smallJpeg(png: Buffer): Promise<Buffer> {
  for (let quality = 95; ; quality -= 5) {
    const jpg = await sharp(png).jpeg({ quality, chromaSubsampling: '4:4:4' }).toBuffer();
    if (jpg.length <= MAX_SCAN_BYTES || quality <= 60) return jpg;
  }
}

/** Written in pieces so that Vercel streams it, which is not subject to the response size limit. */
function sendImage(res: express.Response, type: 'jpeg' | 'png', data: Buffer) {
  res.type(type);
  res.write(data);
  res.end();
}

// Every API call costs money, so refuse requests made by other websites open in the browser.
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && new URL(origin).host !== req.get('host')) return void res.sendStatus(403);
  next();
});

app.post('/api/scan', upload.single('scan'), async (req, res) => {
  if (!req.file) throw new Error('No file received.');
  const prepared = await prepare(req.file.buffer);
  const detection = await detect(prepared.scan);
  // The browser already has the scan, unless it was upscaled here.
  const scan = prepared.upscaled ? `data:image/jpeg;base64,${(await smallJpeg(prepared.scan)).toString('base64')}` : undefined;
  res.json({ scan, upscaled: prepared.upscaled, detection });
});

app.post('/api/background', generation, async (req, res) => {
  const { artArea, notes } = req.body;
  const canvas = await composeCanvas(part(req, 'scan'), part(req, 'mask'), JSON.parse(artArea));
  sendImage(res, 'jpeg', await background(canvas, notes));
});

app.post('/api/logo', generation, async (req, res) => {
  const { box, notes } = req.body;
  sendImage(res, 'png', await logo(part(req, 'scan'), JSON.parse(box), notes));
});

app.use('/api', (error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

// Vercel serves the built page from public/ and runs the exported app itself.
if (!process.env.VERCEL) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: 'web', server: { middlewareMode: true, hmr: false }, appType: 'spa' });
  app.use(vite.middlewares);
  app.listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
}

export default app;
