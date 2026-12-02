import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { a, useSpring } from '@react-spring/three';
import { useFrame, useThree } from '@react-three/fiber';
import { COLOR_HEX, COLORS } from '@uno/shared';
import { removeFlight, serverNow, useStore, type Flight } from '../store';
import { BACK_INDEX, cardMaterials, faceGeometry } from './atlas';
import { DRAW_POS, useLayout, type Vec3 } from './layout';
import { kick } from './pump';

// ───────────────────────── direction ring ─────────────────────────

/** Arrow ring around the centre: nudges round each turn and flips over on Reverse. */
export function DirectionRing() {
  const direction = useStore((s) => s.view?.direction ?? 1);
  const ticks = useStore((s) => s.turnTicks);
  const { flip, spin } = useSpring({
    flip: direction === 1 ? 0 : Math.PI,
    spin: -ticks * 0.55,
    config: { tension: 120, friction: 22 },
    onChange: () => kick(100),
  });
  useEffect(() => kick(1500), [direction, ticks]);
  const arrows = [0, 1, 2, 3];
  const r = 1.42;
  return (
    <a.group position={[0, 0.01, -0.1]} rotation-x={flip}>
      <a.group rotation-y={spin}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[r - 0.025, r + 0.025, 96]} />
          <meshBasicMaterial color="#fff2c4" transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
        {arrows.map((k) => {
          const ang = (k / arrows.length) * Math.PI * 2;
          return (
            <mesh key={k} position={[Math.cos(ang) * r, 0, Math.sin(ang) * r]} rotation={[0, -ang, 0]}>
              <group rotation={[Math.PI / 2, 0, 0]}>
                <mesh rotation={[0, 0, 0]}>
                  <coneGeometry args={[0.09, 0.22, 3]} />
                  <meshBasicMaterial color="#fff2c4" transparent opacity={0.7} />
                </mesh>
              </group>
            </mesh>
          );
        })}
      </a.group>
    </a.group>
  );
}

// ───────────────────────── turn highlight ─────────────────────────

export function TurnHighlight() {
  const view = useStore((s) => s.view)!;
  const { seats } = useLayout();
  const invalidate = useThree((s) => s.invalidate);
  const seat = seats.get(view.actorId ?? view.turnPlayerId);
  const deadline = view.turnDeadline;
  const [frac, setFrac] = useState(1);
  const total = view.settings.turnTimerSec ? view.settings.turnTimerSec * 1000 : 30_000;

  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      setFrac(Math.max(0, Math.min(1, (deadline - serverNow()) / total)));
      invalidate();
    };
    tick();
    const h = setInterval(tick, 200);
    return () => clearInterval(h);
  }, [deadline, total, invalidate]);

  const arc = useMemo(() => new THREE.RingGeometry(0.78, 0.86, 64, 1, Math.PI / 2, Math.max(0.001, frac * Math.PI * 2)), [frac]);
  useEffect(() => () => arc.dispose(), [arc]);

  if (!seat || view.phase === 'roundOver' || view.phase === 'gameOver') return null;
  const pos: Vec3 = [seat.pos[0], 0.006, seat.pos[2]];
  return (
    <group position={pos} rotation-x={-Math.PI / 2}>
      <mesh>
        <circleGeometry args={[0.75, 48]} />
        <meshBasicMaterial color="#ffd54a" transparent opacity={0.22} toneMapped={false} />
      </mesh>
      <mesh>
        <ringGeometry args={[0.66, 0.74, 48]} />
        <meshBasicMaterial color="#ffd54a" transparent opacity={0.9} toneMapped={false} />
      </mesh>
      {deadline && (
        <mesh geometry={arc}>
          <meshBasicMaterial color={frac < 0.25 ? '#ff5252' : '#ffffff'} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

// ───────────────────────── flying cards (opponent draws / deal) ─────────────────────────

function FlyingCard({ flight, to }: { flight: Flight; to: Vec3 }) {
  const mats = cardMaterials();
  const { position, rotation, scale } = useSpring({
    from: { position: [DRAW_POS[0], 0.3, DRAW_POS[2]] as Vec3, rotation: [Math.PI / 2, 0, 0] as Vec3, scale: 1 },
    to: { position: [to[0], 0.55, to[2]] as Vec3, rotation: [Math.PI / 2, 0, Math.PI] as Vec3, scale: 0.6 },
    delay: flight.delay,
    config: { tension: 170, friction: 22 },
    onRest: () => removeFlight(flight.id),
  });
  useEffect(() => {
    kick(flight.delay + 1200);
    // safety net in case onRest never fires (e.g. tab hidden)
    const h = setTimeout(() => removeFlight(flight.id), flight.delay + 3000);
    return () => clearTimeout(h);
  }, [flight]);
  return (
    <a.mesh
      geometry={faceGeometry(BACK_INDEX)}
      material={mats.back}
      position={position as unknown as Vec3}
      rotation={rotation as unknown as Vec3}
      scale={scale}
    />
  );
}

export function Flights() {
  const flights = useStore((s) => s.flights);
  const { seats } = useLayout();
  return (
    <>
      {flights.map((f) => {
        const seat = seats.get(f.toId);
        return seat ? <FlyingCard key={f.id} flight={f} to={seat.pos} /> : null;
      })}
    </>
  );
}

// ───────────────────────── confetti ─────────────────────────

const N_CONFETTI = 160;

export function Confetti() {
  const confettiAt = useStore((s) => s.confettiAt);
  const ref = useRef<THREE.InstancedMesh>(null);
  const state = useRef<{ start: number; p: Float32Array; v: Float32Array; rot: Float32Array } | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    if (!confettiAt || Date.now() - confettiAt > 1000 || !ref.current) return;
    const p = new Float32Array(N_CONFETTI * 3);
    const v = new Float32Array(N_CONFETTI * 3);
    const rot = new Float32Array(N_CONFETTI * 2);
    const color = new THREE.Color();
    for (let i = 0; i < N_CONFETTI; i++) {
      p.set([0.5 * (Math.random() - 0.5), 0.3, 0.5 * (Math.random() - 0.5)], i * 3);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 2.5;
      v.set([Math.cos(a) * sp * 0.6, 4 + Math.random() * 3.5, Math.sin(a) * sp * 0.6], i * 3);
      rot.set([Math.random() * 6, Math.random() * 6], i * 2);
      ref.current.setColorAt(i, color.set(COLOR_HEX[COLORS[i % 4]]));
    }
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    state.current = { start: performance.now(), p, v, rot };
    kick(3200);
  }, [confettiAt]);

  useFrame((_, dt) => {
    const st = state.current;
    const mesh = ref.current;
    if (!st || !mesh) return;
    const t = (performance.now() - st.start) / 1000;
    if (t > 3) {
      state.current = null;
      mesh.count = 0;
      return;
    }
    mesh.count = N_CONFETTI;
    const step = Math.min(dt, 0.05);
    for (let i = 0; i < N_CONFETTI; i++) {
      st.v[i * 3 + 1] -= 9 * step;
      st.v[i * 3] *= 0.99;
      st.v[i * 3 + 2] *= 0.99;
      for (let k = 0; k < 3; k++) st.p[i * 3 + k] += st.v[i * 3 + k] * step;
      if (st.p[i * 3 + 1] < 0.02) {
        st.p[i * 3 + 1] = 0.02;
        st.v[i * 3 + 1] *= -0.2;
      }
      dummy.position.set(st.p[i * 3], st.p[i * 3 + 1], st.p[i * 3 + 2]);
      dummy.rotation.set(st.rot[i * 2] + t * 7, st.rot[i * 2 + 1] + t * 5, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N_CONFETTI]} count={0} frustumCulled={false}>
      <planeGeometry args={[0.07, 0.11]} />
      <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
    </instancedMesh>
  );
}

// ───────────────────────── camera ─────────────────────────

/** Opening dolly from a high angle down to the player's seat; then follows layout changes. */
export function CameraRig() {
  const { layout } = useLayout();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const start = useRef(performance.now());
  const from = useMemo(() => new THREE.Vector3(0, 15, 0.8), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const to = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    kick(1800);
  }, []);
  useEffect(() => {
    camera.fov = layout.fov;
    camera.updateProjectionMatrix();
    kick(100);
  }, [camera, layout.fov]);

  useFrame(() => {
    const t = Math.min(1, (performance.now() - start.current) / 1600);
    const ease = 1 - Math.pow(1 - t, 3);
    to.set(...layout.camPos);
    camera.position.lerpVectors(from, to, ease);
    target.set(...layout.camTarget);
    camera.lookAt(target);
    if (t < 1) invalidate();
  });
  return null;
}
