import { create } from 'zustand';
import type { ChatMessage, GameEvent, GameOverPayload, PlayerView, RoomUpdate, RoundResult } from '@uno/shared';
import { loadName, loadPrefs, loadSession, savePrefs, type Session } from './lib/session';
import { hasWebGL } from './lib/webgl';
import { setSoundEnabled } from './lib/audio';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error' | 'good';
}
export interface Flight {
  id: number;
  toId: string;
  delay: number;
}
export interface Badge {
  id: number;
  seatId: string;
  text: string;
  kind: 'skip' | 'draw' | 'uno' | 'info';
}
/** Big full-screen announcement ("UNO!", "Your turn", "Let's Play!"). */
export interface Splash {
  id: number;
  kind: 'uno' | 'turn' | 'start';
  text: string;
  sub?: string;
}
export interface FloatingReaction {
  id: number;
  seatId: string;
  emoji: string;
}

interface State {
  connected: boolean;
  rejoining: boolean;
  name: string;
  session: Session | null;
  room: RoomUpdate | null;
  view: PlayerView | null;
  clockOffset: number;

  toasts: Toast[];
  chat: ChatMessage[];
  unreadChat: number;
  chatOpen: boolean;
  reactions: FloatingReaction[];
  badges: Badge[];
  flights: Flight[];
  /** Card id → id of the player who put it on the discard pile (for animations). */
  playedBy: Record<string, string>;
  dealAt: number;
  turnTicks: number;
  lastSwapAt: number;

  roundResult: RoundResult | null;
  gameOver: GameOverPayload | null;
  confettiAt: number;

  /** Card the player tapped that needs a colour (Wild) or a target (Seven-Zero 7). */
  pendingWild: string | null;
  pendingSeven: string | null;

  sound: boolean;
  mode2d: boolean;
  webgl: boolean;
  /** Opponent seat positions in screen pixels (3D mode), for HTML name tags. */
  seatScreen: Record<string, { x: number; y: number }>;
  splash: Splash | null;
}

let uid = 1;
export const nextId = () => uid++;

const prefs = loadPrefs();
setSoundEnabled(prefs.sound);

export const useStore = create<State>()(() => ({
  connected: false,
  rejoining: !!loadSession(),
  name: loadName(),
  session: loadSession(),
  room: null,
  view: null,
  clockOffset: 0,
  toasts: [],
  chat: [],
  unreadChat: 0,
  chatOpen: false,
  reactions: [],
  badges: [],
  flights: [],
  playedBy: {},
  dealAt: 0,
  turnTicks: 0,
  lastSwapAt: 0,
  roundResult: null,
  gameOver: null,
  confettiAt: 0,
  pendingWild: null,
  pendingSeven: null,
  sound: prefs.sound,
  mode2d: prefs.mode2d,
  webgl: hasWebGL(),
  seatScreen: {},
  splash: null,
}));

const set = useStore.setState;
const get = useStore.getState;

export function toast(text: string, tone: Toast['tone'] = 'info', ms = 2600) {
  const id = nextId();
  set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), ms);
}

export function badge(seatId: string, text: string, kind: Badge['kind'] = 'info') {
  const id = nextId();
  set((s) => ({ badges: [...s.badges, { id, seatId, text, kind }] }));
  setTimeout(() => set((s) => ({ badges: s.badges.filter((b) => b.id !== id) })), 1500);
}

// Splashes play one at a time so "UNO!" → "Your turn" don't overlap.
const SPLASH_MS: Record<Splash['kind'], number> = { uno: 1500, turn: 1150, start: 1500 };
const splashQueue: Splash[] = [];
let splashTimer: ReturnType<typeof setTimeout> | undefined;

export function showSplash(kind: Splash['kind'], text: string, sub?: string) {
  if (splashQueue.length >= 3) splashQueue.shift(); // never fall far behind the game
  splashQueue.push({ id: nextId(), kind, text, sub });
  if (!splashTimer) nextSplash();
}

function nextSplash() {
  let next = splashQueue.shift();
  // A queued "Your turn" is stale if the turn already moved on.
  while (next?.kind === 'turn' && get().view?.actorId !== get().view?.you.id) next = splashQueue.shift();
  set({ splash: next ?? null });
  splashTimer = next ? setTimeout(nextSplash, SPLASH_MS[next.kind]) : undefined;
}

export function floatReaction(seatId: string, emoji: string) {
  const id = nextId();
  set((s) => ({ reactions: [...s.reactions.slice(-12), { id, seatId, emoji }] }));
  setTimeout(() => set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) })), 2200);
}

export function addFlights(toId: string, count: number, startDelay = 0, gap = 110) {
  const fl: Flight[] = Array.from({ length: Math.min(count, 12) }, (_, i) => ({ id: nextId(), toId, delay: startDelay + i * gap }));
  set((s) => ({ flights: [...s.flights, ...fl] }));
}

export function removeFlight(id: number) {
  set((s) => ({ flights: s.flights.filter((f) => f.id !== id) }));
}

export function setPrefs(p: Partial<{ sound: boolean; mode2d: boolean }>) {
  set(p);
  const { sound, mode2d } = get();
  setSoundEnabled(sound);
  savePrefs({ sound, mode2d });
}

export function nameOf(id: string | null | undefined): string {
  if (!id) return '';
  const s = get();
  if (s.view?.you.id === id) return 'You';
  return s.room?.players.find((p) => p.id === id)?.name ?? s.view?.opponents.find((o) => o.id === id)?.name ?? 'Someone';
}

export const serverNow = () => Date.now() + get().clockOffset;

export type { GameEvent };
