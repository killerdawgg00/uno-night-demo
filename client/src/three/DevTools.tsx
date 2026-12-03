import { Perf } from 'r3f-perf';
import { useControls } from 'leva';

/**
 * Dev-only (rendered inside the Canvas when the URL has ?debug):
 * a leva panel (auto-mounted by leva) with a toggle for the r3f-perf overlay.
 */
export default function DevTools() {
  const { perf } = useControls('Uno Nights', { perf: true });
  return perf ? <Perf position="top-left" /> : null;
}
