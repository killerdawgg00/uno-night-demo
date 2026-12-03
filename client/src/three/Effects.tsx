import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { a, useSpring } from '@react-spring/three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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

const PUCK_R = 0.8;
const PUCK_H = 0.07;

/** Top face: warm radial gradient with fine machined grooves. */
function puckTopTexture() {
  const n = 512;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(n * 0.42, n * 0.38, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, '#ffe46b');
  g.addColorStop(0.4, '#ffc61a');
  g.addColorStop(0.85, '#e8960a');
  g.addColorStop(1, '#a35d00');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
  ctx.globalAlpha = 0.07;
  for (let r = 6; r < n / 2; r += 5) {
    ctx.strokeStyle = r % 10 ? '#7a4a00' : '#ffffff';
    ctx.beginPath();
    ctx.arc(n / 2, n / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Soft additive glow under the puck. */
function glowTexture() {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(n / 2, n / 2, n * 0.3, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(255,190,40,0.55)');
  g.addColorStop(0.4, 'rgba(255,160,20,0.2)');
  g.addColorStop(1, 'rgba(255,150,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
  return new THREE.CanvasTexture(c);
}

/** Small studio environment map, used only for the puck's reflections (no network fetch). */
let envCache: { gl: THREE.WebGLRenderer; tex: THREE.Texture } | null = null;
function useStudioEnv() {
  const gl = useThree((st) => st.gl);
  return useMemo(() => {
    if (envCache?.gl !== gl) {
      const pm = new THREE.PMREMGenerator(gl);
      envCache = { gl, tex: pm.fromScene(new RoomEnvironment(), 0.04).texture };
      pm.dispose();
    }
    return envCache.tex;
  }, [gl]);
}

/** Glossy gold puck under the active player, with the turn timer running round its top. */
export function TurnHighlight() {
  const view = useStore((s) => s.view)!;
  const { seats, layout } = useLayout();
  const invalidate = useThree((s) => s.invalidate);
  const actorId = view.actorId ?? view.turnPlayerId;
  const seat = seats.get(actorId);
  const deadline = view.turnDeadline;
  const [frac, setFrac] = useState(1);
  const total = view.settings.turnTimerSec ? view.settings.turnTimerSec * 1000 : 30_000;
  const env = useStudioEnv();
  const top = useMemo(puckTopTexture, []);
  const glow = useMemo(glowTexture, []);
  const mats = useMemo(
    () => ({
      side: new THREE.MeshPhysicalMaterial({ color: '#d99a10', metalness: 0.8, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06, envMap: env, envMapIntensity: 0.8 }),
      top: new THREE.MeshPhysicalMaterial({ map: top, metalness: 0.1, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, envMapIntensity: 0.35 }),
      rim: new THREE.MeshPhysicalMaterial({ color: '#ffd45c', metalness: 1, roughness: 0.15, clearcoat: 1, envMap: env, envMapIntensity: 1.1 }),
    }),
    [env, top],
  );

  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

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

  const arc = useMemo(() => new THREE.RingGeometry(0.66, 0.74, 96, 1, Math.PI / 2, Math.max(0.001, frac * Math.PI * 2)), [frac]);
  useEffect(() => () => arc.dispose(), [arc]);

  if (!seat || view.phase === 'roundOver' || view.phase === 'gameOver') return null;
  const mine = actorId === view.you.id;
  // My seat is at the screen's bottom edge under my hand: pull my puck in so it shows in full.
  const pos: Vec3 = mine ? [0, 0, seat.pos[2] - layout.rz * 0.2] : [seat.pos[0], 0, seat.pos[2]];
  const surface = PUCK_H + 0.002;
  return (
    <PuckPop key={actorId} position={pos} size={mine ? 0.82 : 1}>
      {/* glow on the felt */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
        <planeGeometry args={[PUCK_R * 3, PUCK_R * 3]} />
        <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {/* body */}
      <mesh position-y={PUCK_H / 2} material={mats.side}>
        <cylinderGeometry args={[PUCK_R, PUCK_R + 0.03, PUCK_H, 96, 1, true]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={PUCK_H} material={mats.top}>
        <circleGeometry args={[PUCK_R, 96]} />
      </mesh>
      {/* polished rim */}
      <mesh rotation-x={-Math.PI / 2} position-y={PUCK_H} material={mats.rim}>
        <torusGeometry args={[PUCK_R - 0.012, 0.022, 16, 96]} />
      </mesh>
      {/* timer track (always a full ring) and the remaining-time arc */}
      <group rotation-x={-Math.PI / 2} position-y={surface}>
        <mesh>
          <ringGeometry args={[0.66, 0.74, 96]} />
          <meshBasicMaterial color="#6b3d00" transparent opacity={0.45} />
        </mesh>
        <mesh>
          <ringGeometry args={[0.605, 0.62, 96]} />
          <meshBasicMaterial color="#fff3c4" transparent opacity={0.55} toneMapped={false} />
        </mesh>
        {deadline && (
          <mesh geometry={arc} position-z={0.001}>
            <meshBasicMaterial color={frac < 0.25 ? '#ff3b3b' : '#ffffff'} toneMapped={false} />
          </mesh>
        )}
      </group>
    </PuckPop>
  );
}

/** Pops the puck in at its seat each turn (remounted per player via `key`). */
function PuckPop({ position, size, children }: { position: Vec3; size: number; children: React.ReactNode }) {
  const { scale } = useSpring({
    from: { scale: size * 0.4 },
    to: { scale: size },
    config: { tension: 320, friction: 16 },
    onChange: () => kick(60),
  });
  return (
    <a.group position={position} scale={scale}>
      {children}
    </a.group>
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
