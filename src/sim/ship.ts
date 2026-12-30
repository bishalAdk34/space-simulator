import { Quaternion, Vector3 } from 'three';
import { BODIES, body, sunless, type BodyData } from '../data/bodies';
import { MILKY_AXES } from '../data/deep';
import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import type { BodyState } from './ephemeris';
import { facing, level, levels, plant, rise, sink, standing, type Over, type Stand } from './landing';
import { airDensity, bottomless, BREATH, drag, entryHeat, Hull, HULL_CAUTION, LOAD_LIMIT, heatRadius, safeRadius, starHeat } from './hull';
import { move, relative, at, type Position } from './position';
import { holeOrbit, holePull, LAST_ORBIT, tide, tideRadius } from './relativity';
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
  /** Which way the ground below the ship faces, J2000 axes, where its slope is known. */
  slope?(id: string): V3 | null;
  /** The nearest ground flat enough to land on, as a direction from the centre in the body's own axes, where heights are known. */
  flat?(id: string): V3 | null;
  /** The nearest dry land, the same way, on a world with seas. */
  dry?(id: string): V3 | null;
  /** Height that its air counts from, where that is not the ground: hills stand up into the air. */
  airFrom?(id: string): number;
}

// Thrusters, km/s^2. About 2 g ahead and just under 1 g on the other axes: strong, but of the order of real crewed craft.
export const MAIN = 0.02, SIDE = 0.008;
/** Seconds an engine takes to build up its thrust, and to lose it. */
const SPOOL = 0.14;
const TURN_ACCEL: V3 = [0.55, 0.42, 1.0], TURN_RATE: V3 = [0.42, 0.34, 0.8]; // rad/s^2 and rad/s
/** Cruise (fictional): share of the distance to the nearest surface covered each second. */
export const CRUISE_RATE = 0.3;
/** Cruise tops out here, km/s: plenty between planets, hopeless between stars. */
export const CRUISE_TOP = 5000 * C_KM_S;
/** Boost (fictional): how many times faster the ship goes, how many seconds a full store lasts and takes to fill, and how fast it comes and goes. */
export const BOOST = 2.5, BOOST_TIME = 5, BOOST_FILL = 20;
const BOOST_EASE = 0.35;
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
const jumpExit = (b: BodyData, R: number): number => (b.kind === 'galaxy' ? 1.5 * (R + arrivalHeight(b)) : b.kind === 'hole' ? Math.max(JUMP_EXIT * R, 3 * (R + arrivalHeight(b))) : b.kind === 'star' ? Math.max(JUMP_EXIT * R, 2.5 * safeRadius(b)) : JUMP_EXIT * R);
/** The autopilot keeps this far from a body it passes, km from the centre: round a star, out of the heat. */
const berth = (b: BodyData, R: number): number => (b.kind === 'hole' ? Math.max(4 * R, 1.15 * tideRadius(b, LOAD_LIMIT)) : b.kind === 'star' ? Math.max(R, heatRadius(b, HULL_CAUTION) / 1.1) : R);
const HAS_AIR = new Set(['sun', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'titan', 'uranus', 'neptune']);

/** Cruise does not work closer than this to a surface, km. For Earth that is 150 km, just above the air. */
export const cruiseFloor = (b: BodyData): number => b.kind === 'galaxy' ? -Infinity /* there is only thin gas to fly through */ : b.kind === 'hole' ? Math.max(LAST_ORBIT * b.meanRadius, 1.1 * tideRadius(b, LOAD_LIMIT)) - b.meanRadius : b.meanRadius * (HAS_AIR.has(b.id) ? 0.0235 : 0.01);
/** Height at which the autopilot arrives, km. */
export const arrivalHeight = (b: BodyData): number => (b.kind === 'galaxy' ? 1.5 * b.meanRadius : b.kind === 'hole' ? Math.max(15 * b.meanRadius, 1.5 * tideRadius(b, LOAD_LIMIT)) - b.meanRadius : b.kind === 'star' ? Math.max(8 * b.meanRadius, safeRadius(b) - b.meanRadius) : (b.id === 'saturn' ? 3 : 1.2) * b.meanRadius); // outside Saturn's rings

/** Distance inside which a body's own gravity decides the path (sphere of influence). */
export function influence(b: BodyData, states: Map<string, BodyState>): number {
  if (sunless(b) && !b.parent) return Infinity;
  const parent = body(b.parent ?? 'sun');
  return len(sub(states.get(b.id)!.position, states.get(parent.id)!.position)) * Math.min(0.5, (b.gm / parent.gm) ** 0.4); // two like stars share the space between them
}

export type Pilot = { target: string; stage: 'align' | 'travel' | 'charge' | 'jump' | /** Down to a low orbit on the drive, down to the ground on the engines, and back up. */ 'lower' | 'descend' | 'climb'; level?: boolean; /** Where it means to land, in the ground's axes, and how far off that is, km. */ site?: V3 | null; away?: number; /** Flat ground has been looked for. */ looked?: boolean; /** Where to go once a climb is clear of the world below, and whether the autopilot flies there. */ next?: { target: string; auto: boolean } } | null;
export type Event = 'cruise on' | 'cruise off' | 'arrived' | 'contact' | 'too low' | 'taken over' | 'home' | 'charge' | 'jump' | 'jump over' | 'landed' | 'floating' | 'lift off' | 'in orbit' | 'boost' | 'boost over' | 'boost ready';
/** Worlds the autopilot can land on, or float over where there is no ground: all but stars. */
export const LANDABLE: ReadonlySet<string> = new Set(BODIES.filter((b) => b.kind !== 'star').map((b) => b.id));
/** How near a world has to be for that, km above it. */
export const landReach = (b: BodyData): number => 1.17 * arrivalHeight(b);
/**
 * The landing autopilot, and nobody else, keeps the drive running down to this height, km: braking from orbit on the engines would take minutes,
 * in which nothing seems to happen. Over the giants it is where the ship floats, held by the drive.
 */
const lowOrbit = (b: BodyData): number => (bottomless(b) ? 8 : THICK[b.id] ?? 2);
/** Air so thick that the ship could only drift down through it, so the drive goes lower, km. */
const THICK: Record<string, number> = { venus: 0.1, titan: 0.3 };
/** Height from which the drive takes a climbing ship up, km. */
const CATCH = 0.3;
/** Highest crossing on the way to dry land, km. */
const CROSSING = 400;
/** Where a take-off ends, km. */
const climbTo = (b: BodyData): number => (HAS_AIR.has(b.id) ? arrivalHeight(b) : 0.06 * b.meanRadius);
/** Hardest touch and steepest tilt that still count as a landing, km/s and cosine. */
const SOFT = 0.008, UPRIGHT = Math.cos(Math.PI / 6);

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
  /** Raiders hold the drive down: it runs, but gets nowhere. */ snared = false;
  cruising = false;
  /** Cruise lever, 0 to 1, and present cruise speed in km/s. */
  lever = 1;
  cruiseSpeed = 0;
  pilot: Pilot = null;
  /** Where a pilot flying by hand is bound. The ship lines up and starts cruise, then keeps to the course while the controls are let go. */
  aim: string | null = null;
  /** The pilot has steered off that course on purpose. */ private free = false;
  private guided = false;
  private jump: Jump | null = null;
  private charging = 0;
  /** km/s while jumping. */ private jumpSpeed = 0;
  /** 0 to 1: how full the boost store is. It has to be full to start. */ boost = 0;
  boosting = false;
  /** 0 to 1: how much of the boost is felt now. */ surge = 0;
  /** Holding still over the ground on thrusters. */
  hovering = false;
  /** How far the pilot's eyes are above the ground when the ship stands on it, km. */
  stands = 0.004;
  /** Which way the ground faces, and the height of the eyes when the ship stands along it. */
  private footing(b: BodyData, up: V3, w: World): { faces: V3; high: number } { const faces = w.slope?.(b.id) ?? up; return { faces, high: this.stands / Math.max(0.5, dot(faces, up)) }; }
  /** Standing on the ground. */
  private stand: Stand | null = null;
  /** Body the ship stands on, if any. */
  get landed(): string | null { return this.stand?.id ?? null; }
  /** Held by the drive over a world without ground. */
  get floating(): boolean { return !!this.stand && bottomless(body(this.stand.id)); }
  /** Height of the feet above the ground on the last stretch of a landing by autopilot, km; null at any other time. */
  get settling(): number | null { return this.pilot?.stage === 'descend' && this.pilot.level ? Math.max(0, this.nearest.height - this.stands) : null; }
  private rocking = 0;
  /** The autopilot is landing or taking off. */
  get grounding(): boolean { const s = this.pilot?.stage; return s === 'lower' || s === 'descend' || s === 'climb'; }
  /** What the engines are doing now, 0 to 1. */
  out = { main: 0, side: 0, turn: 0 };
  /** Thrust felt by the pilot, km/s^2, ship axes. */
  felt: V3 = [0, 0, 0];
  /** What the pilot's thrusters do to the ship's motion, -1 to 1 right, up and ahead: without what only holds it up, and without the autopilot. */
  kick: V3 = [0, 0, 0];
  /** Thrust the engines have built up so far out of what the pilot asks for, -1 to 1. */
  private built: V3 = [0, 0, 0];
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
  get speed(): number { return this.jump ? this.jumpSpeed : this.cruising ? this.cruiseSpeed : len(this.velocity) * this.swift; }
  fromHome(w: World): V3 { return sub(this.place, w.states.get(this.home)!.position); }

  /** How many times faster than usual the ship goes. */
  private get swift(): number { return 1 + (BOOST - 1) * this.surge; }
  /** The jump drive and the landing autopilot set their own speeds, and a ship on the ground has none. */
  get canBoost(): boolean { return !this.jump && !this.grounding && !this.stand && !this.hull.lost; }
  /** Spends a full store on some seconds of speed. False if it is not full, or of no use now. */
  startBoost(): boolean {
    if (this.boost < 1 || this.boosting || !this.canBoost) return false;
    this.boosting = true; this.events.push({ kind: 'boost', value: 0 }); return true;
  }
  fillBoost(share: number): void {
    if (this.boosting || this.boost >= 1) return;
    this.boost = Math.min(1, this.boost + share); if (this.boost === 1) this.events.push({ kind: 'boost ready', value: 0 });
  }
  /** Whatever is left when a boost is cut short stays in the store. */
  private endBoost(): void { if (this.boosting) { this.boosting = false; this.events.push({ kind: 'boost over', value: 0 }); } }
  private runBoost(dt: number): void {
    if (!this.canBoost) { this.endBoost(); this.surge = 0; }
    if (this.boosting) { this.boost = Math.max(0, this.boost - dt / BOOST_TIME); if (this.boost < 1e-9) { this.boost = 0; this.endBoost(); } } else if (!this.stand) this.fillBoost(dt / BOOST_FILL);
    this.surge += (+this.boosting - this.surge) * (1 - Math.exp(-dt / BOOST_EASE)); if (!this.boosting && this.surge < 0.002) this.surge = 0;
  }

  /** Puts the ship on a circular orbit about `home`, heading as near to `towards` as it can. */
  circularise(w: World, towards: V3 = this.forward): void {
    const r = this.fromHome(w), d = len(r), up = mul(r, 1 / d);
    let flat = sub(towards, mul(up, dot(towards, up)));
    if (len(flat) < 0.2) flat = cross(w.states.get(this.home)!.axes.z, up); // nose up or down: go east
    if (len(flat) < 1e-6) flat = cross([1, 0, 0], up);
    const b = body(this.home); this.velocity = mul(unit(flat), b.kind === 'hole' ? holeOrbit(b.gm, d) : Math.sqrt(b.gm / d));
    this.drift = [0, 0, 0];
  }

  /** Sets the ship down somewhere new, on a circular orbit. */
  put(p: Position, w: World, towards?: V3): void {
    this.position = p; this.stand = null; this.cruising = false; this.pilot = this.aim = null; this.jump = null; this.spin = [0, 0, 0]; this.cruiseSpeed = 0; this.hovering = false; this.boost = this.surge = 0; this.boosting = false;
    this.hull.reset(); this.air = 0; this.drag = [0, 0, 0]; this.felt = [0, 0, 0]; this.kick = [0, 0, 0]; this.built = [0, 0, 0];
    this.survey(w, true);
    this.circularise(w, towards);
  }

  setCruise(on: boolean, w: World): boolean {
    if (on === this.cruising) return true;
    if (on) {
      if (this.nearest.height < cruiseFloor(this.nearest.body) && !this.grounding) { this.events.push({ kind: 'too low', value: cruiseFloor(this.nearest.body) }); return false; }
      this.cruiseSpeed = Math.max(0.05, len(this.velocity) * 0.2);
    } else {
      // Too low for an orbit, the drive leaves the ship at rest over the ground.
      if (this.nearest.height < 0.9 * cruiseFloor(this.nearest.body) && this.home === this.nearest.body.id) { this.velocity = cross(w.spin(this.home), this.fromHome(w)); this.drift = [0, 0, 0]; } else this.circularise(w);
      this.cruiseSpeed = 0; this.aim = null; this.endBoost();
    }
    this.cruising = on;
    this.hovering = false;
    this.events.push({ kind: on ? 'cruise on' : 'cruise off', value: 0 });
    return true;
  }

  /** Too low for cruise, over a world the autopilot can climb away from. */
  get mustClimb(): boolean { const b = this.nearest.body; return !this.cruising && !this.jump && !this.stand && this.nearest.height < cruiseFloor(b) && LANDABLE.has(b.id) && this.home === b.id; }
  /** Climbs clear of the world below first, then goes on to the target. */
  private climbFirst(target: string, auto: boolean): void { this.aim = null; this.pilot = { target: this.nearest.body.id, stage: 'climb', next: { target, auto } }; }

  /** Turns towards the target and starts cruise, after a climb if the ship is too low for it. False if it cannot. */
  lineUp(target: string): boolean {
    if (this.mustClimb) { this.climbFirst(target, false); return true; }
    const floor = cruiseFloor(this.nearest.body);
    if (!this.cruising && this.nearest.height < floor) { this.events.push({ kind: 'too low', value: floor }); return false; }
    this.pilot = null; this.aim = target; this.free = false; this.lever = 1; return true;
  }
  get liningUp(): boolean { return !!this.aim && !this.cruising; }
  /** Keeping to the course by itself, with the pilot's hands off. */
  get holding(): boolean { return !!this.aim && this.cruising && this.guided; }

  goTo(target: string): void { if (this.mustClimb) { this.climbFirst(target, true); return; } this.aim = null; this.pilot = { target, stage: 'align' }; }
  /** Starts an automatic landing on the world below. False if there is none to be had from here. */
  land(w: World): boolean {
    const b = this.nearest.body, low = this.nearest.height < lowOrbit(b) && !this.cruising && !bottomless(b) && len(sub(this.velocity, cross(w.spin(this.home), this.fromHome(w)))) < 0.15; // hovering near the ground already
    if (!LANDABLE.has(b.id) || this.home !== b.id || this.stand || this.jump || this.hull.lost) return false;
    this.aim = null; this.pilot = { target: b.id, stage: low ? 'descend' : 'lower' };
    return true;
  }
  /** Leaves the ground for a low orbit. */
  takeOff(): boolean {
    if (!this.stand) return false;
    this.pilot = { target: this.stand.id, stage: 'climb' }; this.leave(); return true;
  }
  private leave(): void { this.stand = null; this.drift = [0, 0, 0]; this.events.push({ kind: 'lift off', value: 0 }); }

  /** Lets go of the controls. In mid-jump the ship drops out where it is, between the stars, under cruise. */
  release(): void { this.pilot = null; if (this.jump) { this.jump = null; this.cruiseSpeed = CRUISE_TOP; this.events.push({ kind: 'jump over', value: 0 }); } }

  /** Inside the galaxy it wants to see: that takes a jump out of it. */
  private within(target: string, w: World): boolean { const t = body(target); return t.kind === 'galaxy' && len(w.to(target, this.position)) < 0.9 * (w.radius(t) + arrivalHeight(t)); }

  /** Why the ship cannot jump to `target` from here, or null if it can. */
  noJump(target: string, w: World): NoJump | null {
    const to = w.to(target, this.position);
    if (len(to) < Math.max(JUMP_MIN, 1.05 * jumpExit(body(target), w.radius(body(target)))) && !this.within(target, w)) return 'close';
    if (this.nearest.body.kind !== 'galaxy' && this.nearest.height < JUMP_CLEAR * this.nearest.body.meanRadius) return 'low';
    if (angle(this.course(target, w), to) > 1e-4) return 'blocked';
    return angle(this.forward, to) > NOSE_WITHIN ? 'nose' : null;
  }
  /** Starts charging the jump drive, if the way is clear. */
  jumpTo(target: string, w: World): NoJump | null {
    const no = this.noJump(target, w);
    if (!no) { this.aim = null; this.pilot = { target, stage: 'charge' }; this.charging = 0; this.events.push({ kind: 'charge', value: 0 }); }
    return no;
  }

  private leap(target: string, w: World): void {
    const t = body(target), R = w.radius(t), dir = unit(w.to(target, this.position)), centre = w.position(target);
    // End short of the target, on the near side, unless something there stands in the way.
    let exit = mul(t.id === 'milkyway' ? unit(sub(mul(MILKY_AXES.z, 1.6), dir)) : mul(dir, -1), jumpExit(t, R)); // our own galaxy is left upwards, or it would only be seen edge-on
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
    const own = body(this.home); let a = mul(r, own.kind === 'hole' ? -holePull(own.gm, d) / d : -own.gm / d ** 3);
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
    this.survey(w); this.runBoost(dt);
    if (this.stand && !this.rest(dt, warp, c, w)) return;
    let { turn, push } = c;
    if (this.pilot?.stage === 'charge') { this.charging += dt; if (this.charging >= CHARGE) this.leap(this.pilot.target, w); }
    this.guided = false;
    if (this.grounding) ({ turn, push } = this.ground(dt, c, w));
    else if (this.pilot) turn = this.steer(dt, turn, w); else if (this.aim) turn = this.hold(dt, turn, w);
    this.rotate(dt, turn);
    this.out.main = this.out.side = 0;
    this.felt = [0, 0, 0]; this.kick = [0, 0, 0]; this.drag = [0, 0, 0]; this.air = this.hull.entry = 0;
    if (this.jump || this.cruising || this.grounding) this.built = [0, 0, 0]; else push = this.spool(dt, warp, push);
    if (this.jump) { this.flyJump(dt, w); return; }
    if (this.cruising) this.cruise(dt, w);
    else {
      // A boost runs the ship ahead along its own path, so an orbit stays the same orbit. Low down, the ground it goes along with must not slide away meanwhile.
      this.fall(dt * this.swift, warp, push, w);
      if (this.surge && this.nearest.body.id === this.home && this.nearest.height < this.nearest.body.meanRadius * 0.02) this.position = move(this.position, mul(cross(w.spin(this.home), this.fromHome(w)), dt * (1 - this.swift)));
    }
    this.out.main = Math.max(this.out.main, this.surge);
    const h = body(this.home); this.hull.tide = h.kind === 'hole' ? tide(h.gm, len(this.fromHome(w))) : 0; // a free fall is not felt, but its unevenness is
    this.hull.load = len(add(this.felt, this.drag)) / 0.00980665 + this.hull.tide;
    this.meet(w);
    this.warm(dt, warp, w);
  }
  private warm(dt: number, warp: number, w: World): void { this.hull.update(dt, dt * warp, w.bodies.reduce((t, b) => (b.kind === 'star' ? t + starHeat(b, len(w.to(b.id, this.position))) : t), 0)); }

  /** The ground below has moved up by so many km, because its hills have only now been loaded. The ship keeps its height above it. */
  shift(id: string, up: number, w: World): void {
    if (this.home !== id || this.nearest.body.id !== id || this.nearest.height > 100) return;
    const r = this.fromHome(w), out = unit(r), b = body(id);
    this.position = move(this.position, mul(out, up));
    if (this.stand && !this.floating) { const { faces, high } = this.footing(b, out, w); this.stand = plant(id, mul(out, w.radius(b) + w.ground(id) + high), level(this.forward, this.axis(0, 1, 0), faces), w.states.get(id)!.axes, high); }
  }

  /** Stands on the ground and turns with it. True once the pilot pushes up and the ship leaves. */
  private rest(dt: number, warp: number, c: Controls, w: World): boolean {
    const s = this.stand!, { r, q } = standing(s, w.states.get(s.id)!.axes);
    this.position = at(add(w.states.get(s.id)!.position, r), this.position.anchor);
    this.velocity = cross(w.spin(s.id), r); this.nearest.height = s.high; // the ground below was looked up a moment ago, which is far off when time runs fast
    this.attitude.slerp(q, warp > 1 ? 1 : 1 - Math.exp(-dt * 3)); // settles onto its feet
    if (this.floating) { // rides the wind a little
      this.rocking += dt; const t = this.rocking, k = warp > 1 ? 0 : 1;
      this.position = move(this.position, mul(unit(r), 0.004 * k * Math.sin(t * 0.5))); this.attitude.multiply(new Quaternion(0.0006 * k * dt * 60 * Math.cos(t * 0.63), 0, 0.0009 * k * dt * 60 * Math.cos(t * 0.41), 1).normalize());
      if (c.push[1] > 0.2) this.takeOff();
      if (!this.stand) return true;
    }
    this.spin = [0, 0, 0]; this.out.main = this.out.side = this.out.turn = 0;
    this.felt = this.drag = this.wind = this.kick = this.built = [0, 0, 0]; this.hull.entry = this.hull.load = 0; this.hovering = false;
    if (c.push[1] > 0.2) { this.leave(); return true; }
    this.warm(dt, warp, w);
    return false;
  }

  /** The autopilot's hands between orbit and ground. Any firm input from the pilot takes over. */
  private ground(dt: number, c: Controls, w: World): Controls {
    const p = this.pilot!, b = body(p.target), leaving = p.stage === 'climb' && bottomless(b), hands = Math.max(...c.turn.map(Math.abs), ...c.push.map((v, i) => ((leaving && i === 1) || (p.next && i > 0) ? -v : Math.abs(v)))); // whoever climbs by pushing up or ahead may go on pushing
    if (hands > 0.35) { this.pilot = null; this.events.push({ kind: 'taken over', value: 0 }); return c; }
    if (this.home !== b.id || this.nearest.body.id !== b.id) { this.pilot = null; return c; }
    const r = this.fromHome(w), d = len(r), up = mul(r, 1 / d), v = this.velocity, rises = dot(v, up), still: V3 = [0, 0, 0];
    const o: Over = { up, slip: sub(v, cross(w.spin(b.id), r)), height: this.nearest.height - this.footing(b, up, w).high, hold: b.gm / d ** 2 - (dot(v, v) - rises ** 2) / d };
    const nose = (to: V3): V3 => { const [x, y, z] = this.inShip(to), n = Math.hypot(x, y); return this.turnTo(dt, x, y, Math.atan2(n, z), n || 1); };
    if (p.stage === 'lower') {
      // Dry land is looked for at once, as it can be far off; flat ground once it is near.
      if (p.site === undefined) p.site = w.dry?.(b.id) ?? null;
      if (!p.site && !p.looked && !bottomless(b) && this.nearest.height < 60) { p.looked = true; p.site = w.flat?.(b.id) ?? null; }
      const to = this.way(b, w);
      if (!this.cruising && !bottomless(b) && len(to) < 0.6) p.stage = 'descend';
      else if (!this.cruising && (this.nearest.height < cruiseFloor(b) || angle(this.forward, to) < 0.1)) this.setCruise(true, w);
      if (p.stage === 'lower') return { push: still, turn: len(to) > 1e-3 ? nose(to) : still };
    }
    if (p.stage === 'climb') {
      if (p.next && this.cruising && this.nearest.height > 1.3 * cruiseFloor(b)) { // clear: on to where the pilot wanted to go
        const { target, auto } = p.next; if (auto) this.goTo(target); else this.lineUp(target);
        return { push: still, turn: still };
      }
      if (!this.cruising && (bottomless(b) || (this.nearest.height > CATCH && angle(this.forward, up) < 0.1))) this.setCruise(true, w);
      return { push: this.jets(rise(o), true), turn: o.height > 0.03 || bottomless(b) ? nose(up) : still }; // clear of the ground before the nose comes up
    }
    p.level = levels(o, !!p.level);
    // With the speed gone there is time to look round for flat ground, once.
    if (p.level && !p.site && !p.looked) p.looked = true, p.site = w.flat?.(b.id) ?? null;
    let to: V3 = [0, 0, 0];
    if (p.site) { const { x, y, z } = w.states.get(b.id)!.axes, s = add(add(mul(x, p.site[0]), mul(y, p.site[1])), mul(z, p.site[2])); to = mul(sub(s, mul(up, dot(s, up))), d); }
    p.away = len(to);
    const want = sink(o, p.level, to), ahead = p.away > 0.1 ? to : this.forward; // the pilot gets to see where the ship is going
    return { push: this.jets(want, true), turn: this.turnInto(dt, p.level ? level(ahead, this.axis(0, 1, 0), up) : facing(want, up)) };
  }
  /** Where the drive takes a landing ship next: over the place to land first, then down. From the ship, km. */
  private way(b: BodyData, w: World): V3 {
    const p = this.pilot!, r = this.fromHome(w), d = len(r), up = mul(r, 1 / d), { x, y, z } = w.states.get(b.id)!.axes;
    const site = p.site ? add(add(mul(x, p.site[0]), mul(y, p.site[1])), mul(z, p.site[2])) : up, side = sub(site, mul(up, dot(site, up))), s = len(side), away = (p.away = s > 1e-9 ? angle(site, up) * d : 0);
    return add(s > 1e-9 ? mul(side, away / s) : [0, 0, 0], mul(up, lowOrbit(b) + (away > 2 ? Math.min(CROSSING, 0.3 * away) : 0) - this.nearest.height));
  }
  /** Thruster settings that give a push, as far as they can. Where the pull is strong, the engine also works through the lift nozzles in the belly. */
  private jets(a: V3, lift = false): V3 { const [x, y, z] = this.inShip(a), cut = (v: number, most = 1) => Math.max(-1, Math.min(most, v)); return [cut(x / SIDE), cut(y / SIDE, lift ? MAIN / SIDE : 1), cut(z / (z > 0 ? MAIN : SIDE))]; }

  private rotate(dt: number, turn: V3): void {
    const s = this.spin, next = [0, 1, 2].map((i) => {
      const a = TURN_ACCEL[i] * dt;
      if (!this.assist && !this.pilot && !this.guided) return Math.max(-1.6, Math.min(1.6, s[i] + turn[i] * a));
      const want = turn[i] * TURN_RATE[i];
      return s[i] + Math.max(-a, Math.min(a, want - s[i]));
    }) as unknown as V3;
    this.out.turn = Math.min(1, Math.max(...next.map((v, i) => Math.abs(v - s[i]) / (TURN_ACCEL[i] * dt))));
    if (this.out.turn < 0.02) this.out.turn = 0;
    this.spin = next;
    const h = dt / 2;
    this.attitude.multiply(new Quaternion(next[0] * h, next[1] * h, next[2] * h, 1).normalize()).normalize();
  }

  /** Engines do not jump to full thrust, nor stop dead. */
  private spool(dt: number, warp: number, push: V3): V3 {
    const k = warp > 1 ? 1 : 1 - Math.exp(-dt / SPOOL);
    return (this.built = this.built.map((b, i) => { const v = b + (push[i] - b) * k; return Math.abs(v - push[i]) < 0.01 ? push[i] : v; }) as unknown as V3);
  }

  private fall(dt: number, warp: number, push: V3, w: World): void {
    const limit = (v: number) => Math.max(-1, Math.min(1, v));
    const r0 = this.fromHome(w), near = this.nearest.body.id === this.home, groundV = near ? cross(w.spin(this.home), r0) : ([0, 0, 0] as V3);
    const slip = sub(this.velocity, groundV), g = this.gravity(r0, w), R = w.radius(body(this.home)) + (BREATH[this.home] ? w.airFrom?.(this.home) ?? w.ground(this.home) : 0); // on a flattened world air lies lower towards the poles
    // Close to the ground and slow, assist holds height and place; anywhere else gravity is left alone.
    const own = this.grounding, raise = own ? Math.max(-1, Math.min(MAIN / SIDE, push[1])) : limit(push[1]); // the autopilot weighs every push itself
    this.hovering = !own && this.assist && near && warp === 1 && this.nearest.height < R * 0.02 && len(slip) < (this.hovering ? 1.5 : 1.2) && !sunless(body(this.home));
    const f = limit(push[2]);
    let a = add(mul(this.axis(0, 0, -1), f * (f > 0 ? MAIN : SIDE)), add(mul(this.axis(1, 0, 0), limit(push[0]) * SIDE), mul(this.axis(0, 1, 0), raise * SIDE)));
    const idle = len(push) < 0.02;
    if (this.hovering) {
      let fix = mul(g, -1);
      if (idle) { const stop = mul(slip, -1 / Math.max(dt, 0.6)), s = len(stop); fix = add(fix, s > SIDE ? mul(stop, SIDE / s) : stop); }
      const n = len(fix); // the engines can only push so hard: heavy planets win
      a = add(a, n > MAIN ? mul(fix, MAIN / n) : fix);
      this.drift = [0, 0, 0];
    } else if (!own && this.assist && warp === 1) {
      const side = add(mul(this.axis(1, 0, 0), limit(push[0]) * SIDE), mul(this.axis(0, 1, 0), limit(push[1]) * SIDE));
      if (len(side) > 0) this.drift = add(this.drift, mul(side, dt));
      else if (len(this.drift) > 0) {
        const n = len(this.drift), use = Math.min(n, SIDE * dt), fix = mul(this.drift, -use / n / dt);
        a = add(a, fix); this.drift = n - use < 1e-9 ? [0, 0, 0] : mul(this.drift, 1 - use / n);
      }
    } else this.drift = [0, 0, 0];
    this.felt = this.inShip(a);
    if (!own) { const [x, y, z] = this.inShip(this.hovering ? add(a, g) : a); this.kick = [limit(x / SIDE), limit(y / SIDE), limit(z / (z > 0 ? MAIN : SIDE))]; }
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
    const { body: b, height } = this.nearest, own = this.grounding, floor = own ? (this.pilot!.stage === 'climb' ? CATCH : lowOrbit(b)) : cruiseFloor(b);
    /** A boost fades out close to a surface and to the destination, so that stopping there is as safe as without it. */
    const quick = (room: number) => 1 + (this.swift - 1) * Math.max(0, Math.min(1, room)), approach = (left: number, t: BodyData) => CRUISE_RATE * left * quick(left / arrivalHeight(t) / 4 - 0.25) + 0.004 * arrivalHeight(t);
    const wide = b.kind === 'galaxy'; // between the galaxies there is nothing to run into, and nowhere to get to at the usual speed
    let top = (wide ? CRUISE_RATE * Math.max(height, 0.1 * b.meanRadius) : Math.min(b.kind === 'hole' ? Infinity /* the largest are wider than the Solar System */ : CRUISE_TOP, CRUISE_RATE * Math.max(height, floor))) * quick((height - floor) / (0.25 * b.meanRadius)), want = Math.max(0.05, top * this.lever ** 2);
    /** Slow until the nose points the right way. */
    const aligned = (to: V3) => Math.max(0.02, dot(this.forward, unit(to))) ** 3;
    if (this.pilot?.stage === 'lower') {
      const to = this.way(b, w), left = len(to);
      if (left < 0.5) { if (bottomless(b)) this.float(b, w); else { this.pilot.stage = 'descend'; this.setCruise(false, w); } return; }
      want = Math.min(top, CRUISE_RATE * left + 0.1) * aligned(to);
    } else if (this.pilot?.stage === 'climb') {
      if (height > climbTo(b)) { this.pilot = null; this.setCruise(false, w); this.events.push({ kind: 'in orbit', value: height }); return; }
      want = top * aligned(this.fromHome(w));
    } else if (this.pilot) {
      const t = body(this.pilot.target), left = len(w.to(t.id, this.position)) - w.radius(t) - arrivalHeight(t);
      if (left < 0.01 * arrivalHeight(t) && !this.within(t.id, w)) { this.pilot = null; this.setCruise(false, w); this.events.push({ kind: 'arrived', value: 0 }); return; }
      want = this.pilot.stage === 'align' && body(this.home).kind === 'hole' ? 0.05 : Math.min(top, approach(Math.abs(left), t));
    } else if (this.holding) {
      const t = body(this.aim!), left = len(w.to(t.id, this.position)) - w.radius(t) - arrivalHeight(t);
      if (left < 0.01 * arrivalHeight(t) && !this.within(t.id, w)) { this.setCruise(false, w); this.events.push({ kind: 'arrived', value: 0 }); return; }
      want = Math.min(want, approach(Math.abs(left), t));
    }
    if (this.snared) want = Math.min(want, 1e-4 * height);
    if (this.pilot?.stage === 'travel' && !this.snared && !this.noJump(this.pilot.target, w)) this.jumpTo(this.pilot.target, w);
    // Heading for the surface, always leave room to stop; heading away, build up speed with weight.
    this.cruiseSpeed = Math.min(top * 1.02, this.cruiseSpeed + (want - this.cruiseSpeed) * (1 - Math.exp(-dt / (want > this.cruiseSpeed && !this.boosting ? 1.6 : 0.5))));
    this.position = move(this.position, mul(this.forward, this.cruiseSpeed * dt));
    if (own) this.position = move(this.position, mul(cross(w.spin(b.id), this.fromHome(w)), dt * Math.exp(-height / 500))); // low down the drive goes along with the turning ground, or the ship would chase its landing place in circles
    if (height < floor && !own && dot(this.forward, sub(this.place, w.states.get(b.id)!.position)) < 0) { this.pilot = null; this.setCruise(false, w); this.events.push({ kind: 'too low', value: floor }); }
  }

  /** Stays where it is over a world without ground, held by the drive and carried round with the clouds. */
  private float(b: BodyData, w: World): void {
    const r = this.fromHome(w), up = unit(r);
    this.stand = plant(b.id, r, level(this.forward, this.axis(0, 1, 0), up), w.states.get(b.id)!.axes, this.nearest.height); this.velocity = cross(w.spin(b.id), r);
    this.pilot = this.aim = null; this.cruising = this.hovering = false; this.cruiseSpeed = 0; this.rocking = 0; this.events.push({ kind: 'floating', value: this.nearest.height });
  }

  /** Direction to fly for the target, going round anything in the way. */
  course(target: string, w: World): V3 {
    const to = w.to(target, this.position), d = len(to), dir = mul(to, 1 / d);
    for (const b of w.bodies) {
      if (b.id === target || b.kind === 'galaxy') continue;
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
    if (p.stage === 'align' && !this.cruising && body(this.home).kind === 'hole') this.setCruise(true, w); // an orbit here can take seconds: the drive holds the ship still while it turns
    if (p.stage === 'align' && off < 0.02 && len(this.spin) < 0.05) {
      if (this.cruising || this.setCruise(true, w)) { p.stage = 'travel'; this.lever = 1; } else { this.pilot = null; return turn; }
    }
    return this.turnTo(dt, x, y, off, n);
  }

  /** Lines up for cruise, then keeps the course while the controls are let go. */
  private hold(dt: number, turn: V3, w: World): V3 {
    const [x, y, z] = this.inShip(this.course(this.aim!, w)), n = Math.hypot(x, y), off = Math.atan2(n, z), hands = Math.max(...turn.map(Math.abs));
    if (!this.cruising) {
      if (hands > 0.35) { this.aim = null; this.events.push({ kind: 'taken over', value: 1 }); return turn; }
      if (off < 0.04 && len(this.spin) < 0.08 && !this.setCruise(true, w)) { this.aim = null; return turn; }
    } else {
      if (hands > 0.05) { this.free = true; return turn; }
      if (this.free && off > 0.35) return turn;
      this.free = false;
    }
    this.guided = true;
    return this.turnTo(dt, x, y, off, n || 1);
  }

  /** Stick movement that brings the ship into an attitude, roll and all. */
  private turnInto(dt: number, to: Quaternion): V3 {
    const q = this.attitude.clone().invert().multiply(to), s = Math.hypot(q.x, q.y, q.z), a = s > 1e-9 ? (2 * Math.atan2(s, Math.abs(q.w)) * (q.w < 0 ? -1 : 1)) / s : 0;
    return [q.x, q.y, q.z].map((e, i) => this.swing(dt, e * a, i)) as unknown as V3;
  }
  private swing(dt: number, err: number, i: number): number { return Math.max(-1, Math.min(1, (Math.sign(err) * Math.min(Math.sqrt(1.1 * TURN_ACCEL[i] * Math.abs(err)), Math.abs(err) / Math.max(0.25, 2 * dt))) / TURN_RATE[i])); }
  /** Stick movement that brings the nose onto a mark `off` radians away: as fast as still allows stopping on it. */
  private turnTo(dt: number, x: number, y: number, off: number, n: number): V3 {
    return [this.swing(dt, (off * y) / n, 0), this.swing(dt, (-off * x) / n, 1), 0];
  }

  /** Solid ground stops the ship, gently or not. Where there is none, going under is the end. */
  private meet(w: World): void {
    const b = this.nearest.body, c = w.states.get(b.id)!.position, d = sub(this.place, c), r = len(d), up = mul(d, 1 / r), { faces, high } = this.footing(b, up, w), floor = w.radius(b) + w.ground(b.id) + high;
    if (r >= floor || b.kind === 'galaxy') return;
    if (bottomless(b)) { this.hull.hurt(1, b.kind === 'star' ? 'heat' : b.kind === 'hole' ? 'hole' : 'deep'); return; }
    this.position = at(add(c, mul(up, floor)), this.position.anchor);
    if (this.cruising) this.setCruise(false, w);
    const groundV = cross(w.spin(b.id), d), slip = sub(this.velocity, groundV), into = -dot(slip, up);
    // Upright, gentle and not sliding: the ship stands.
    if (into >= 0 && into < SOFT && len(add(slip, mul(up, into))) < 0.005 && dot(this.axis(0, 1, 0), up) > UPRIGHT && this.home === b.id) {
      const q = level(this.forward, this.axis(0, 1, 0), faces); // leans with the ground
      this.stand = plant(b.id, mul(up, floor), q, w.states.get(b.id)!.axes, high); this.velocity = groundV; this.pilot = this.aim = null; this.hovering = false;
      this.events.push({ kind: 'landed', value: into }); return;
    }
    if (into > 0.002) { this.events.push({ kind: 'contact', value: into }); }
    this.hull.knock(into + 0.3 * len(add(slip, mul(up, into))));
    this.velocity = add(groundV, mul(sub(slip, mul(up, Math.min(0, dot(slip, up)))), 0.9));
  }

  /** Seconds until the ship would meet the ground at its present sinking speed. */
  timeToGround(w: World): number {
    const b = this.nearest.body, d = sub(this.place, w.states.get(b.id)!.position), up = unit(d); if (b.kind === 'galaxy') return Infinity;
    const v = this.cruising ? mul(this.forward, this.cruiseSpeed) : b.id === this.home ? this.velocity : sub(this.velocity, sub(w.velocity(b.id), w.velocity(this.home)));
    const sink = -dot(v, up);
    return sink > 1e-4 ? this.nearest.height / sink : Infinity;
  }

  /** Angle between the nose and a body, radians. */
  offNose(id: string, w: World): number { return angle(this.forward, w.to(id, this.position)); }
}
