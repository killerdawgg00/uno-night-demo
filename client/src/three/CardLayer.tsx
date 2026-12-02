import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { Card } from '@uno/shared';
import { actions } from '../net';
import { useStore } from '../store';
import { isTouch } from '../lib/webgl';
import { Card3D } from './Card3D';
import { DISCARD_POS, DRAW_POS, computeHandLayout, hashRand, useLayout, type Pose } from './layout';
import { kick } from './pump';

const FACE_DOWN_AT_PILE: Pose = { p: [DRAW_POS[0], 0.35, DRAW_POS[2]], r: [Math.PI / 2, 0, 0], s: 1 };

/**
 * Renders every card whose face is known to this player — my hand (<MyHand>) and the
 * top of the discard pile (<DiscardPile>) — under one parent, keyed by card id, so a
 * card played from my hand is the same object that lands on the pile.
 */
export function CardLayer() {
  const view = useStore((s) => s.view)!;
  const playedBy = useStore((s) => s.playedBy);
  const dealAt = useStore((s) => s.dealAt);
  const lastSwapAt = useStore((s) => s.lastSwapAt);
  const { layout, seats } = useLayout();
  const width = useThree((s) => s.size.width);

  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pressId, setPressId] = useState<string | null>(null);
  const [scroll, setScroll] = useState(0);

  const hand = view.you.hand;
  const myTurn = view.actorId === view.you.id && view.phase === 'playing';
  const raised = useMemo(() => new Set([...view.playableCardIds, ...view.jumpInCardIds]), [view.playableCardIds, view.jumpInCardIds]);
  const activeId = pressId ?? hoverId;

  const handLayout = useMemo(
    () => computeHandLayout(hand.map((c) => c.id), layout, width, scroll, activeId, raised),
    [hand, layout, width, scroll, activeId, raised],
  );
  const layoutRef = useRef(handLayout);
  layoutRef.current = handLayout;
  const scrollRef = useRef(scroll);
  scrollRef.current = scroll;

  // ── spawn origins for cards appearing for the first time ──
  const seen = useRef<Set<string>>(new Set());
  const round = useRef<number>(-1);
  const mountedAt = useRef(performance.now());
  if (round.current !== view.roundNumber) {
    seen.current = new Set();
    round.current = view.roundNumber;
  }
  useEffect(() => {
    hand.forEach((c) => seen.current.add(c.id));
    view.discardTop.forEach((c) => seen.current.add(c.id));
  });

  const n = view.opponents.length + 1;
  const recentDeal = Date.now() - dealAt < 2500;
  const initialRender = performance.now() - mountedAt.current < 250 && !recentDeal;

  const spawn = (card: Card, where: 'hand' | 'discard', i: number): { from?: Pose; delay?: number } => {
    if (seen.current.has(card.id) || initialRender) return {};
    if (where === 'hand') {
      if (Date.now() - lastSwapAt < 1500) return { from: { p: [0, 1.4, 0], r: [Math.PI / 2, 0, 0], s: 0.8 } };
      return { from: FACE_DOWN_AT_PILE, delay: recentDeal ? 350 + i * 60 * n : 0 };
    }
    const by = playedBy[card.id];
    const seat = by && by !== view.you.id ? seats.get(by) : undefined;
    if (seat) return { from: { p: [seat.pos[0], 0.7, seat.pos[2]], r: [Math.PI / 2, 0, 0], s: 0.65 } };
    if (recentDeal) return { from: FACE_DOWN_AT_PILE, delay: 400 + 7 * 60 * n };
    return {};
  };

  // ── interaction: tap to play, drag to scroll a long hand ──
  const onPointerDown = useCallback((card: Card, e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const startX = e.nativeEvent.clientX;
    const startScroll = scrollRef.current;
    let moved = false;
    setPressId(card.id);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 10) moved = true;
      const { maxScroll, pxToWorld } = layoutRef.current;
      if (moved && maxScroll > 0) {
        setPressId(null);
        setScroll(Math.max(-maxScroll, Math.min(maxScroll, startScroll + dx * pxToWorld)));
        kick(400);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setPressId(null);
      if (!moved) actions.tapCard(card);
      if (isTouch()) setHoverId(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, []);

  const onHover = useCallback((card: Card | null) => setHoverId(card?.id ?? null), []);

  // Clamp scroll when the hand shrinks.
  useEffect(() => {
    if (Math.abs(scroll) > handLayout.maxScroll) setScroll(Math.sign(scroll) * handLayout.maxScroll);
  }, [handLayout.maxScroll, scroll]);

  const discard = view.discardTop;
  return (
    <group>
      {hand.map((card, i) => {
        const sp = spawn(card, 'hand', i);
        return (
          <Card3D
            key={card.id}
            card={card}
            pose={handLayout.poses[card.id]}
            from={sp.from}
            delay={sp.delay}
            dim={myTurn && !raised.has(card.id)}
            onPointerDown={onPointerDown}
            onHover={onHover}
          />
        );
      })}
      {discard.map((card, i) => {
        const pose: Pose = {
          p: [DISCARD_POS[0] + (hashRand(card.id, 1) - 0.5) * 0.14, 0.012 + i * 0.006, DISCARD_POS[2] + (hashRand(card.id, 2) - 0.5) * 0.14],
          r: [-Math.PI / 2, 0, (hashRand(card.id, 3) - 0.5) * 0.8],
          s: 1,
        };
        const sp = spawn(card, 'discard', i);
        return <Card3D key={card.id} card={card} pose={pose} from={sp.from} delay={sp.delay} />;
      })}
    </group>
  );
}
