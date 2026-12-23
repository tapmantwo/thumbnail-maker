import type { Box, Detection } from '../src/pipeline.ts';
import * as composer from './composer.ts';

type Item = Box & { label: string; on: boolean };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLCanvasElement>('stage');
const view = stage.getContext('2d')!;
const paint = document.createElement('canvas');
const brush = paint.getContext('2d')!;

const preview = new Image();
let items: Item[] = [];
let artArea: Box;
let logoArea: Box;
let baseName = 'game';
let start: { x: number; y: number } | undefined;
let draft: Box | undefined;

const tool = () => document.querySelector<HTMLInputElement>('input[name=tool]:checked')!.value;
const status = (message: string, isError = false) => {
  $('status').textContent = message;
  $('status').classList.toggle('error', isError);
};

/** Shows a spinner and running timer until the returned function is called, optionally with an error. */
function progress(id: string, message: string) {
  const box = $(id);
  const started = Date.now();
  const tick = () => {
    box.textContent = `${message} ${Math.round((Date.now() - started) / 1000)}s`;
  };
  tick();
  box.className = 'progress busy';
  box.hidden = false;
  const timer = setInterval(tick, 1000);
  return (error?: string) => {
    clearInterval(timer);
    box.className = 'progress error';
    box.textContent = error ?? '';
    box.hidden = !error;
  };
}

async function api(path: string, body: FormData | object) {
  const form = body instanceof FormData;
  const res = await fetch(path, {
    method: 'POST',
    headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ? body : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error);
  return json;
}

function fill(context: CanvasRenderingContext2D, box: Box) {
  context.fillRect(box.x * stage.width, box.y * stage.height, box.width * stage.width, box.height * stage.height);
}

function outline(box: Box, colour: string) {
  view.strokeStyle = colour;
  view.lineWidth = Math.max(2, stage.width / 400);
  view.strokeRect(box.x * stage.width, box.y * stage.height, box.width * stage.width, box.height * stage.height);
}

function draw() {
  view.drawImage(preview, 0, 0);
  const overlay = document.createElement('canvas');
  overlay.width = stage.width;
  overlay.height = stage.height;
  const context = overlay.getContext('2d')!;
  context.fillStyle = '#f0f';
  items.filter((item) => item.on).forEach((item) => fill(context, item));
  context.drawImage(paint, 0, 0);
  view.globalAlpha = 0.45;
  view.drawImage(overlay, 0, 0);
  view.globalAlpha = 1;
  outline(artArea, '#0c6');
  outline(logoArea, '#fb0');
  if (draft) outline(draft, '#fff');
}

function mask() {
  const canvas = document.createElement('canvas');
  canvas.width = stage.width;
  canvas.height = stage.height;
  const context = canvas.getContext('2d')!;
  items.filter((item) => item.on).forEach((item) => fill(context, item));
  context.drawImage(paint, 0, 0);
  return canvas.toDataURL('image/png');
}

function listItems() {
  $('items').replaceChildren(
    ...items.map((item) => {
      const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox', checked: item.on });
      checkbox.onchange = () => {
        item.on = checkbox.checked;
        draw();
      };
      const label = document.createElement('label');
      label.append(checkbox, ` ${item.label}`);
      const row = document.createElement('li');
      row.append(label);
      return row;
    }),
  );
}

async function open(file: File) {
  const picker = $<HTMLInputElement>('file');
  picker.disabled = true;
  $('editor').hidden = true;
  // Set before any API call, so box-on-display still works if the scan is refused.
  composer.reset();
  composer.setScan(file);
  status('');
  const done = progress('upload-progress', 'Reading the box and finding logos. Low resolution scans are upscaled first, which takes longer.');
  let failure: string | undefined;
  try {
    const form = new FormData();
    form.set('scan', file);
    const result: { preview: string; upscaled: boolean; detection: Detection } = await api('/api/scan', form);
    preview.src = result.preview;
    await preview.decode();
    stage.width = paint.width = preview.width;
    stage.height = paint.height = preview.height;
    baseName = file.name.replace(/\.[^.]+$/, '');
    ({ artArea, logo: logoArea } = result.detection);
    items = [{ ...logoArea, label: 'Game logo', on: true }, ...result.detection.remove.map((item) => ({ ...item, on: true }))];
    for (const kind of ['background', 'logo']) {
      $(`${kind}-image`).hidden = $(`${kind}-save`).hidden = true;
      $(`${kind}-progress`).hidden = true;
      $<HTMLInputElement>(`${kind}-notes`).value = '';
      $(`${kind}-image`).removeAttribute('src');
    }
    listItems();
    $('editor').hidden = false;
    draw();
    status(`${result.upscaled ? 'Scan upscaled. ' : ''}Check the highlighted areas, then generate.`);
  } catch (error) {
    failure = (error as Error).message;
  } finally {
    done(failure);
    picker.disabled = false;
    picker.value = '';
  }
}

async function generate(kind: 'background' | 'logo') {
  const button = $<HTMLButtonElement>(`${kind}-go`);
  const name = baseName;
  button.disabled = true;
  button.textContent = 'Generating…';
  status('');
  // A previous result would look like the new one, so hide it while working.
  $(`${kind}-image`).hidden = $(`${kind}-save`).hidden = true;
  const done = progress(`${kind}-progress`, `Generating the ${kind}. This usually takes up to a minute.`);
  let failure: string | undefined;
  try {
    const notes = $<HTMLInputElement>(`${kind}-notes`).value.trim();
    const body = kind === 'background' ? { mask: mask(), artArea, notes } : { box: logoArea, notes };
    const { image } = await api(`/api/${kind}`, body);
    if (name !== baseName) return;
    $<HTMLImageElement>(`${kind}-image`).src = image;
    Object.assign($<HTMLAnchorElement>(`${kind}-save`), {
      href: image,
      download: `${name}-${kind}.${kind === 'logo' ? 'png' : 'jpg'}`,
      hidden: false,
    });
    $(`${kind}-image`).hidden = false;
    await composer.setImage(kind, image, name);
    status(`The ${kind} is ready. Generate again if you're not happy with it.`);
  } catch (error) {
    failure = (error as Error).message;
    // Bring back the previous result, if there was one.
    const hasResult = $<HTMLImageElement>(`${kind}-image`).hasAttribute('src') && name === baseName;
    $(`${kind}-image`).hidden = $(`${kind}-save`).hidden = !hasResult;
  } finally {
    done(failure);
    button.disabled = false;
    button.textContent = `Generate ${kind}`;
  }
}

function position(event: PointerEvent) {
  const bounds = stage.getBoundingClientRect();
  const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
  return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) };
}

function stroke(from: { x: number; y: number }, to: { x: number; y: number }) {
  brush.globalCompositeOperation = tool() === 'erase' ? 'destination-out' : 'source-over';
  brush.strokeStyle = '#f0f';
  brush.lineCap = 'round';
  brush.lineWidth = Number($<HTMLInputElement>('brush').value);
  brush.beginPath();
  brush.moveTo(from.x * paint.width, from.y * paint.height);
  brush.lineTo(to.x * paint.width, to.y * paint.height);
  brush.stroke();
}

stage.onpointerdown = (event) => {
  stage.setPointerCapture(event.pointerId);
  start = position(event);
  if (tool() === 'paint' || tool() === 'erase') {
    stroke(start, start);
    draw();
  }
};

stage.onpointermove = (event) => {
  if (!start) return;
  const now = position(event);
  if (tool() === 'paint' || tool() === 'erase') {
    stroke(start, now);
    start = now;
  } else {
    draft = { x: Math.min(start.x, now.x), y: Math.min(start.y, now.y), width: Math.abs(now.x - start.x), height: Math.abs(now.y - start.y) };
  }
  draw();
};

stage.onpointerup = stage.onpointercancel = () => {
  if (draft && draft.width > 0.01 && draft.height > 0.01) {
    if (tool() === 'art') artArea = draft;
    else if (tool() === 'logo') {
      logoArea = draft;
      Object.assign(items[0], draft);
    } else items.push({ ...draft, label: `Added box ${items.length}`, on: true });
    listItems();
  }
  start = draft = undefined;
  draw();
};

$<HTMLInputElement>('file').onchange = (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) open(file);
};
document.ondragover = (event) => event.preventDefault();
document.ondrop = (event) => {
  event.preventDefault();
  const file = event.dataTransfer?.files[0];
  if (file && !$<HTMLInputElement>('file').disabled) open(file);
};
$('background-go').onclick = () => generate('background');
$('logo-go').onclick = () => generate('logo');
