import { memo, useEffect, useRef } from 'react';
import { a, useSpring } from '@react-spring/three';
import { RoundedBox } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { Card } from '@uno/shared';
import { BACK_INDEX, CARD_D, CARD_H, CARD_W, atlasIndex, cardMaterials, faceGeometry } from './atlas';
import type { Pose } from './layout';
import { kick } from './pump';

interface Props {
  card: Card;
  pose: Pose;
  /** Where the card appears from on first mount (e.g. the draw pile). */
  from?: Pose;
  delay?: number;
  dim?: boolean;
  onPointerDown?: (card: Card, e: ThreeEvent<PointerEvent>) => void;
  onHover?: (card: Card | null) => void;
}

/** One physical card, keyed by card.id so it animates between deck, hand and discard pile. */
export const Card3D = memo(function Card3D({ card, pose, from, delay = 0, dim, onPointerDown, onHover }: Props) {
  const start = from ?? pose;
  const [spring, api] = useSpring(() => ({
    position: start.p,
    rotation: start.r,
    scale: start.s,
    config: { tension: 230, friction: 26 },
  }));
  const first = useRef(true);
  const poseKey = `${pose.p.join()}|${pose.r.join()}|${pose.s}`;

  useEffect(() => {
    const d = first.current ? delay : 0;
    first.current = false;
    api.start({ position: pose.p, rotation: pose.r, scale: pose.s, delay: d });
    kick(d + 1100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poseKey]);

  const mats = cardMaterials();
  const interactive = !!onPointerDown;
  return (
    <a.group
      position={spring.position as unknown as [number, number, number]}
      rotation={spring.rotation as unknown as [number, number, number]}
      scale={spring.scale}
      onPointerDown={interactive ? (e: ThreeEvent<PointerEvent>) => onPointerDown!(card, e) : undefined}
      onPointerOver={
        interactive
          ? (e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              if (e.pointerType === 'mouse') onHover?.(card);
              document.body.style.cursor = 'pointer';
            }
          : undefined
      }
      onPointerOut={
        interactive
          ? (e: ThreeEvent<PointerEvent>) => {
              if (e.pointerType === 'mouse') onHover?.(null);
              document.body.style.cursor = '';
            }
          : undefined
      }
    >
      <RoundedBox args={[CARD_W - 0.02, CARD_H - 0.02, CARD_D * 0.8]} radius={0.003} smoothness={2} material={mats.body} />
      <mesh geometry={faceGeometry(atlasIndex(card))} material={dim ? mats.dim : mats.face} position={[0, 0, CARD_D * 0.45]} />
      <mesh geometry={faceGeometry(BACK_INDEX)} material={mats.face} position={[0, 0, -CARD_D * 0.45]} rotation={[0, Math.PI, 0]} />
    </a.group>
  );
});
