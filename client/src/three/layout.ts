import * as THREE from 'three';
import { createContext, useContext } from 'react';
import { CARD_H, CARD_W } from './atlas';

export type Vec3 = [number, number, number];

export interface TableLayout {
  aspect: number;
  rx: number;
  rz: number;
  camPos: Vec3;
  camTarget: Vec3;
  fov: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Table/camera layout that adapts from tall phones (portrait) to wide screens. */
export function computeLayout(aspect: number): TableLayout {
  const t = clamp((aspect - 0.5) / (1.45 - 0.5), 0, 1);
  return {
    aspect,
    rx: lerp(1.7, 3.3, t),
    rz: lerp(2.75, 2.05, t),
    camPos: [0, lerp(10.8, 6.6, t), lerp(4.4, 5.9, t)],
    camTarget: [0, 0, lerp(0.55, 0.45, t)],
    fov: lerp(52, 44, t),
  };
}

export const DRAW_POS: Vec3 = [-0.62, 0, -0.1];
export const DISCARD_POS: Vec3 = [0.55, 0, -0.1];
export const MY_ANGLE = 90;

/** Opponent seat angles (degrees) along the far side, left → right in turn order. */
export function seatAngles(k: number): number[] {
  if (k <= 0) return [];
  if (k === 1) return [-90];
  const span = Math.min(150, 50 * (k - 1));
  return Array.from({ length: k }, (_, i) => -90 - span / 2 + (span * i) / (k - 1));
}

export function seatPosition(layout: TableLayout, angleDeg: number): Vec3 {
  const a = (angleDeg * Math.PI) / 180;
  return [layout.rx * Math.cos(a), 0, layout.rz * Math.sin(a)];
}

export interface Seat {
  pos: Vec3;
  angle: number;
}

export const LayoutContext = createContext<{ layout: TableLayout; seats: Map<string, Seat> } | null>(null);
export const useLayout = () => useContext(LayoutContext)!;

// ───────────────────────── hand ─────────────────────────

export interface Pose {
  p: Vec3;
  r: Vec3;
  s: number;
}

const vcam = new THREE.PerspectiveCamera();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

export interface HandLayout {
  poses: Record<string, Pose>;
  maxScroll: number;
  pxToWorld: number;
}

/**
 * Poses for my hand: a fanned arc in front of the camera at the bottom of the screen,
 * computed in camera space and converted to world space (so cards can fly between the
 * hand and the table while keeping their identity).
 */
export function computeHandLayout(
  ids: string[],
  layout: TableLayout,
  viewportWidthPx: number,
  scroll: number,
  activeId: string | null,
  raised: Set<string>,
): HandLayout {
  vcam.fov = layout.fov;
  vcam.aspect = layout.aspect;
  vcam.near = 0.1;
  vcam.far = 100;
  vcam.position.set(...layout.camPos);
  vcam.lookAt(...layout.camTarget);
  vcam.updateProjectionMatrix();
  vcam.updateMatrixWorld(true);

  const d = 2.4;
  const h = d * Math.tan(THREE.MathUtils.degToRad(layout.fov / 2));
  const w = h * layout.aspect;
  const s = Math.min((2 * h * 0.2) / CARD_H, (2 * w * 0.28) / CARD_W);
  const cw = CARD_W * s;
  const availW = 2 * w * 0.94;
  const n = ids.length;

  let spacing = n > 1 ? Math.min(cw * 0.8, (availW - cw) / (n - 1)) : 0;
  spacing = Math.max(spacing, n >= 15 ? cw * 0.36 : cw * 0.2);
  const total = spacing * (n - 1);
  const maxScroll = Math.max(0, (total + cw - availW) / 2);
  const sc = clamp(scroll, -maxScroll, maxScroll);
  const baseY = -h + (CARD_H * s) / 2 + h * 0.07;

  const poses: Record<string, Pose> = {};
  ids.forEach((id, i) => {
    const x = -total / 2 + i * spacing + sc;
    const xn = x / w; // -1..1 across the screen
    let y = baseY - xn * xn * h * 0.04;
    let z = -d + i * 0.004;
    let scale = s;
    if (raised.has(id)) y += 0.08 * s;
    if (id === activeId) {
      y += 0.26 * s;
      z += 0.06;
      scale *= 1.14;
    }
    const rz = -xn * 0.12;
    tmpV.set(x, y, z).applyMatrix4(vcam.matrixWorld);
    tmpQ.setFromEuler(tmpE.set(0, 0, rz));
    tmpQ.premultiply(vcam.quaternion);
    tmpE.setFromQuaternion(tmpQ, 'XYZ');
    poses[id] = { p: [tmpV.x, tmpV.y, tmpV.z], r: [tmpE.x, tmpE.y, tmpE.z], s: scale };
  });

  return { poses, maxScroll, pxToWorld: (2 * w) / Math.max(1, viewportWidthPx) };
}

/** Deterministic pseudo-random numbers from a card id (for the messy discard pile). */
export function hashRand(id: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}
