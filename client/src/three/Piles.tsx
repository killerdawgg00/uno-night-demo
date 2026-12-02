import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { COLOR_HEX } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';
import { BACK_INDEX, CARD_D, cardMaterials, faceGeometry } from './atlas';
import { DISCARD_POS, DRAW_POS } from './layout';

const MAX_STACK = 28;
const m = new THREE.Matrix4();
const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const sc = new THREE.Vector3(1, 1, 1);
const v = new THREE.Vector3();

/** Face-down stack (instanced); height follows drawPileCount. Tap to draw on your turn. */
export function DrawPile() {
  const count = useStore((s) => s.view?.drawPileCount ?? 0);
  const canDraw = useStore((s) => !!s.view?.canDraw);
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const shown = count === 0 ? 0 : Math.max(1, Math.min(MAX_STACK, Math.ceil(count / 4)));

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < shown; i++) {
      v.set(DRAW_POS[0] + Math.sin(i * 2.3) * 0.008, 0.006 + i * CARD_D * 0.9, DRAW_POS[2] + Math.cos(i * 1.7) * 0.008);
      m.compose(v, q, sc);
      mesh.setMatrixAt(i, m);
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [shown, invalidate]);

  const mats = cardMaterials();
  const top = 0.006 + shown * CARD_D * 0.9;
  return (
    <group>
      <instancedMesh ref={ref} args={[faceGeometry(BACK_INDEX), mats.back, MAX_STACK]} frustumCulled={false} />
      {/* invisible hit box over the whole pile */}
      <mesh
        position={[DRAW_POS[0], top / 2, DRAW_POS[2]]}
        onClick={(e) => {
          e.stopPropagation();
          actions.draw();
        }}
        onPointerOver={() => canDraw && (document.body.style.cursor = 'pointer')}
        onPointerOut={() => (document.body.style.cursor = '')}
      >
        <boxGeometry args={[0.7, Math.max(0.05, top), 0.95]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {canDraw && (
        <mesh rotation-x={-Math.PI / 2} position={[DRAW_POS[0], 0.004, DRAW_POS[2]]}>
          <ringGeometry args={[0.56, 0.64, 48]} />
          <meshBasicMaterial color="#ffd54a" transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  );
}

/** Coloured ring around the discard pile showing the current colour (cards are rendered by CardLayer). */
export function DiscardPile() {
  const color = useStore((s) => s.view?.currentColor ?? null);
  return (
    <group position={[DISCARD_POS[0], 0.003, DISCARD_POS[2]]} rotation-x={-Math.PI / 2}>
      <mesh>
        <ringGeometry args={[0.62, 0.74, 64]} />
        <meshBasicMaterial color={color ? COLOR_HEX[color] : '#ffffff'} transparent opacity={color ? 0.95 : 0.25} toneMapped={false} />
      </mesh>
      <mesh>
        <circleGeometry args={[0.62, 64]} />
        <meshBasicMaterial color={color ? COLOR_HEX[color] : '#000000'} transparent opacity={0.18} />
      </mesh>
    </group>
  );
}
