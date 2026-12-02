import { Suspense, lazy, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { useStore } from '../store';
import { CardLayer } from './CardLayer';
import { CameraRig, Confetti, DirectionRing, Flights, TurnHighlight } from './Effects';
import { LayoutContext, MY_ANGLE, computeLayout, seatAngles, seatPosition, type Seat } from './layout';
import { Opponents, SeatProjector } from './Opponents';
import { DiscardPile, DrawPile } from './Piles';
import { FramePump, kick } from './pump';
import { Lighting, Table } from './Table';

const DevTools =
  import.meta.env.DEV && new URLSearchParams(location.search).has('debug') ? lazy(() => import('./DevTools')) : null;

function SceneContent() {
  const view = useStore((s) => s.view)!;
  const size = useThree((s) => s.size);
  const layout = useMemo(() => computeLayout(size.width / Math.max(1, size.height)), [size.width, size.height]);
  const oppKey = view.opponents.map((o) => o.id).join(',');

  const seats = useMemo(() => {
    const map = new Map<string, Seat>();
    map.set(view.you.id, { pos: seatPosition(layout, MY_ANGLE), angle: MY_ANGLE });
    const angles = seatAngles(view.opponents.length);
    view.opponents.forEach((o, i) => map.set(o.id, { pos: seatPosition(layout, angles[i]), angle: angles[i] }));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, view.you.id, oppKey]);

  // Any state change → render a few frames so springs and Html tags update.
  useEffect(() => kick(1200), [view]);

  const ctx = useMemo(() => ({ layout, seats }), [layout, seats]);
  return (
    <LayoutContext.Provider value={ctx}>
      <color attach="background" args={['#0d0b1e']} />
      <fog attach="fog" args={['#0d0b1e', 12, 26]} />
      <FramePump />
      <CameraRig />
      <Lighting />
      <Table />
      <DirectionRing />
      <TurnHighlight />
      <DrawPile />
      <DiscardPile />
      <Opponents />
      <SeatProjector />
      <CardLayer />
      <Flights />
      <Confetti />
      {DevTools && (
        <Suspense fallback={null}>
          <DevTools />
        </Suspense>
      )}
    </LayoutContext.Provider>
  );
}

export default function Scene() {
  return (
    <Canvas
      className="absolute inset-0"
      dpr={[1, 2]}
      frameloop="demand"
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 15, 0.8], fov: 50, near: 0.1, far: 60 }}
      onPointerMissed={() => {
        document.body.style.cursor = '';
      }}
    >
      <SceneContent />
    </Canvas>
  );
}
