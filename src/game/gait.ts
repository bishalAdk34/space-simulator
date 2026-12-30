import { PACE } from './rescue';

/** The lope of the Apollo crews: a short push with one foot, a long low float, then the other foot. Metres and seconds. */
const G = 1.62;
/** Where a foot lands ahead of the hips and where it pushes off behind them. While it stands the body passes over it at full pace, so it never slides. */
const LANDS = 0.22, LEAVES = -0.4;
const STANCE = (LANDS - LEAVES) / PACE, FLOAT = 0.5, RISE = (G * FLOAT) / 2;
/** Seconds and metres from one footfall to the next. */
export const STEP = STANCE + FLOAT, REACH = STEP * PACE;
/** Share of a foot's round, two steps long, in which it stands. */
export const STANDS = STANCE / (2 * STEP);

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Height of the body against where it is as a foot lands. `p` runs from 0 to 1 between footfalls: the leg gives and pushes, then the body flies free. */
export function bounce(p: number): number {
  const t = p * STEP, f = t - STANCE; return f < 0 ? -RISE * t * (1 - t / STANCE) : RISE * f - (G * f * f) / 2;
}
/** One foot through its round, which starts as it lands: how far ahead of the hips, how high the toes are, and how far the heel is up, radians. */
export function foot(p: number): { ahead: number; up: number; heel: number } {
  if (p < STANDS) { const u = p / STANDS; return { ahead: LANDS + (LEAVES - LANDS) * u, up: 0, heel: -0.2 * (1 - smooth(0, 0.3, u)) + 0.62 * smooth(0.45, 1, u) }; }
  const w = (p - STANDS) / (1 - STANDS), a = w * w, b = a * w; // trails a little, then swings through
  return { ahead: LEAVES * (2 * b - 3 * a + 1) - 0.85 * (b - 2 * a + w) + LANDS * (3 * a - 2 * b) - 0.45 * (b - a), up: 0.15 * Math.sin(Math.PI * w) ** 1.4, heel: 0.62 + 0.28 * smooth(0, 0.25, w) - 1.1 * smooth(0.3, 0.95, w) };
}
