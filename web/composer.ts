const WIDTH = 1920;
const HEIGHT = 1080;
const MARGIN = 40;
const SNAP = 18;
const HANDLE = 16;
const ROTATE_STEM = 60;
const MAX_BYTES = 2_000_000;

type Point = { x: number; y: number };
type Drag =
  | { mode: 'move'; offset: Point }
  | { mode: 'resize'; distance: number; width: number }
  | { mode: 'rotate'; offset: number };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $<HTMLCanvasElement>('thumbnail');
stage.width = WIDTH;
stage.height = HEIGHT;
const view = stage.getContext('2d')!;

type Picture = HTMLImageElement | HTMLCanvasElement;

let background: Picture | undefined;
/** The most recently chosen scan, and the cover being displayed when in box-on-display mode. */
let scan: File | undefined;
let box: { image: HTMLImageElement; colour: string } | undefined;
let logo: HTMLImageElement | undefined;
let name = 'game';
/** Centre of the logo, its width and its angle in radians, in thumbnail pixels. */
const place = { x: 0, y: 0, width: 0, angle: 0 };
let placed = false;
let drag: Drag | undefined;
let guides: { x?: number; y?: number } = {};

const value = (id: string) => Number($<HTMLInputElement>(id).value);
const checked = (id: string) => $<HTMLInputElement>(id).checked;
const logoHeight = () => (place.width * logo!.naturalHeight) / logo!.naturalWidth;

function canvas(width: number, height: number) {
  const element = Object.assign(document.createElement('canvas'), { width: Math.ceil(width), height: Math.ceil(height) });
  return [element, element.getContext('2d')!] as const;
}

function resetPlacement() {
  if (!logo) return;
  const aspect = logo.naturalWidth / logo.naturalHeight;
  place.width = Math.min(WIDTH * 0.6, HEIGHT * 0.4 * aspect);
  place.x = WIDTH / 2;
  place.y = HEIGHT - MARGIN - logoHeight() / 2;
  place.angle = 0;
  placed = true;
}

export function reset() {
  background = logo = box = undefined;
  $('box-options').hidden = true;
  placed = false;
  $<HTMLFormElement>('effects').reset();
  $('composer-editor').hidden = $('composer-hint').hidden = true;
}

export async function setImage(kind: 'background' | 'logo', src: string, baseName: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (kind === 'background') {
    background = image;
    name = baseName;
    box = undefined;
    $('box-options').hidden = true;
  } else logo = image;
  refresh();
}

function refresh() {
  if (!placed) resetPlacement();
  $('composer-editor').hidden = !background;
  $('composer-hint').hidden = !!background;
  render();
}

let blurCache: { image: Picture; radius: number; result: HTMLCanvasElement } | undefined;

function blurred(radius: number) {
  if (blurCache?.image !== background || blurCache?.radius !== radius) {
    const [result, context] = canvas(WIDTH, HEIGHT);
    context.filter = `blur(${radius}px)`;
    // Overdrawn so the blur has no transparent fringe at the edges.
    const bleed = radius * 3;
    cover(context, background!, -bleed, -bleed, WIDTH + bleed * 2, HEIGHT + bleed * 2);
    blurCache = { image: background!, radius, result };
  }
  return blurCache!.result;
}

function cover(context: CanvasRenderingContext2D, image: Picture, x: number, y: number, width: number, height: number) {
  const scale = Math.max(width / image.width, height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  context.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

/** The scan shown exactly as it is, as an object on a simple backdrop. */
function boxScene() {
  const { image, colour } = box!;
  const [element, context] = canvas(WIDTH, HEIGHT);
  context.imageSmoothingQuality = 'high';

  if ($<HTMLSelectElement>('box-backdrop').value === 'blur') {
    context.filter = 'blur(45px) brightness(0.5) saturate(1.3)';
    cover(context, image, -135, -135, WIDTH + 270, HEIGHT + 270);
    context.filter = 'none';
  } else {
    context.fillStyle = colour;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    const shade = context.createRadialGradient(WIDTH / 2, HEIGHT / 2, 0, WIDTH / 2, HEIGHT / 2, WIDTH * 0.6);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)');
    shade.addColorStop(1, 'rgb(0 0 0 / 0.75)');
    context.fillStyle = shade;
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }

  const angle = (value('box-tilt') * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const scale = Math.min(
    (HEIGHT - MARGIN * 3) / (image.width * sin + image.height * cos),
    (WIDTH - MARGIN * 4) / (image.width * cos + image.height * sin),
  );
  const width = image.width * scale;
  const height = image.height * scale;
  const half = (width * cos + height * sin) / 2;
  const positions: Record<string, number> = { left: MARGIN * 3 + half, centre: WIDTH / 2, right: WIDTH - MARGIN * 3 - half };

  context.translate(positions[$<HTMLSelectElement>('box-position').value], HEIGHT / 2);
  context.rotate(angle);
  context.shadowColor = 'rgb(0 0 0 / 0.7)';
  context.shadowBlur = 45;
  context.shadowOffsetX = 22;
  context.shadowOffsetY = 26;
  context.drawImage(image, -width / 2, -height / 2, width, height);
  return element;
}

function averageColour(image: Picture) {
  const [, context] = canvas(1, 1);
  context.drawImage(image, 0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
}

async function showBox(file: File) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  await image.decode();
  URL.revokeObjectURL(url);
  box = { image, colour: averageColour(image) };
  $<HTMLInputElement>('box-colour').value = box.colour;
  $('box-options').hidden = false;
  name = file.name.replace(/\.[^.]+$/, '');
  background = boxScene();
  refresh();
}

export function setScan(file: File) {
  scan = file;
  $('box-current').hidden = false;
}

/** A feathered oval that follows the logo, used to limit the dimming and blur. */
function patch() {
  const [element, context] = canvas(WIDTH, HEIGHT);
  context.filter = 'blur(70px)';
  context.translate(place.x, place.y);
  context.rotate(place.angle);
  context.beginPath();
  context.ellipse(0, 0, place.width * 0.6, logoHeight() * 0.75, 0, 0, Math.PI * 2);
  context.fill();
  return element;
}

function drawBackground(context: CanvasRenderingContext2D) {
  const dim = value('dim') / 100;
  const blur = value('blur');
  const local = $<HTMLSelectElement>('dim-area').value === 'logo' && logo !== undefined;
  cover(context, background!, 0, 0, WIDTH, HEIGHT);
  if (!dim && !blur) return;

  const [layer, paint] = canvas(WIDTH, HEIGHT);
  if (blur) paint.drawImage(blurred(blur), 0, 0);
  else cover(paint, background!, 0, 0, WIDTH, HEIGHT);
  paint.fillStyle = `rgb(0 0 0 / ${dim})`;
  paint.fillRect(0, 0, WIDTH, HEIGHT);
  if (local) {
    paint.globalCompositeOperation = 'destination-in';
    paint.drawImage(patch(), 0, 0);
  }
  context.drawImage(layer, 0, 0);
}

let spriteCache: { key: string; image: HTMLImageElement; result: HTMLCanvasElement } | undefined;

/** The logo at its current size, with the outline if one is wanted. */
function sprite() {
  const thickness = checked('outline') ? value('outline-size') : 0;
  const colour = $<HTMLInputElement>('outline-colour').value;
  const width = Math.round(place.width);
  const height = Math.round(logoHeight());
  const key = `${width} ${height} ${thickness} ${colour}`;
  if (spriteCache?.key === key && spriteCache.image === logo) return spriteCache.result;

  const [result, context] = canvas(width + thickness * 2, height + thickness * 2);
  context.imageSmoothingQuality = 'high';
  if (thickness) {
    const [silhouette, paint] = canvas(width, height);
    paint.drawImage(logo!, 0, 0, width, height);
    paint.globalCompositeOperation = 'source-in';
    paint.fillStyle = colour;
    paint.fillRect(0, 0, width, height);
    for (let step = 0; step < 48; step++) {
      const angle = (step / 48) * Math.PI * 2;
      context.drawImage(silhouette, thickness * (1 + Math.cos(angle)), thickness * (1 + Math.sin(angle)));
    }
  }
  context.drawImage(logo!, thickness, thickness, width, height);
  spriteCache = { key, image: logo!, result };
  return result;
}

function drawLogo(context: CanvasRenderingContext2D) {
  const image = sprite();
  context.save();
  if (checked('shadow')) {
    const strength = value('shadow-size') / 100;
    context.shadowColor = `rgb(0 0 0 / ${0.5 + strength * 0.45})`;
    context.shadowBlur = 10 + strength * 40;
    context.shadowOffsetX = context.shadowOffsetY = 6 + strength * 24;
  }
  context.translate(place.x, place.y);
  context.rotate(place.angle);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  context.restore();
}

/** Converts a point relative to the logo's unrotated centre into thumbnail pixels. */
function toStage(x: number, y: number): Point {
  const cos = Math.cos(place.angle);
  const sin = Math.sin(place.angle);
  return { x: place.x + x * cos - y * sin, y: place.y + x * sin + y * cos };
}

function handles() {
  const w = place.width / 2;
  const h = logoHeight() / 2;
  return { corners: [toStage(-w, -h), toStage(w, -h), toStage(w, h), toStage(-w, h)], rotate: toStage(0, -h - ROTATE_STEM) };
}

/** Screen pixels to thumbnail pixels, so handles stay a usable size however small the canvas is shown. */
const zoom = () => WIDTH / (stage.getBoundingClientRect().width || WIDTH);

function drawHandles() {
  const { corners, rotate } = handles();
  const size = HANDLE * zoom() * 0.75;
  const top = toStage(0, -logoHeight() / 2);
  view.strokeStyle = '#fff';
  view.fillStyle = '#4666e5';
  view.lineWidth = 2 * zoom();
  view.beginPath();
  corners.forEach((point, i) => view[i ? 'lineTo' : 'moveTo'](point.x, point.y));
  view.closePath();
  view.moveTo(top.x, top.y);
  view.lineTo(rotate.x, rotate.y);
  view.stroke();
  for (const point of corners) {
    view.fillRect(point.x - size / 2, point.y - size / 2, size, size);
    view.strokeRect(point.x - size / 2, point.y - size / 2, size, size);
  }
  view.beginPath();
  view.arc(rotate.x, rotate.y, size / 2, 0, Math.PI * 2);
  view.fill();
  view.stroke();

  view.strokeStyle = '#0ff';
  view.beginPath();
  if (guides.x !== undefined) {
    view.moveTo(guides.x, 0);
    view.lineTo(guides.x, HEIGHT);
  }
  if (guides.y !== undefined) {
    view.moveTo(0, guides.y);
    view.lineTo(WIDTH, guides.y);
  }
  view.stroke();
}

function render(withHandles = true) {
  if (!background) return;
  drawBackground(view);
  if (!logo) return;
  drawLogo(view);
  if (withHandles) drawHandles();
  $<HTMLInputElement>('logo-size').value = String(Math.round((place.width / WIDTH) * 100));
  $<HTMLInputElement>('logo-angle').value = String(Math.round((place.angle * 180) / Math.PI));
}

/** Snaps the rotated logo's bounds to the centre or an even margin, and returns the guide line used. */
function snap(position: number, half: number, limit: number) {
  const targets = [
    { at: limit / 2, line: limit / 2 },
    { at: MARGIN + half, line: MARGIN },
    { at: limit - MARGIN - half, line: limit - MARGIN },
  ];
  const target = targets.find((t) => Math.abs(t.at - position) < SNAP);
  return target ? { position: target.at, line: target.line } : { position, line: undefined };
}

function pointer(event: PointerEvent): Point {
  const bounds = stage.getBoundingClientRect();
  return { x: ((event.clientX - bounds.left) / bounds.width) * WIDTH, y: ((event.clientY - bounds.top) / bounds.height) * HEIGHT };
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (point: Point) => Math.atan2(point.y - place.y, point.x - place.x);
const clampWidth = (width: number) => Math.min(Math.max(width, WIDTH * 0.05), WIDTH * 1.2);

function hit(point: Point): Drag | undefined {
  if (!logo) return;
  const { corners, rotate } = handles();
  const reach = HANDLE * zoom();
  if (distance(point, rotate) < reach) return { mode: 'rotate', offset: place.angle - angleTo(point) };
  if (corners.some((corner) => distance(point, corner) < reach)) {
    return { mode: 'resize', distance: distance(point, place), width: place.width };
  }
  const cos = Math.cos(-place.angle);
  const sin = Math.sin(-place.angle);
  const x = (point.x - place.x) * cos - (point.y - place.y) * sin;
  const y = (point.x - place.x) * sin + (point.y - place.y) * cos;
  if (Math.abs(x) <= place.width / 2 && Math.abs(y) <= logoHeight() / 2) {
    return { mode: 'move', offset: { x: place.x - point.x, y: place.y - point.y } };
  }
}

stage.onpointerdown = (event) => {
  drag = hit(pointer(event));
  if (!drag) return;
  stage.setPointerCapture(event.pointerId);
  stage.focus();
};

stage.onpointermove = (event) => {
  const point = pointer(event);
  if (!drag) {
    const over = hit(point)?.mode;
    stage.style.cursor = over === 'move' ? 'move' : over === 'resize' ? 'nwse-resize' : over ? 'grab' : 'default';
    return;
  }
  if (drag.mode === 'resize') place.width = clampWidth((drag.width * distance(point, place)) / drag.distance);
  else if (drag.mode === 'rotate') {
    const angle = angleTo(point) + drag.offset;
    const wrapped = Math.atan2(Math.sin(angle), Math.cos(angle));
    place.angle = Math.abs(wrapped) < 0.035 ? 0 : wrapped;
  } else {
    const cos = Math.abs(Math.cos(place.angle));
    const sin = Math.abs(Math.sin(place.angle));
    const x = snap(point.x + drag.offset.x, (place.width * cos + logoHeight() * sin) / 2, WIDTH);
    const y = snap(point.y + drag.offset.y, (place.width * sin + logoHeight() * cos) / 2, HEIGHT);
    place.x = x.position;
    place.y = y.position;
    guides = { x: x.line, y: y.line };
  }
  render();
};

stage.onpointerup = stage.onpointercancel = () => {
  drag = undefined;
  guides = {};
  render();
};

stage.onkeydown = (event) => {
  const step = event.shiftKey ? 10 : 1;
  const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const move = moves[event.key];
  if (!move || !logo) return;
  event.preventDefault();
  place.x += move[0] * step;
  place.y += move[1] * step;
  render();
};

$('effects').oninput = (event) => {
  const { id } = event.target as HTMLInputElement;
  if (box && id.startsWith('box-')) {
    box.colour = $<HTMLInputElement>('box-colour').value;
    background = boxScene();
  }
  if (id === 'logo-size') place.width = clampWidth((value('logo-size') / 100) * WIDTH);
  if (id === 'logo-angle') place.angle = (value('logo-angle') * Math.PI) / 180;
  render();
};

async function download() {
  render(false);
  let blob: Blob;
  let quality = 0.94;
  do {
    blob = await new Promise<Blob>((resolve) => stage.toBlob((result) => resolve(result!), 'image/jpeg', quality));
    quality -= 0.06;
  } while (blob.size >= MAX_BYTES && quality > 0.6);
  render();
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}-thumbnail.jpg` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

$('thumbnail-save').onclick = download;
$('box-current').onclick = () => showBox(scan!);

$<HTMLInputElement>('box-load').onchange = (event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) showBox(file);
  input.value = '';
};

for (const kind of ['background', 'logo'] as const) {
  const input = $<HTMLInputElement>(`${kind}-load`);
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    // A different saved background means a different game, so start fresh.
    if (kind === 'background') {
      placed = false;
      $<HTMLFormElement>('effects').reset();
    }
    const reader = new FileReader();
    reader.onload = () => setImage(kind, reader.result as string, file.name.replace(/(-background)?\.[^.]+$/, ''));
    reader.readAsDataURL(file);
    input.value = '';
  };
}
