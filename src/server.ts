import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { createServer } from 'vite';
import { background, composeCanvas, detect, logo, prepare } from './pipeline.ts';

process.loadEnvFile('.env');
if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is missing from .env');

const PORT = Number(process.env.PORT ?? 5173);
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40_000_000 } });

// Held in memory only, so nothing is kept once the app is closed.
let scan: Buffer | undefined;

const currentScan = () => {
  if (!scan) throw new Error('Upload a scan first.');
  return scan;
};

const dataUrl = (type: string, data: Buffer) => `data:image/${type};base64,${data.toString('base64')}`;

// Every API call costs money, so refuse requests made by other websites open in the browser.
app.use('/api', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && new URL(origin).host !== req.get('host')) return void res.sendStatus(403);
  next();
});
app.use(express.json({ limit: '20mb' }));

app.post('/api/scan', upload.single('scan'), async (req, res) => {
  if (!req.file) throw new Error('No file received.');
  scan = undefined;
  const prepared = await prepare(req.file.buffer);
  const detection = await detect(prepared.scan);
  const preview = await sharp(prepared.scan).resize(1400, 1400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  scan = prepared.scan;
  res.json({ preview: dataUrl('jpeg', preview), upscaled: prepared.upscaled, detection });
});

app.post('/api/background', async (req, res) => {
  const { mask, artArea, notes } = req.body;
  const canvas = await composeCanvas(currentScan(), Buffer.from(mask.split(',')[1], 'base64'), artArea);
  res.json({ image: dataUrl('jpeg', await background(canvas, notes)) });
});

app.post('/api/logo', async (req, res) => {
  const { box, notes } = req.body;
  res.json({ image: dataUrl('png', await logo(currentScan(), box, notes)) });
});

app.use('/api', (error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: error.message });
});

const vite = await createServer({ root: 'web', server: { middlewareMode: true, hmr: false }, appType: 'spa' });
app.use(vite.middlewares);

app.listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT}`));
