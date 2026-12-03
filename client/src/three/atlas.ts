import * as THREE from 'three';
import { COLOR_HEX, COLORS, type Card, type CardValue } from '@uno/shared';

/*
 * One texture atlas holds every card face (52 coloured + Wild + Wild Draw Four) and the back.
 * It is drawn once at startup on an offscreen canvas. Original artwork, no official branding.
 */

export const ATLAS_SIZE = 2048;
const COLS = 10;
const CELL_W = 204;
const CELL_H = 285;
export const WILD_INDEX = 52;
export const WILD4_INDEX = 53;
export const BACK_INDEX = 54;
const VALUE_ORDER: CardValue[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2'];

export const CARD_W = 0.63;
export const CARD_H = 0.88;
export const CARD_D = 0.01;

export function atlasIndex(card: Pick<Card, 'color' | 'value'>): number {
  if (card.value === 'wild') return WILD_INDEX;
  if (card.value === 'wild4') return WILD4_INDEX;
  return COLORS.indexOf(card.color as (typeof COLORS)[number]) * 13 + VALUE_ORDER.indexOf(card.value);
}

function cellOrigin(i: number): [number, number] {
  return [(i % COLS) * CELL_W, Math.floor(i / COLS) * CELL_H];
}

// ───────────────────────── drawing ─────────────────────────

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function quadrants(ctx: CanvasRenderingContext2D, rx: number, ry: number) {
  const cols = [COLOR_HEX.red, COLOR_HEX.blue, COLOR_HEX.yellow, COLOR_HEX.green];
  cols.forEach((col, k) => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.ellipse(0, 0, rx, ry, 0, (k * Math.PI) / 2, ((k + 1) * Math.PI) / 2);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
  });
}

function arrow(ctx: CanvasRenderingContext2D, len: number, thick: number) {
  // Arrow pointing right, centred on the origin.
  ctx.beginPath();
  ctx.moveTo(-len / 2, -thick / 2);
  ctx.lineTo(len / 2 - thick, -thick / 2);
  ctx.lineTo(len / 2 - thick, -thick * 1.25);
  ctx.lineTo(len / 2 + thick * 0.4, 0);
  ctx.lineTo(len / 2 - thick, thick * 1.25);
  ctx.lineTo(len / 2 - thick, thick / 2);
  ctx.lineTo(-len / 2, thick / 2);
  ctx.closePath();
}

/** Draws a card symbol centred on (0,0) with the given height. */
function drawSymbol(ctx: CanvasRenderingContext2D, value: CardValue, size: number, fill: string, outline: string) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = outline;
  ctx.lineJoin = 'round';
  if (value === 'skip') {
    ctx.lineWidth = size * 0.15;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
    ctx.moveTo(-size * 0.27, size * 0.27);
    ctx.lineTo(size * 0.27, -size * 0.27);
    ctx.strokeStyle = outline;
    ctx.lineWidth = size * 0.24;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = size * 0.13;
    ctx.stroke();
    return;
  }
  if (value === 'reverse') {
    ctx.save();
    ctx.rotate(-Math.PI / 4);
    for (const [dy, flip] of [[-size * 0.17, 1], [size * 0.17, -1]] as const) {
      ctx.save();
      ctx.translate(0, dy);
      ctx.scale(flip, 1);
      arrow(ctx, size * 0.75, size * 0.14);
      ctx.lineWidth = size * 0.08;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }
  if (value === 'wild') {
    ctx.save();
    ctx.rotate(0.5);
    quadrants(ctx, size * 0.28, size * 0.42);
    ctx.lineWidth = size * 0.05;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.28, size * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const text = value === 'draw2' ? '+2' : value === 'wild4' ? '+4' : value;
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.1;
  ctx.strokeText(text, 0, size * 0.04);
  ctx.fillText(text, 0, size * 0.04);
  if (value === '6' || value === '9') {
    ctx.fillRect(-size * 0.22, size * 0.42, size * 0.44, size * 0.07);
  }
}

function drawFace(ctx: CanvasRenderingContext2D, x: number, y: number, card: Pick<Card, 'color' | 'value'>) {
  const w = CELL_W;
  const h = CELL_H;
  const wild = card.color === 'wild';
  const base = COLOR_HEX[card.color];
  ctx.save();
  ctx.translate(x, y);

  // White border + coloured field
  roundRect(ctx, 1, 1, w - 2, h - 2, 18);
  ctx.fillStyle = '#fbfaf6';
  ctx.fill();
  roundRect(ctx, 11, 11, w - 22, h - 22, 12);
  ctx.fillStyle = base;
  ctx.fill();
  // subtle sheen
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(255,255,255,0.16)');
  g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.fill();

  // Tilted centre oval
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(0.52);
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.34, h * 0.42, 0, 0, Math.PI * 2);
  if (wild) {
    ctx.save();
    ctx.clip();
    quadrants(ctx, w * 0.34, h * 0.42);
    ctx.restore();
  } else {
    ctx.fillStyle = '#fbfaf6';
    ctx.fill();
  }
  ctx.restore();

  // Big centre symbol
  ctx.save();
  ctx.translate(w / 2, h / 2);
  if (card.value === 'wild') {
    // the quadrant oval *is* the symbol
  } else if (wild) {
    drawSymbol(ctx, card.value, 96, '#fff', '#111');
  } else {
    drawSymbol(ctx, card.value, card.value === 'draw2' ? 92 : 118, base, 'rgba(0,0,0,0.85)');
  }
  ctx.restore();

  // Corner indices
  const corner = (cx: number, cy: number, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    drawSymbol(ctx, card.value, card.value === 'wild' ? 50 : 36, '#fff', 'rgba(0,0,0,0.75)');
    ctx.restore();
  };
  corner(38, 42, 0);
  corner(w - 38, h - 42, Math.PI);
  ctx.restore();
}

function drawBack(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const w = CELL_W;
  const h = CELL_H;
  ctx.save();
  ctx.translate(x, y);
  roundRect(ctx, 1, 1, w - 2, h - 2, 18);
  ctx.fillStyle = '#fbfaf6';
  ctx.fill();
  roundRect(ctx, 11, 11, w - 22, h - 22, 12);
  const bg = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h * 0.6);
  bg.addColorStop(0, '#3a2b8c');
  bg.addColorStop(1, '#120d33');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // stars (deterministic)
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, rnd() * 1.8 + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // tilted oval
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(0.52);
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.33, h * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d6336c';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffd54a';
  ctx.stroke();
  ctx.restore();
  // crescent moon
  ctx.save();
  ctx.translate(w / 2, h / 2 - 22);
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd54a';
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(14, -10, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // re-fill oval colour where the moon was cut out
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.translate(w / 2, h / 2);
  ctx.rotate(0.52);
  ctx.beginPath();
  ctx.ellipse(0, 0, w * 0.33, h * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d6336c';
  ctx.fill();
  ctx.restore();
  ctx.font = `900 26px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 5;
  ctx.strokeText('NIGHTS', w / 2, h / 2 + 40);
  ctx.fillText('NIGHTS', w / 2, h / 2 + 40);
  ctx.restore();
}

let texture: THREE.CanvasTexture | null = null;

export function getAtlasTexture(): THREE.CanvasTexture {
  if (texture) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;
  COLORS.forEach((color) => VALUE_ORDER.forEach((value) => {
    const [x, y] = cellOrigin(atlasIndex({ color, value }));
    drawFace(ctx, x, y, { color, value });
  }));
  drawFace(ctx, ...cellOrigin(WILD_INDEX), { color: 'wild', value: 'wild' });
  drawFace(ctx, ...cellOrigin(WILD4_INDEX), { color: 'wild', value: 'wild4' });
  drawBack(ctx, ...cellOrigin(BACK_INDEX));
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

// ───────────────────────── geometry & materials ─────────────────────────

const geoCache = new Map<number, THREE.ShapeGeometry>();

/** Rounded-rectangle card face whose UVs point at one atlas cell. */
export function faceGeometry(index: number): THREE.ShapeGeometry {
  const cached = geoCache.get(index);
  if (cached) return cached;
  const w = CARD_W;
  const h = CARD_H;
  const r = 0.05;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const geo = new THREE.ShapeGeometry(s, 4);
  const [cx, cy] = cellOrigin(index);
  const u0 = (cx + 1) / ATLAS_SIZE;
  const u1 = (cx + CELL_W - 1) / ATLAS_SIZE;
  const vTop = 1 - (cy + 1) / ATLAS_SIZE;
  const vBot = 1 - (cy + CELL_H - 1) / ATLAS_SIZE;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = (pos.getX(i) + w / 2) / w;
    const py = (pos.getY(i) + h / 2) / h;
    uv.setXY(i, u0 + px * (u1 - u0), vBot + py * (vTop - vBot));
  }
  uv.needsUpdate = true;
  geoCache.set(index, geo);
  return geo;
}

let mats: { face: THREE.MeshStandardMaterial; dim: THREE.MeshStandardMaterial; back: THREE.MeshStandardMaterial; body: THREE.MeshStandardMaterial } | null = null;

export function cardMaterials() {
  if (mats) return mats;
  const map = getAtlasTexture();
  mats = {
    face: new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0 }),
    dim: new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0, color: '#5c5c66' }),
    back: new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }),
    body: new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.7 }),
  };
  return mats;
}
