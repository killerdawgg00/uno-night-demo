import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

/*
 * The canvas uses frameloop="demand": nothing renders unless something asks for it.
 * kick(ms) keeps frames coming for a while (animations, springs, countdowns).
 */
let until = 0;
let invalidateFn: (() => void) | null = null;

export function kick(ms = 1000) {
  until = Math.max(until, performance.now() + ms);
  invalidateFn?.();
}

export function FramePump() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidateFn = () => invalidate();
    return () => {
      invalidateFn = null;
    };
  }, [invalidate]);
  useFrame(() => {
    if (performance.now() < until) invalidate();
  });
  return null;
}
