import { cross, dot, len, mul, sub, type V3 } from '../math/vec';

export interface Orbit { /** Closest and farthest distance from the centre, km; farthest is Infinity when escaping. */ low: number; high: number; eccentricity: number; /** Seconds, Infinity when escaping. */ period: number; /** Unit vector to the lowest point. */ toLow: V3; /** Unit vector the ship moves along at the lowest point. */ ahead: V3; semiLatus: number }

/** The free-fall path from a position and velocity relative to a body's centre. */
export function orbitOf(r: V3, v: V3, gm: number): Orbit {
  const d = len(r), h = cross(r, v), e = sub(mul(cross(v, h), 1 / gm), mul(r, 1 / d)), ecc = len(e), p = dot(h, h) / gm, a = 1 / (2 / d - dot(v, v) / gm), bound = a > 0 && ecc < 1;
  const toLow = ecc > 1e-5 ? mul(e, 1 / ecc) : mul(r, 1 / d), hl = len(h);
  return { low: p / (1 + ecc), high: bound ? p / (1 - ecc) : Infinity, eccentricity: ecc, period: bound ? 2 * Math.PI * Math.sqrt(a ** 3 / gm) : Infinity, toLow, ahead: hl > 0 ? cross(mul(h, 1 / hl), toLow) : [0, 0, 0], semiLatus: p };
}
