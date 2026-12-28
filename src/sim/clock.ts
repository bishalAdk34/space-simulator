import type { V3 } from '../math/vec';
import { solarSystem, type BodyState } from './ephemeris';

/**
 * Keeps every body moving smoothly. The full ephemeris is worked out at two moments and blended between them;
 * at normal speed they are 10 s apart, where a straight line is within a few centimetres of the true path.
 */
export class Clock {
  states: Map<string, BodyState>;
  warp = 1;
  private a = 0;
  private b = 0;
  private from: Map<string, BodyState>;
  private to: Map<string, BodyState>;

  constructor(public time: number) { this.from = this.to = this.states = solarSystem(new Date(time)); this.jump(time); }

  jump(time: number): void {
    this.time = this.a = time;
    this.b = time + 10_000 * Math.max(1, this.warp);
    this.from = solarSystem(new Date(this.a));
    this.to = solarSystem(new Date(this.b));
    this.states = this.from;
  }

  /** Speed of a body along its path, km/s in J2000 axes. */
  velocity(id: string): V3 {
    const p = this.from.get(id)!.position, q = this.to.get(id)!.position, s = 1000 / (this.b - this.a);
    return [(q[0] - p[0]) * s, (q[1] - p[1]) * s, (q[2] - p[2]) * s];
  }

  /** How fast a body turns about its own axis, as a vector, rad/s. Good while time runs at normal speed. */
  spin(id: string): V3 {
    const p = this.from.get(id)!.axes, q = this.to.get(id)!.axes, along = q.x[0] * p.y[0] + q.x[1] * p.y[1] + q.x[2] * p.y[2];
    const w = Math.asin(Math.max(-1, Math.min(1, along))) * 1000 / (this.b - this.a);
    return [p.z[0] * w, p.z[1] * w, p.z[2] * w];
  }

  advance(seconds: number): void {
    this.time += seconds * 1000 * this.warp;
    if (this.time > this.b + (this.b - this.a)) { this.jump(this.time); return; }
    if (this.time >= this.b) {
      this.a = this.b; this.from = this.to;
      this.b = this.a + 10_000 * Math.max(1, this.warp);
      this.to = solarSystem(new Date(this.b));
    }
    const k = (this.time - this.a) / (this.b - this.a), mix = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
    const turn = (p: V3, q: V3): V3 => { const v = mix(p, q), l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
    const out = new Map<string, BodyState>();
    for (const [id, p] of this.from) { const q = this.to.get(id)!; out.set(id, { position: mix(p.position, q.position), axes: { x: turn(p.axes.x, q.axes.x), y: turn(p.axes.y, q.axes.y), z: turn(p.axes.z, q.axes.z) } }); }
    this.states = out;
  }
}
