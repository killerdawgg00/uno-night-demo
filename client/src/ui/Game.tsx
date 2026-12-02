import { Component, Suspense, lazy, type ReactNode } from 'react';
import { useStore } from '../store';
import Board2D from './Board2D';
import Overlay from './Overlay';

const Scene = lazy(() => import('../three/Scene'));

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('3D scene failed, falling back to 2D mode', err);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default function Game() {
  const mode2d = useStore((s) => s.mode2d);
  const webgl = useStore((s) => s.webgl);
  const use2d = mode2d || !webgl;
  return (
    <div className="relative h-full w-full">
      {use2d ? (
        <Board2D />
      ) : (
        <SceneBoundary fallback={<Board2D />}>
          <Suspense fallback={<div className="flex h-full items-center justify-center text-white/60">Setting the table…</div>}>
            <Scene />
          </Suspense>
        </SceneBoundary>
      )}
      <Overlay is2d={use2d} />
    </div>
  );
}
