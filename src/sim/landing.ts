import { Matrix4, Quaternion, Vector3 } from 'three';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import type { Axes } from './ephemeris';

/** The ship over the ground: which way is up, motion over the ground in km/s, height above it in km. */
export interface Over { up: V3; slip: V3; height: number; /** Push that just holds this height, km/s^2. */ hold: number }

/** Sideways speed below which the ship levels out and lowers itself on its small thrusters, km/s; and above which it brakes again. */
const LEVEL = 0.06, AGAIN = 0.15;
/** Height kept while braking: this much, and more the faster the ground goes by, km and seconds. */
const CLEAR = 2, LEAD = 12;
/** Fastest and slowest sinking on the last stretch, and how hard it is slowed, km/s and km/s^2. */
const SINK = 0.25, TOUCH = 0.0015, SLOWING = 0.004, FIRM = 0.007;
/** Close to the ground the sinking speed falls with the height, by this share a second, so that the end is gentle. */
const FLARE = 0.4;
/** Seconds until the feet touch, `h` km up on that last, gentle part of a landing. Higher up it is an underestimate. */
export const timeToTouch = (h: number): number => Math.log1p((h * FLARE) / TOUCH) / FLARE;
/** Of the engine's power, what guidance counts on, km/s^2. The rest is for surprises. */
const BRAKE = 0.0185, NUDGE = 0.006;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Whether to fly level now. */
export const levels = (o: Over, was: boolean): boolean => { const s = len(sub(o.slip, mul(o.up, dot(o.slip, o.up)))); return s < (was ? AGAIN : LEVEL); };

/** Ground this flat will do, radians; how far to look for it, and in what steps, km. */
export const FLAT = 4 * Math.PI / 180;
const REACH = 12, STEP = 0.3;
/** Steepest slope at a place and just round it. `height` gives the ground's height in a direction from the centre, km. */
export function steepness(d: V3, R: number, height: (d: V3) => number): number {
  const east = unit(Math.abs(d[2]) > 0.999 ? cross([1, 0, 0], d) : cross([0, 0, 1], d)), north = cross(d, east), at = (e: number, n: number) => height(unit(add(d, add(mul(east, e / R), mul(north, n / R)))));
  let most = 0;
  for (const [e, n] of [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]]) most = Math.max(most, Math.hypot(at(e + 0.005, n) - at(e - 0.005, n), at(e, n + 0.005) - at(e, n - 0.005)) / 0.01);
  return Math.atan(most);
}
/** The nearest flat ground to a place, or the flattest within reach. Directions from the centre, in the axes of the ground. `fits` can rule places out, such as water. */
export function flatNear(d: V3, R: number, height: (d: V3) => number, fits: (d: V3) => boolean = () => true): V3 {
  const east = unit(Math.abs(d[2]) > 0.999 ? cross([1, 0, 0], d) : cross([0, 0, 1], d)), north = cross(d, east);
  let best = d, least = fits(d) ? steepness(d, R, height) : Infinity;
  for (let r = STEP; r <= REACH && least > FLAT; r += STEP) for (let i = 0, n = Math.ceil((2 * Math.PI * r) / STEP); i < n; i++) {
    const a = (2 * Math.PI * i) / n, p = unit(add(d, add(mul(east, (r * Math.cos(a)) / R), mul(north, (r * Math.sin(a)) / R)))), s = fits(p) ? steepness(p, R, height) : Infinity;
    if (s < least) { least = s; best = p; }
  }
  return best;
}

/** Fastest crossing to a chosen spot, km/s; and height kept on the way there, as a share of the distance and at most, km. */
const CROSS = 0.1, GLIDE = 0.5, OVER = 1.5;

/** Push wanted on the way down, km/s^2, J2000 axes: first the sideways speed goes, then the height. `to` leads along the ground to the chosen spot, km. */
export function sink(o: Over, level: boolean, to: V3 = [0, 0, 0]): V3 {
  // The engine carries the ship as well as slows it, so heavier worlds leave less for slowing. From high up it may sink faster.
  const slow = level ? Math.min(FIRM, Math.max(0.001, (BRAKE * 0.95 - o.hold) * 0.7)) : SLOWING, fast = Math.max(SINK, o.height * 0.03), dive = Math.max(0.25, o.height * 0.008);
  const rise = dot(o.slip, o.up), off = level ? len(to) : 0, go = off > 1e-6 ? mul(to, Math.min(CROSS, off / 3, Math.sqrt(NUDGE * off)) / off) : ([0, 0, 0] as V3);
  const side = sub(sub(o.slip, mul(o.up, rise)), go), s = len(side), above = off < 0.015 ? 0 : Math.min(OVER, off * GLIDE), left = o.height - above;
  const keep = CLEAR + LEAD * s, rate = level ? (above && left < 0 ? Math.min(0.05, -left * 0.2) : -clamp(Math.min(Math.sqrt(2 * slow * Math.max(0, left)), above ? Infinity : left * FLARE + TOUCH), above ? 0 : TOUCH, fast)) : clamp((keep - o.height) * 0.08 - LEAD * BRAKE * 0.9, -Math.min(dive, Math.sqrt(2 * SLOWING * Math.max(0, o.height - CLEAR / 2))), 0.3); // never faster than it can stop from
  // On the curve the slowing itself is asked for too, or the speed would always lag behind it.
  const slowing = level && rate > -fast && rate < -TOUCH ? Math.min(slow, above ? slow : -rate * FLARE) * clamp(rise / rate, 0, 1.5) : 0;
  const lift = clamp((rate - rise) / (level ? 0.8 : 2) + slowing + o.hold, -NUDGE, BRAKE * 0.95); // height comes first; near orbital speed the ship hardly falls, so it is pushed down
  const most = level ? NUDGE : Math.sqrt(BRAKE ** 2 - lift ** 2), brake = Math.min(most, s / 1.5);
  return add(mul(o.up, lift), s > 1e-9 ? mul(side, -brake / s) : [0, 0, 0]);
}

/** Push wanted on the way up. */
export function rise(o: Over): V3 {
  const side = sub(o.slip, mul(o.up, dot(o.slip, o.up))), s = len(side);
  return add(mul(o.up, BRAKE), s > 1e-9 ? mul(side, -Math.min(0.004, s / 3) / s) : [0, 0, 0]);
}

/** Attitude with the nose along `nose` and the roof as near to `roof` as that allows. */
export function facing(nose: V3, roof: V3): Quaternion {
  const f = unit(nose);
  let r = cross(f, roof);
  if (len(r) < 1e-4) r = cross(f, Math.abs(f[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  r = unit(r); const u = cross(r, f);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...r), new Vector3(...u), new Vector3(-f[0], -f[1], -f[2])));
}
/** Level attitude that keeps the heading. */
export function level(nose: V3, roof: V3, up: V3): Quaternion {
  const flat = sub(nose, mul(up, dot(nose, up)));
  return facing(len(flat) > 0.1 ? flat : mul(sub(roof, mul(up, dot(roof, up))), -Math.sign(dot(nose, up)) || 1), up); // nose straight up or down: the roof or belly tells the heading
}

/** Where a landed ship stands, in the axes of the ground, so that it turns with it. */
export interface Stand { id: string; at: V3; attitude: Quaternion; /** Height of the eyes above the ground straight below, km. */ high: number }
const frame = (a: Axes): Quaternion => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...a.x), new Vector3(...a.y), new Vector3(...a.z)));
export const plant = (id: string, r: V3, q: Quaternion, a: Axes, high: number): Stand => ({ id, high, at: [dot(r, a.x), dot(r, a.y), dot(r, a.z)], attitude: frame(a).invert().multiply(q) });
/** Between two moments the clock blends axes in a straight line, so with time running fast they are not quite square. The place is refined until it reads the same in them, or the ship would sink metres into the ground. */
export function standing(s: Stand, a: Axes): { r: V3; q: Quaternion } {
  let r: V3 = [0, 0, 0];
  for (let i = 0; i < 4; i++) { const e = sub(s.at, [dot(r, a.x), dot(r, a.y), dot(r, a.z)]); r = add(r, add(add(mul(a.x, e[0]), mul(a.y, e[1])), mul(a.z, e[2]))); }
  return { r, q: frame(a).multiply(s.attitude) };
}
