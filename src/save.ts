import { PILOTS } from './data/crew';
import { CRAFT } from './data/ships';
import type { Level } from './game/raid';
import type { Medal } from './game/rescue';
import { LOGGED } from './data/log';
import type { V3 } from './math/vec';

export type Quality = 'low' | 'medium' | 'high';
/** A place to come back to: an orbit about a body, measured from that body, in J2000 axes. */
export interface Berth { home: string; r: V3; v: V3; q: [number, number, number, number] }
export interface Trip { to: string; /** How it ended. */ end: 'arrived' | 'stopped' | 'lost'; score: number; raiders: number; rocks: number; dodged: number; at: string }
export const TRIPS_KEPT = 30;
export interface Saved {
  version: 1;
  /** When each entry was written, in the game's own time. */ log: Record<string, string>;
  berth: Berth | null;
  /** Latest trips, newest first. */ trips: Trip[];
  /** Best result of each mission. */ missions: Record<string, Medal>;
  target: string;
  /** How far the game's clock runs ahead of the real one, ms. */ ahead: number;
  assist: boolean; muted: boolean; /** Asteroids and aliens on the way. */ action: boolean; quality: Quality;
  level: Level;
  /** The ship flown, as seen from outside. */ craft: string;
  /** Who sits in it. */ pilot: string;
}
export const FRESH: Saved = { version: 1, log: {}, berth: null, trips: [], missions: {}, target: 'moon', ahead: 0, assist: true, muted: false, action: true, level: 'easy', craft: CRAFT[0].id, pilot: 'classic', quality: 'medium' };
const KEY = 'solar-flight';

const numbers = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Reads a save made by any version of the page. Whatever does not make sense is left out. */
export function parse(text: string | null): Saved {
  const out: Saved = { ...FRESH, log: {}, trips: [], missions: {} };
  let d: Partial<Saved> | null;
  try { d = text ? JSON.parse(text) : null; } catch { return out; }
  if (!d || typeof d !== 'object' || d.version !== 1) return out;
  if (d.log && typeof d.log === 'object') for (const [id, at] of Object.entries(d.log)) if (LOGGED.includes(id) && typeof at === 'string' && !Number.isNaN(Date.parse(at))) out.log[id] = at;
  const b = d.berth;
  if (b && LOGGED.includes(b.home) && numbers(b.r, 3) && numbers(b.v, 3) && numbers(b.q, 4) && Math.hypot(...b.r) > 1 && Math.abs(Math.hypot(...b.q) - 1) < 0.01) out.berth = { home: b.home, r: b.r, v: b.v, q: b.q };
  const count = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9;
  if (Array.isArray(d.trips)) out.trips = d.trips.filter((t) => t && LOGGED.includes(t.to) && ['arrived', 'stopped', 'lost'].includes(t.end) && [t.score, t.raiders, t.rocks, t.dodged].every(count) && !Number.isNaN(Date.parse(t.at))).slice(0, TRIPS_KEPT).map(({ to, end, score, raiders, rocks, dodged, at }) => ({ to, end, score, raiders, rocks, dodged, at }));
  for (const k of ['rescue', 'titan', 'blockade']) { const won = d.missions?.[k]; if (won === 'gold' || won === 'silver') out.missions[k] = won; }
  if (typeof d.target === 'string' && LOGGED.includes(d.target)) out.target = d.target;
  if (typeof d.ahead === 'number' && d.ahead >= 0 && d.ahead < 200 * 365.25 * 864e5) out.ahead = d.ahead;
  if (typeof d.assist === 'boolean') out.assist = d.assist;
  if (CRAFT.some((c) => c.id === d.craft)) out.craft = d.craft as string;
  if (PILOTS.some((p) => p.id === d.pilot)) out.pilot = d.pilot as string;
  if (d.level === 'easy' || d.level === 'normal' || d.level === 'hard') out.level = d.level;
  if (typeof d.action === 'boolean') out.action = d.action;
  if (typeof d.muted === 'boolean') out.muted = d.muted;
  if (d.quality === 'low' || d.quality === 'medium' || d.quality === 'high') out.quality = d.quality;
  return out;
}

// Private windows and full disks can refuse storage. The game then runs on without saving.
export const load = (): Saved => { try { return parse(localStorage.getItem(KEY)); } catch { return parse(null); } };
export const store = (s: Saved): boolean => { try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };
export const erase = (): void => { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
