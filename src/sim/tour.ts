import type { BodyData } from '../data/bodies';
import { arrivalHeight } from './ship';
import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import { solarSystem } from './ephemeris';

const RAD = Math.PI / 180, TILT = 70 * RAD, POLE = 89 * RAD;
/** Where the camera is: the place in the middle of the view, radians, how far from it, km, and how far it leans back from straight above. */
export interface Pose { lat: number; lon: number; range: number; tilt: number }

/** Nearest and farthest the camera goes, km from the ground. Over Earth it stays above 150 km, where the game would start to fetch satellite photos over the internet. */
export function reach(b: BodyData): { near: number; far: number } {
  const R = b.meanRadius; if (b.kind === 'galaxy') return { near: 0.02 * R, far: 8 * R };
  if (b.kind === 'hole') return { near: 1.5 * R, far: Math.max(60 * R, 4 * arrivalHeight(b)) };
  if (b.kind === 'star') return { near: 0.6 * R, far: 12 * R };
  return { near: b.id === 'earth' ? 185 : R * (R > 20000 ? 0.12 : 0.02), far: 12 * R };
}

/** The way from the centre to a place on the map, body axes. Maps of a flattened world run evenly in the latitude of its unsquashed ball. */
export function towards(lat: number, lon: number, squash = 1): V3 { return unit([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat) / squash]); }
/** The map position a direction points to. */
export function placeOf(d: V3, squash = 1): { lat: number; lon: number } { return { lat: Math.atan2(d[2] * squash, Math.hypot(d[0], d[1])), lon: Math.atan2(d[1], d[0]) }; }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A camera that circles one world, free of the ship. Everything is in the world's own axes, so the ground stands still under it. */
export class Tour {
  pose: Pose;
  private goal: Pose;
  private flight: { from: Pose; to: Pose; a: V3; b: V3; turn: number; t: number; time: number } | null = null;
  readonly near: number;
  readonly far: number;
  constructor(readonly body: BodyData, start: Pose, /** Equator against pole. */ readonly squash = 1) {
    ({ near: this.near, far: this.far } = reach(body)); this.pose = this.hold(start); this.goal = { ...this.pose };
  }

  /** From afar there is nothing to lean over, so the whole ball stays in the middle. */
  private lean(p: Pose): number { const k = Math.min(1, Math.max(0, (p.range / this.body.meanRadius - 0.4) / 1.4)); return p.tilt * (1 - k * k * (3 - 2 * k)); }
  private hold(p: Pose): Pose {
    const tilt = Math.min(TILT, Math.max(0, p.tilt)), q = { lat: Math.min(POLE, Math.max(-POLE, p.lat)), lon: wrap(p.lon), range: Math.min(this.far, Math.max(this.near, p.range)), tilt };
    return { ...q, range: Math.max(q.range, this.near / Math.cos(this.lean(q))) };
  }

  /** Whether the camera is on its way to a place, and how far along, 0 to 1. */
  get flying(): number | null { return this.flight && this.flight.t / this.flight.time; }

  /** Turns, zooms and tilts by hand. `east` and `north` are radians, `zoom` is a factor on the distance. Ends a flight. */
  steer(east: number, north: number, zoom = 1, tilt = 0): void {
    if (!east && !north && zoom === 1 && !tilt) return;
    if (this.flight) { this.flight = null; this.goal = { ...this.pose }; }
    const g = this.goal; this.goal = this.hold({ lat: g.lat + north, lon: g.lon + east / Math.max(0.12, Math.cos(g.lat)), range: g.range * zoom, tilt: g.tilt + tilt });
  }

  /** Radians over the ground for each pixel dragged, so that the ground follows the mouse. */
  grip(fov: number, height: number): number { return Math.min(0.006, (2 * this.pose.range * Math.tan((fov * RAD) / 2)) / height / this.body.meanRadius); }

  flyTo(to: Pose): void {
    const from = { ...this.pose }, end = this.hold(to), a = towards(from.lat, from.lon), b = towards(end.lat, end.lon), turn = angle(a, b);
    this.flight = { from, to: end, a, b, turn, t: 0, time: 1.6 + 0.8 * turn };
  }

  update(dt: number): void {
    const f = this.flight;
    if (f) {
      f.t = Math.min(f.time, f.t + dt); const x = f.t / f.time, k = x * x * x * (x * (x * 6 - 15) + 10), mix = (p: number, q: number) => p + (q - p) * k;
      // A long way round goes high, so that the whole world is seen turning.
      const d = f.turn < 1e-6 ? f.b : f.turn > Math.PI - 1e-3 ? towards(mix(f.from.lat, f.to.lat), f.from.lon + wrap(f.to.lon - f.from.lon) * k) : unit(add(mul(f.a, Math.sin((1 - k) * f.turn)), mul(f.b, Math.sin(k * f.turn))));
      const high = Math.max(0, Math.log((f.turn * 1.3 * this.body.meanRadius) / Math.max(f.from.range, f.to.range))), range = Math.exp(mix(Math.log(f.from.range), Math.log(f.to.range)) + high * 4 * k * (1 - k));
      this.pose = this.hold({ ...placeOf(d), range, tilt: mix(f.from.tilt, f.to.tilt) }); this.goal = { ...this.pose }; if (x === 1) { this.pose = { ...f.to }; this.goal = { ...f.to }; this.flight = null; }
      return;
    }
    const k = 1 - Math.exp(-dt * 9), p = this.pose, g = this.goal;
    this.pose = this.hold({ lat: p.lat + (g.lat - p.lat) * k, lon: p.lon + wrap(g.lon - p.lon) * k, range: p.range * (g.range / p.range) ** k, tilt: p.tilt + (g.tilt - p.tilt) * k });
  }

  /** The camera: place from the centre, km, the way it looks, and what is up in its picture. `radius` gives the distance of the ground from the centre in a direction. */
  eye(radius: (d: V3) => number): { at: V3; look: V3; up: V3 } {
    const { lat, lon, range } = this.pose, n = towards(lat, lon, this.squash), foot = mul(n, radius(n)), east: V3 = [-Math.sin(lon), Math.cos(lon), 0], north = cross(n, east), t = this.lean(this.pose);
    const back = add(mul(n, Math.cos(t)), mul(north, -Math.sin(t))); return { at: add(foot, mul(back, range)), look: mul(back, -1), up: add(mul(north, Math.cos(t)), mul(n, Math.sin(t))) };
  }
}

/** Whether a ball of radius `R` round the centre stands between two points. */
export function hidden(eye: V3, p: V3, R: number): boolean {
  const d = sub(p, eye), l2 = dot(d, d), t = Math.min(1, Math.max(0, -dot(eye, d) / l2)); return t > 0 && t < 1 - 1e-9 && len(add(eye, mul(d, t))) < R;
}

/** Sine of the Sun's height over a place at a moment. */
export function sunHeight(id: string, d: V3, time: number): number {
  const all = solarSystem(new Date(time)), { position, axes: { x, y, z } } = all.get(id)!, sun = unit(sub(all.get('sun')!.position, position));
  return dot(d, [dot(x, sun), dot(y, sun), dot(z, sun)]);
}
/** Time from noon to noon, ms, by how fast the Sun goes round in the world's own axes. */
export function dayLength(id: string, time: number): number {
  const at = (t: number) => { const all = solarSystem(new Date(t)), { position, axes: { x, y } } = all.get(id)!, s = sub(all.get('sun')!.position, position); return Math.atan2(dot(y, s), dot(x, s)); }, step = 36e5;
  return (2 * Math.PI * step) / Math.max(1e-9, Math.abs(wrap(at(time + step) - at(time))));
}
/** The next moment with good light over a place: the Sun clearly up, but not so high that the shadows are gone. `high` is the sine of its height then. */
export function goodLight(id: string, d: V3, time: number): { time: number; high: number } {
  const now = sunHeight(id, d, time); if (now > 0.3) return { time, high: now };
  const day = dayLength(id, time), n = 40; let best = { time, high: now };
  for (let i = 1; i <= n; i++) { const t = time + (day * i) / n, high = sunHeight(id, d, t); if (high > 0.45) return { time: t, high }; if (high > best.high + 1e-3) best = { time: t, high }; }
  return best;
}
