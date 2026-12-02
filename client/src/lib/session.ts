export interface Session {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

const NAME_KEY = 'unoNight.name';
const SESSION_KEY = 'unoNight.session';
const PREFS_KEY = 'unoNight.prefs';

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode) — ignore */
  }
}

export const loadName = () => read<string>(NAME_KEY) ?? '';
export const saveName = (name: string) => write(NAME_KEY, name);
export const loadSession = () => read<Session>(SESSION_KEY);
export const saveSession = (s: Session | null) => write(SESSION_KEY, s);

export interface Prefs {
  sound: boolean;
  mode2d: boolean;
}
export const loadPrefs = (): Prefs => ({ sound: true, mode2d: false, ...read<Partial<Prefs>>(PREFS_KEY) });
export const savePrefs = (p: Prefs) => write(PREFS_KEY, p);
