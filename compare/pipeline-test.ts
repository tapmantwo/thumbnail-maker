import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { background, composeCanvas, detect, logo, prepare } from '../src/pipeline.ts';

process.loadEnvFile('.env');

const { scan } = await prepare(await readFile('samples/image.png'));
const found = await detect(scan);
console.log(JSON.stringify(found));

const { width, height } = await sharp(scan).metadata();
const rects = [found.logo, ...found.remove]
  .map((b) => `<rect x="${b.x * width}" y="${b.y * height}" width="${b.width * width}" height="${b.height * height}"/>`)
  .join('');
const mask = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${rects}</svg>`)).png().toBuffer();

const canvas = await composeCanvas(scan, mask, found.artArea);
await writeFile('compare/out/pipeline-canvas.png', canvas);
await writeFile('compare/out/pipeline-background.jpg', await background(canvas));
await writeFile('compare/out/pipeline-logo.png', await logo(scan, found.logo));
