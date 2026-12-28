import { Quaternion, Vector3 } from 'three';
import { body, type BodyData } from '../data/bodies';
import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import type { BodyState } from './ephemeris';
import { airDensity, bottomless, BREATH, drag, entryHeat, Hull, HULL_CAUTION, heatRadius, safeRadius, starHeat } from './hull';
import { move, relative, at, type Position } from './position';
import { AU_KM, C_KM_S } from './units';

/** What the pilot asks for. All axes run from -1 to 1. */
export interface Controls {
  /** Right, up, forward. */ push: V3;
  /** Nose up, nose left, roll left. */ turn: V3;
}
export const HANDS_OFF: Controls = { push: [0, 0, 0], turn: [0, 0, 0] };

/** What the ship needs to know about the bodies around it. */
export interface World {
  /** Bodies of the star system the ship is in, and where they are from its anchor. */ bodies: readonly BodyData[];
  states: Map<string, BodyState>;
  /** All bodies that share a star system with this one. */ kin(id: string): readonly BodyData[];
  /** Any body, in any system. */ position(id: string): Position;
  to(id: string, from: Position): V3;
  velocity(id: string): V3;
  spin(id: string): V3;
  /** Radius the surface is measured from, and height of real ground below the ship above it, km. */
  radius(b: BodyData): number;
  ground(id: string): number;
}

// Thrusters, km/s^2. About 2 g ahead and just under 1 g on the other axes: strong, but of the order of real crewed craft.
export const MAIN = 0.02, SIDE = 0.008;
const TURN_ACCEL: V3 = [0.55, 0.42, 1.0], TURN_RATE: V3 = [0.42, 0.34, 0.8]; // rad/s^2 and rad/s
/** Cruise (fictional): share of the distance to the nearest surface covered each second. */
export const CRUISE_RATE = 0.3;
/** Cruise tops out here, km/s: plenty between planets, hopeless between stars. */
export const CRUISE_TOP = 5000 * C_KM_S;
/** Jump (fictional): beyond this distance cruise is no use, km. */
export const JUMP_MIN = 1000 * AU_KM;
/** How fast speed builds and dies away, per second. The whole sky really is passed on the way. */
const JUMP_RATE = 2;
/** Seconds the middle of a jump would take at full speed: long enough to watch the constellations come apart. */
const JUMP_HOLD = 12;
/** The nose has to be this close to the target to start a jump, radians. The ship lines itself up exactly while the drive charges. */
const NOSE_WITHIN = 0.12;
export const CHARGE = 4;
/** Clear space the jump needs, and where it ends, in radii of the body there. */
const JUMP_CLEAR = 3, JUMP_EXIT = 40;
/** Where a jump ends, km from the centre: clear of a star's worst heat. */
const jumpExit = (b: BodyData, R: number): number => (b.kind === 'star' ? Math.max(JUMP_EXIT * R, 2.5 * safeRadius(b)) : JUMP_EXIT * R);
/** The autopilot keeps this far from a body it passes, km from the centre: round a star, out of the heat. */
const berth = (b: BodyData, R: number): number => (b.kind === 'star' ? Math.max(R, heatRadius(b, HULL_CAUTION) / 1.1) : R);
const HAS_AIR = new Set(['sun', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'titan', 'uranus', 'neptune']);

/** Cruise does not work closer than this to a surface, km. For Earth that is 150 km, just above the air. */
export const cruiseFloor = (b: BodyData): number => b.meanRadius * (HAS_AIR.has(b.id) ? 0.0235 : 0.01);
/** Height at which the autopilot arrives, km. */
export const arrivalHeight = (b: BodyData): number => (b.kind === 'star' ? Math.max(8 * b.meanRadius, safeRadius(b) - b.meanRadius) : (b.id === 'saturn' ? 3 : 1.2) * b.meanRadius); // outside Saturn's rings

/** Distance inside which a body's own gravity decides the path (sphere of influence). */
export function influence(b: BodyData, states: Map<string, BodyState>): number {
  if (b.kind === 'star' && !b.parent) return Infinity;
  const parent = body(b.parent ?? 'sun');
  return len(sub(states.get(b.id)!.position, states.get(parent.id)!.position)) * Math.min(0.5, (b.gm / parent.gm) ** 0.4); // two like stars share the space between them
}

export type Pilot = { target: string; stage: 'align' | 'travel' | 'charge' | 'jump' } | null;
export type Event = 'cruise on' | 'cruise off' | 'arrived' | 'contact' | 'too low' | 'taken over' | 'home' | 'charge' | 'jump' | 'jump over';
export type NoJump = 'close' | 'low' | 'blocked' | 'nose';

interface Jump { target: string; from: Position; dir: V3; /** Where it ends, from the target. */ exit: V3; total: number; d0: number; d1: number; /** Highest speed, km/s. */ top: number; t: number }

/**
 * The ship. Newton's laws in the frame of the body whose gravity rules here: speed stays until something changes it,
 * and every body pulls. Cruise is the one invented part: it carries the ship without giving it momentum.
 */
export class Ship {
  position: Position = at([0, 0, 0]);
  /** km/s relative to `home`, J2000 axes. */
  velocity: V3 = [0, 0, 0];
  readonly attitude = new Quaternion();
  /** rad/s about the ship's right, up and back axes. */
  spin: V3 = [0, 0, 0];
  home = 'earth';
  assist = true;
  cruising = false;
  /** Cruise lever, 0 to 1, and present cruise speed in km/s. */
  lever = 1;
  cruiseSpeed = 0;
  pilot: Pilot = null;
  private jump: Jump | null = null;
  private charging = 0;
  /** km/s while jumping. */ private jumpSpeed = 0;
  /** Holding still over the ground on thrusters. */
  hovering = false;
  /** What the engines are doing now, 0 to 1. */
  out = { main: 0, side: 0, turn: 0 };
  /** Thrust felt by the pilot, km/s^2, ship axes. */
  felt: V3 = [0, 0, 0];
  readonly hull = new Hull();
  /** Slowing by air, km/s^2, ship axes; and the ship's motion through that air, km/s, J2000 axes. */
  drag: V3 = [0, 0, 0];
  wind: V3 = [0, 0, 0];
  /** Air outside, kg/m^3. */
  air = 0;
  nearest: { body: BodyData; height: number } = { body: body('sun'), height: Infinity };
  readonly events: { kind: Event; value: number }[] = [];
  /** Sideways speed given by the small thrusters since the pilot last let go; assist takes it back out. */
  private drift: V3 = [0, 0, 0];

  get forward(): V3 { return this.axis(0, 0, -1); }
  axis(x: number, y: number, z: number): V3 { const v = new Vector3(x, y, z).applyQuaternion(this.attitude); return [v.x, v.y, v.z]; }
  /** Place from the anchor of the star system the ship is in. */
  get place(): V3 { return this.position.offset; }
  get jumping(): boolean { return !!this.jump; }
  /** 0 to 1 while the jump drive builds up. */
  get charge(): number { return this.pilot?.stage === 'charge' ? Math.min(1, this.charging / CHARGE) : 0; }
  /** True speed: along the path, or of the cruise field. */
  get speed(): number { return this.jump ? this.jumpSpeed : this.cruising ? this.cruiseSpeed : len(this.velocity); }
  fromHome(w: World): V3 { return sub(this.place, w.states.get(this.home)!.position); }

  /** Puts the ship on a circular orbit about `home`, heading as near to `towards` as it can. */
  circularise(w: World, towards: V3 = this.forward): void {
    const r = this.fromHome(w), d = len(r), up = mul(r, 1 / d);
    let flat = sub(towards, mul(up, dot(towards, up)));
    if (len(flat) < 0.2) flat = cross(w.states.get(this.home)!.axes.z, up); // nose up or down: go east
    if (len(flat) < 1e-6) flat = cross([1, 0, 0], up);
    this.velocity = mul(unit(flat), Math.sqrt(body(this.home).gm / d));
    this.drift = [0, 0, 0];
  }

  /** Sets the ship down somewhere new, on a circular orbit. */
  put(p: Position, w: World, towards?: V3): void {
    this.position = p; this.cruising = false; this.pilot = null; this.jump = null; this.spin = [0, 0, 0]; this.cruiseSpeed = 0; this.hovering = false;
    this.hull.reset(); this.air = 0; this.drag = [0, 0, 0]; this.felt = [0, 0, 0];
    this.survey(w, true);
    this.circularise(w, towards);
  }

  setCruise(on: boolean, w: World): boolean {
    if (on === this.cruising) return true;
    if (on) {
      if (this.nearest.height < cruiseFloor(this.nearest.body)) { this.events.push({ kind: 'too low', value: cruiseFloor(this.nearest.body) }); return false; }
      this.cruiseSpeed = Math.max(0.05, len(this.velocity) * 0.2);
    } else { this.circularise(w); this.cruiseSpeed = 0; }
    this.cruising = on;
    this.hovering = false;
    this.events.push({ kind: on ? 'cruise on' : 'cruise off', value: 0 });
    return true;
  }

  goTo(target: string): void { this.pilot = { target, stage: 'align' }; }
  /** Lets go of the controls. In mid-jump the ship drops out where it is, between the stars, under cruise. */
  release(): void { this.pilot = null; if (this.jump) { this.jump = null; this.cruiseSpeed = CRUISE_TOP; this.events.push({ kind: 'jump over', value: 0 }); } }

  /** Why the ship cannot jump to `target` from here, or null if it can. */
  noJump(target: string, w: World): NoJump | null {
    const to = w.to(target, this.position);
    if (len(to) < JUMP_MIN) return 'close';
    if (this.nearest.height < JUMP_CLEAR * this.nearest.body.meanRadius) return 'low';
    if (angle(this.course(target, w), to) > 1e-4) return 'blocked';
    return angle(this.forward, to) > NOSE_WITHIN ? 'nose' : null;
  }
  /** Starts charging the jump drive, if the way is clear. */
  jumpTo(target: string, w: World): NoJump | null {
    const no = this.noJump(target, w);
    if (!no) { this.pilot = { target, stage: 'charge' }; this.charging = 0; this.events.push({ kind: 'charge', value: 0 }); }
    return no;
  }

  private leap(target: string, w: World): void {
    const t = body(target), R = w.radius(t), dir = unit(w.to(target, this.position)), centre = w.position(target);
    // End short of the target, on the near side, unless something there stands in the way.
    let exit = mul(dir, -jumpExit(t, R));
    for (const b of w.kin(target)) {
      if (b.id === target) continue;
      const c = sub(relative(w.position(b.id), centre), exit), back = -dot(c, dir);
      if (back < 0) continue;
      const miss = add(c, mul(dir, back)), n = len(miss), need = 3 * berth(b, w.radius(b));
      if (n < need) exit = add(exit, mul(n > 1 ? unit(miss) : unit(cross(dir, Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), n - need));
    }
    const line = relative({ anchor: centre.anchor, offset: add(centre.offset, exit) }, this.position), total = len(line);
    // Speeds match what comes before and after, so nothing jerks.
    const d0 = Math.max(1, this.speed) / JUMP_RATE, d1 = (CRUISE_RATE * jumpExit(t, R)) / JUMP_RATE;
    this.jump = { target, from: this.position, dir: unit(line), exit, total, d0, d1, top: total / JUMP_HOLD, t: 0 };
    this.velocity = [0, 0, 0]; this.drift = [0, 0, 0]; this.hovering = false; this.cruising = true;
    this.pilot = { target, stage: 'jump' };
    this.events.push({ kind: 'jump', value: total });
  }

  /**
   * Speed builds up by a fixed share each second, holds while the sky goes by, and dies away the same.
   * The far half is measured from the end, so arrival is exact.
   */
  private flyJump(dt: number, w: World): void {
    const j = this.jump!; j.t += dt;
    const { total, d0, d1, top } = j, rise = top / JUMP_RATE - d0, fall = top / JUMP_RATE - d1, up = Math.log(top / JUMP_RATE / d0) / JUMP_RATE, hold = (total - rise - fall) / top, t = j.t - up;
    let left: number;
    if (t < 0) { const s = d0 * Math.expm1(JUMP_RATE * j.t); left = total - s; this.jumpSpeed = JUMP_RATE * (s + d0); }
    else if (t < hold) { left = total - rise - top * t; this.jumpSpeed = top; }
    else { left = Math.max(0, (fall + d1) * Math.exp(-JUMP_RATE * (t - hold)) - d1); this.jumpSpeed = JUMP_RATE * (left + d1); }
    if (left > total / 2) this.position = move(j.from, mul(j.dir, t < 0 ? d0 * Math.expm1(JUMP_RATE * j.t) : total - left));
    else { const end = w.position(j.target); this.position = { anchor: end.anchor, offset: add(add(end.offset, j.exit), mul(j.dir, -left)) }; }
    if (left <= 0) { this.jump = null; this.pilot = { target: j.target, stage: 'travel' }; this.cruiseSpeed = this.jumpSpeed; this.lever = 1; this.events.push({ kind: 'jump over', value: 1 }); }
    this.survey(w, true);
  }

  /** Finds the nearest surface and the body whose gravity rules. Changing between bodies keeps the true motion. */
  survey(w: World, fresh = false): void {
    const here = this.place;
    let near = Infinity, home = w.bodies[0], size = Infinity;
    for (const b of w.bodies) {
      const d = len(sub(here, w.states.get(b.id)!.position)), h = d - w.radius(b), s = influence(b, w.states) * (b.id === this.home ? 1.02 : 1);
      if (h < near) { near = h; this.nearest = { body: b, height: h }; }
      if (d < s && s < size) { size = s; home = b; }
    }
    this.nearest.height -= w.ground(this.nearest.body.id);
    if (home.id === this.home) return;
    if (!fresh) { this.velocity = add(this.velocity, sub(w.velocity(this.home), w.velocity(home.id))); this.events.push({ kind: 'home', value: 0 }); }
    this.home = home.id;
  }

  /** Pull of every body on the ship, as felt in the frame that falls along with `home`. */
  gravity(r: V3, w: World): V3 {
    const d = len(r), centre = w.states.get(this.home)!.position;
    let a = mul(r, -body(this.home).gm / d ** 3);
    for (const b of w.bodies) {
      if (b.id === this.home) continue;
      const o = sub(w.states.get(b.id)!.position, centre), od = len(o), s = sub(o, r), sd = len(s);
      a = add(a, sub(mul(s, b.gm / sd ** 3), mul(o, b.gm / od ** 3)));
    }
    return a;
  }

  /** `dt` is real seconds, `warp` how much faster time runs. Bodies must already have moved, and carried the ship along. */
  step(dt: number, warp: number, c: Controls, w: World): void {
    if (this.hull.lost) return;
    this.survey(w);
    let { turn } = c;
    if (this.pilot?.stage === 'charge') { this.charging += dt; if (this.charging >= CHARGE) this.leap(this.pilot.target, w); }
    if (this.pilot) turn = this.steer(dt, turn, w);
    this.rotate(dt, turn);
    this.out.main = this.out.side = 0;
    this.felt = [0, 0, 0]; this.drag = [0, 0, 0]; this.air = this.hull.entry = 0;
    if (this.jump) { this.flyJump(dt, w); return; }
    if (this.cruising) this.cruise(dt, w); else this.fall(dt, warp, c.push, w);
    this.hull.load = len(add(this.felt, this.drag)) / 0.00980665;
    this.land(w);
    this.hull.update(dt, dt * warp, w.bodies.reduce((t, b) => (b.kind === 'star' ? t + starHeat(b, len(w.to(b.id, this.position))) : t), 0));
  }

  private rotate(dt: number, turn: V3): void {
    const s = this.spin, next = [0, 1, 2].map((i) => {
      const a = TURN_ACCEL[i] * dt;
      if (!this.assist && !this.pilot) return Math.max(-1.6, Math.min(1.6, s[i] + turn[i] * a));
      const want = turn[i] * TURN_RATE[i];
      return s[i] + Math.max(-a, Math.min(a, want - s[i]));
    }) as unknown as V3;
    this.out.turn = Math.min(1, Math.max(...next.map((v, i) => Math.abs(v - s[i]) / (TURN_ACCEL[i] * dt))));
    if (this.out.turn < 0.02) this.out.turn = 0;
    this.spin = next;
    const h = dt / 2;
    this.attitude.multiply(new Quaternion(next[0] * h, next[1] * h, next[2] * h, 1).normalize()).normalize();
  }

  private fall(dt: number, warp: number, push: V3, w: World): void {
    const limit = (v: number) => Math.max(-1, Math.min(1, v));
    const r0 = this.fromHome(w), near = this.nearest.body.id === this.home, groundV = near ? cross(w.spin(this.home), r0) : ([0, 0, 0] as V3);
    const slip = sub(this.velocity, groundV), g = this.gravity(r0, w), R = w.radius(body(this.home));
    // Close to the ground and slow, assist holds height and place; anywhere else gravity is left alone.
    this.hovering = this.assist && near && warp === 1 && this.nearest.height < R * 0.02 && len(slip) < (this.hovering ? 1.5 : 1.2) && body(this.home).kind !== 'star';
    const f = limit(push[2]);
    let a = add(mul(this.axis(0, 0, -1), f * (f > 0 ? MAIN : SIDE)), add(mul(this.axis(1, 0, 0), limit(push[0]) * SIDE), mul(this.axis(0, 1, 0), limit(push[1]) * SIDE)));
    const idle = len(push) < 0.02;
    if (this.hovering) {
      let fix = mul(g, -1);
      if (idle) { const stop = mul(slip, -1 / Math.max(dt, 0.6)), s = len(stop); fix = add(fix, s > SIDE ? mul(stop, SIDE / s) : stop); }
      const n = len(fix); // the engines can only push so hard: heavy planets win
      a = add(a, n > MAIN ? mul(fix, MAIN / n) : fix);
      this.drift = [0, 0, 0];
    } else if (this.assist && warp === 1) {
      const side = add(mul(this.axis(1, 0, 0), limit(push[0]) * SIDE), mul(this.axis(0, 1, 0), limit(push[1]) * SIDE));
      if (len(side) > 0) this.drift = add(this.drift, mul(side, dt));
      else if (len(this.drift) > 0) {
        const n = len(this.drift), use = Math.min(n, SIDE * dt), fix = mul(this.drift, -use / n / dt);
        a = add(a, fix); this.drift = n - use < 1e-9 ? [0, 0, 0] : mul(this.drift, 1 - use / n);
      }
    } else this.drift = [0, 0, 0];
    this.felt = this.inShip(a);
    this.out.main = Math.min(1, Math.max(0, this.felt[2]) / MAIN);
    this.out.side = Math.min(1, Math.max(Math.abs(this.felt[0]), Math.abs(this.felt[1]), Math.max(0, -this.felt[2])) / SIDE);
    if (this.out.main < 0.02) this.out.main = 0;
    if (this.out.side < 0.02) this.out.side = 0;

    // Air turns with its world and slows whatever pushes through it.
    const air = BREATH[this.home] ? w.spin(this.home) : null, push_ = (p: V3, q: V3): { density: number; past: V3; speed: number } => { const density = airDensity(this.home, len(p) - R), past = density ? sub(q, cross(air!, p)) : q; return { density, past, speed: len(past) }; };
    const flow = air ? push_(r0, this.velocity) : null;
    if (flow?.density) {
      this.air = flow.density; this.wind = flow.past; this.drag = this.inShip(mul(flow.past, -drag(flow.density, flow.speed) / Math.max(flow.speed, 1e-9)));
      this.hull.entry = entryHeat(this.home, flow.density, flow.speed);
    }
    // Runge-Kutta, with steps short beside the time this orbit takes to turn.
    const total = dt * warp, n = Math.min(400, Math.ceil(Math.max(total / (0.02 * Math.sqrt(len(r0) ** 3 / body(this.home).gm)), total * 4 * (flow?.density ? drag(flow.density, flow.speed) / Math.max(flow.speed, 1e-9) : 0)))), h = total / n;
    let r = r0, v = this.velocity;
    const f_ = (p: V3, q: V3) => { const g_ = add(this.gravity(p, w), a); if (!air) return g_; const o = push_(p, q); return o.density ? add(g_, mul(o.past, -drag(o.density, o.speed) / Math.max(o.speed, 1e-9))) : g_; };
    for (let i = 0; i < n; i++) {
      const k1 = f_(r, v), v2 = add(v, mul(k1, h / 2)), k2 = f_(add(r, mul(v, h / 2)), v2), v3 = add(v, mul(k2, h / 2)), k3 = f_(add(r, mul(v2, h / 2)), v3), v4 = add(v, mul(k3, h)), k4 = f_(add(r, mul(v3, h)), v4);
      r = add(r, mul(add(add(v, v4), mul(add(v2, v3), 2)), h / 6));
      v = add(v, mul(add(add(k1, k4), mul(add(k2, k3), 2)), h / 6));
    }
    this.position = move(this.position, sub(r, r0));
    this.velocity = v;
  }

  /** Right, up, forward parts of a J2000 vector. */
  inShip(a: V3): V3 { return [dot(a, this.axis(1, 0, 0)), dot(a, this.axis(0, 1, 0)), dot(a, this.forward)]; }

  private cruise(dt: number, w: World): void {
    const { body: b, height } = this.nearest, floor = cruiseFloor(b);
    let top = Math.min(CRUISE_TOP, CRUISE_RATE * Math.max(height, floor)), want = Math.max(0.05, top * this.lever ** 2);
    if (this.pilot) {
      const t = body(this.pilot.target), left = len(w.to(t.id, this.position)) - w.radius(t) - arrivalHeight(t);
      if (left < 0.01 * arrivalHeight(t)) { this.pilot = null; this.setCruise(false, w); this.events.push({ kind: 'arrived', value: 0 }); return; }
      want = Math.min(top, CRUISE_RATE * left + 0.004 * arrivalHeight(t));
    }
    if (this.pilot?.stage === 'travel' && !this.noJump(this.pilot.target, w)) this.jumpTo(this.pilot.target, w);
    // Heading for the surface, always leave room to stop; heading away, build up speed with weight.
    this.cruiseSpeed = Math.min(top * 1.02, this.cruiseSpeed + (want - this.cruiseSpeed) * (1 - Math.exp(-dt / (want > this.cruiseSpeed ? 1.6 : 0.5))));
    this.position = move(this.position, mul(this.forward, this.cruiseSpeed * dt));
    if (height < floor && dot(this.forward, sub(this.place, w.states.get(b.id)!.position)) < 0) { this.pilot = null; this.setCruise(false, w); this.events.push({ kind: 'too low', value: floor }); }
  }

  /** Direction to fly for the target, going round anything in the way. */
  course(target: string, w: World): V3 {
    const to = w.to(target, this.position), d = len(to), dir = mul(to, 1 / d);
    for (const b of w.bodies) {
      if (b.id === target) continue;
      const c = sub(w.states.get(b.id)!.position, this.place), along = dot(c, dir), R = berth(b, w.radius(b));
      if (along <= 0 || along > d) continue;
      const miss = sub(mul(dir, along), c);
      if (len(miss) > R * 1.2) continue;
      const out = mul(c, -1 / len(c)); // straight up from the body
      let side = sub(dir, mul(out, dot(dir, out)));
      if (len(side) < 1e-3) side = cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
      return unit(add(unit(side), mul(out, Math.max(0, Math.min(1.2, (1.6 * R - len(c)) / (0.4 * R))))));
    }
    return dir;
  }

  /** Autopilot steering. Any firm input from the pilot takes over. */
  private steer(dt: number, turn: V3, w: World): V3 {
    if (!this.jump && Math.max(...turn.map(Math.abs)) > 0.35) { this.pilot = null; this.events.push({ kind: 'taken over', value: 0 }); return turn; }
    const p = this.pilot!, [x, y, z] = this.inShip(this.jump ? this.jump.dir : this.course(p.target, w)), off = Math.atan2(Math.hypot(x, y), z), n = Math.hypot(x, y) || 1;
    if (p.stage === 'align' && off < 0.02 && len(this.spin) < 0.05) {
      if (this.cruising || this.setCruise(true, w)) { p.stage = 'travel'; this.lever = 1; } else { this.pilot = null; return turn; }
    }
    // Turn as fast as still allows stopping on the mark.
    const cmd = (err: number, i: number) => Math.max(-1, Math.min(1, (Math.sign(err) * Math.min(Math.sqrt(1.1 * TURN_ACCEL[i] * Math.abs(err)), Math.abs(err) / Math.max(0.25, 2 * dt))) / TURN_RATE[i]));
    return [cmd((off * y) / n, 0), cmd((-off * x) / n, 1), 0];
  }

  /** Solid ground stops the ship, gently or not. Where there is none, going under is the end. */
  private land(w: World): void {
    const b = this.nearest.body, c = w.states.get(b.id)!.position, d = sub(this.place, c), r = len(d), floor = w.radius(b) + w.ground(b.id) + (b.id === 'earth' ? 5 : 0.004);
    if (r >= floor) return;
    const up = mul(d, 1 / r);
    if (bottomless(b)) { this.hull.hurt(1, b.kind === 'star' ? 'heat' : 'deep'); return; }
    this.position = at(add(c, mul(up, floor)), this.position.anchor);
    if (this.cruising) this.setCruise(false, w);
    const groundV = cross(w.spin(b.id), d), slip = sub(this.velocity, groundV), into = -dot(slip, up);
    if (into > 0.002) { this.events.push({ kind: 'contact', value: into }); }
    this.hull.knock(into + 0.3 * len(add(slip, mul(up, into))));
    this.velocity = add(groundV, mul(sub(slip, mul(up, Math.min(0, dot(slip, up)))), 0.9));
  }

  /** Seconds until the ship would meet the ground at its present sinking speed. */
  timeToGround(w: World): number {
    const b = this.nearest.body, d = sub(this.place, w.states.get(b.id)!.position), up = unit(d);
    const v = this.cruising ? mul(this.forward, this.cruiseSpeed) : b.id === this.home ? this.velocity : sub(this.velocity, sub(w.velocity(b.id), w.velocity(this.home)));
    const sink = -dot(v, up);
    return sink > 1e-4 ? this.nearest.height / sink : Infinity;
  }

  /** Angle between the nose and a body, radians. */
  offNose(id: string, w: World): number { return angle(this.forward, w.to(id, this.position)); }
}
