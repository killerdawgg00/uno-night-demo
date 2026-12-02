import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { OpponentView } from '@uno/shared';
import { useStore } from '../store';
import { BACK_INDEX, cardMaterials, faceGeometry } from './atlas';
import { useLayout, type Seat } from './layout';
import { kick } from './pump';

const MAX_FAN = 20;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

/** Face-down fan of an opponent's cards, as one instanced mesh. */
function OpponentHand({ count }: { count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const shown = Math.min(count, MAX_FAN);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const spread = Math.min(0.13, 1.1 / Math.max(shown, 1));
    for (let i = 0; i < shown; i++) {
      const a = (i - (shown - 1) / 2) * spread;
      p.set(Math.sin(a) * 0.55, 0.42 + Math.cos(a) * 0.1, -i * 0.003);
      e.set(-0.95, 0, -a);
      q.setFromEuler(e);
      s.setScalar(0.62);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [shown, invalidate]);
  return <instancedMesh ref={ref} args={[faceGeometry(BACK_INDEX), cardMaterials().back, MAX_FAN]} frustumCulled={false} />;
}

/** During the deal, opponents' fans grow one card at a time as cards fly in. */
function useDealRamp(count: number, order: number, n: number) {
  const dealAt = useStore((st) => st.dealAt);
  const [shown, setShown] = useState(count);
  useEffect(() => {
    const elapsed = Date.now() - dealAt;
    if (elapsed > 2500) {
      setShown(count);
      return;
    }
    const firstLand = 350 + order * 60 + 550 - elapsed;
    const gap = 60 * n;
    const timers: ReturnType<typeof setTimeout>[] = [];
    setShown(0);
    for (let k = 1; k <= count; k++) {
      timers.push(setTimeout(() => {
        setShown((x) => Math.max(x, Math.min(k, count)));
        kick(200);
      }, Math.max(0, firstLand + (k - 1) * gap)));
    }
    return () => timers.forEach(clearTimeout);
  }, [dealAt, count, order, n]);
  return Math.min(shown, count);
}

export function Opponents() {
  const view = useStore((st) => st.view)!;
  const { seats } = useLayout();
  const n = view.opponents.length + 1;
  return (
    <>
      {view.opponents.map((opp, i) => {
        const seat = seats.get(opp.id);
        return seat ? <OpponentSeat key={opp.id} opp={opp} seat={seat} order={i + 1} n={n} /> : null;
      })}
    </>
  );
}

function OpponentSeat({ opp, seat, order, n }: { opp: OpponentView; seat: Seat; order: number; n: number }) {
  const shown = useDealRamp(opp.cardCount, order, n);
  // Face the table centre.
  const rotY = Math.atan2(-seat.pos[0], -seat.pos[2]);
  return (
    <group position={seat.pos} rotation-y={rotY}>
      <OpponentHand count={shown} />
    </group>
  );
}

const proj = new THREE.Vector3();

/**
 * Projects each opponent seat to screen space so name tags can live in the plain HTML
 * overlay (cheaper than one React root per tag, and robust on mobile).
 */
export function SeatProjector() {
  const view = useStore((st) => st.view)!;
  const { seats } = useLayout();
  useFrame(({ camera, size }) => {
    const prev = useStore.getState().seatScreen;
    const next: Record<string, { x: number; y: number }> = {};
    let changed = false;
    for (const o of view.opponents) {
      const seat = seats.get(o.id);
      if (!seat) continue;
      proj.set(seat.pos[0], 1.05, seat.pos[2]).project(camera);
      const x = ((proj.x + 1) / 2) * size.width;
      const y = ((1 - proj.y) / 2) * size.height;
      next[o.id] = { x, y };
      const p = prev[o.id];
      if (!p || Math.abs(p.x - x) > 0.5 || Math.abs(p.y - y) > 0.5) changed = true;
    }
    if (changed || Object.keys(prev).length !== Object.keys(next).length) useStore.setState({ seatScreen: next });
  });
  return null;
}
