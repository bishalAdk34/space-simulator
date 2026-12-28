import type { BodyData } from '../data/bodies';
import { body } from '../data/bodies';
import { orbitOf } from './orbit';
import { arrivalHeight, type Ship, type World } from './ship';

/** Highest point an orbit may have and still count as close enough to read a body, km above it. */
export const scanHeight = (b: BodyData): number => 2.2 * arrivalHeight(b);
/** Seconds for each reading. */
export const READING = 4;
export type NoScan = 'moving' | 'high' | 'orbit';

/** Why the instruments cannot read the body whose gravity rules here, or null if they can. A steady orbit is needed. */
export function noScan(ship: Ship, w: World): NoScan | null {
  if (ship.cruising || ship.jumping || ship.pilot) return 'moving';
  const b = body(ship.home), R = w.radius(b), o = orbitOf(ship.fromHome(w), ship.velocity, b.gm);
  if (ship.air > 0 || o.low < R + w.ground(b.id)) return 'orbit';
  return o.high - R > scanHeight(b) ? 'high' : null;
}

/** Takes one reading after another while the ship stays in orbit. */
export class Scan {
  target: string | null = null;
  private time = 0;
  start(id: string): void { this.target = id; this.time = 0; }
  stop(): void { this.target = null; }
  /** Number of the reading just finished, 'broken' if the orbit was left, or null. The last one ends the scan. */
  update(dt: number, ship: Ship, w: World, count: number): number | 'broken' | null {
    if (!this.target) return null;
    if (ship.home !== this.target || noScan(ship, w)) { this.target = null; return 'broken'; }
    const before = Math.floor(this.time / READING); this.time += dt;
    const now = Math.floor(this.time / READING);
    if (now === before) return null;
    if (now >= count) this.target = null;
    return now - 1;
  }
}
