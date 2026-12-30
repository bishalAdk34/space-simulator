import type { BodyData } from '../data/bodies';
import { C_KM_S } from './units';

// A black hole that does not spin (Schwarzschild 1916). Lengths in the functions below are in horizon radii unless they say km.

/** Radius of the horizon, km. */
export const horizon = (gm: number): number => (2 * gm) / C_KM_S ** 2;
/** Where light can circle, the smallest orbit that holds, and how wide the dark disc looks from far away, all in horizon radii. */
export const PHOTON_SPHERE = 1.5, LAST_ORBIT = 3, SHADOW = Math.sqrt(27) / 2;

/** Half the width of the dark disc in the sky, radians, for someone hovering `d` horizon radii from the centre (Synge 1966). */
export function shadowAngle(d: number): number {
  const s = Math.min(1, SHADOW * Math.sqrt(1 - 1 / d) / d), a = Math.asin(s);
  return d < PHOTON_SPHERE ? Math.PI - a : a;
}

/**
 * Follows a ray of light back from an eye `d` horizon radii out, looking `off` radians away from the hole.
 * Returns the direction it came from, as an angle from the hole seen along the same side, or null if it came out of the dark.
 * With u = 1 / r, light obeys u'' = 1.5 u^2 - u. The shader in render/hole.ts takes the same steps.
 */
export function trace(d: number, off: number, step = 0.1): number | null {
  const b = (d * Math.sin(off)) / Math.sqrt(1 - 1 / d); // the eye hovers, so it sees angles its own way
  if (b < 1e-6) return off < 1 ? null : Math.PI;
  let u = 1 / d, v = Math.sqrt(Math.max(0, 1 / b ** 2 - u * u * (1 - u))) * (off < Math.PI / 2 ? 1 : -1), phi = 0;
  const f = (x: number) => x * (1.5 * x - 1);
  while (phi < 12) {
    const k1 = f(u), v2 = v + (step / 2) * k1, k2 = f(u + (step / 2) * v), v3 = v + (step / 2) * k2, k3 = f(u + (step / 2) * v2), v4 = v + step * k3, k4 = f(u + step * v3);
    const u1 = u + (step / 6) * (v + 2 * v2 + 2 * v3 + v4); v += (step / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    if (u1 >= 1) return null;
    if (u1 <= 0) return Math.PI - (phi + (step * u) / (u - u1)); // `phi` is measured round the hole from the eye
    u = u1; phi += step;
  }
  return null;
}

/** How slowly a clock runs, against one far away. `r` and `v` in km and km/s; a flier on a circular orbit gets the exact answer, sqrt(1 - 1.5 rs / r). */
export function clockRate(gm: number, r: number, v: number): number {
  const rs = horizon(gm), w = (v * (1 - rs / r)) / C_KM_S; // the ship falls by Paczynski and Wiita's pull, which is that much quicker
  return Math.sqrt(Math.max(0, 1 - rs / r - w * w));
}

/** Pull towards a hole, km/s^2: Newton's, sharpened so that orbits closer than three horizon radii fall in (Paczynski & Wiita 1980). */
export const holePull = (gm: number, r: number): number => { const rs = horizon(gm); return gm / Math.max(r - rs, 0.02 * rs) ** 2; };
/** Speed of a circular orbit in that pull, km/s. */
export const holeOrbit = (gm: number, r: number): number => Math.min(0.99 * C_KM_S, Math.sqrt(holePull(gm, r) * r));

/** Distance from the middle of the ship to its ends, m. */
const REACH = 5;
/** Stretching by the tide between the middle of the ship and its ends, g. */
export const tide = (gm: number, r: number): number => (2 * gm * REACH) / r ** 3 / 9.80665;
/** Where that tide grows to so many g, km from the centre. */
export const tideRadius = (b: BodyData, g: number): number => Math.cbrt((2 * b.gm * REACH) / (9.80665 * g));
