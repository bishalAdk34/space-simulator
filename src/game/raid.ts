import { OPENS, SHUTS } from './portal';

/** Everything here is in metres and in the ship's own axes: x right, y up, z back. The ship flies towards -z. */
export interface Rock { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; shape: number; turn: number; rate: number; ax: number; ay: number; /** Will it hit if the ship stays put? */ threat: boolean; /** Shots it can still take. */ life: number }
export interface Alien { x: number; y: number; z: number; age: number; seat: number; wait: number; leaving: boolean; roll: number; vx: number; vy: number; life: number; /** 1 just after being hit. */ hurt: number; /** Fights on until it is destroyed, in a battle. */ post?: boolean; /** How many times the usual size: the mothership. */ big?: number; /** A small fast fighter, or a heavy ship with rows of guns. Otherwise a raider. */ kind?: 'dart' | 'gun'; /** A dart's dive: first it falls back, then it comes straight at the ship. */ dive?: 'back' | 'in'; /** Speed towards the ship, m/s. */ vz?: number; /** Seconds to the next dive. */ rest?: number }
/** How many times the usual size it is. */
export const girth = (a: Alien): number => a.big ?? (a.kind === 'gun' ? 2.2 : a.kind === 'dart' ? 0.6 : 1);
/** A ship that flies along and fights at the player's side. */
export interface Wing { x: number; y: number; z: number; vx: number; vy: number; roll: number; /** Its place beside the player. */ slot: readonly [number, number, number]; /** 1 to 0. */ life: number; wait: number; burst: number; aim: Alien | null; shot: { age: number; side: number; count: number }; /** Hit too hard: it breaks off for home. */ out: boolean; /** Gone from sight. */ away: boolean; age: number }
/** A hole in space that raiders come out of. */
export interface Gate { x: number; y: number; z: number; size: number; age: number; /** Seconds since it began to close, or -1. */ shut: number; /** When the last of them is through. */ until: number }
export interface Bolt { x: number; y: number; z: number; vx: number; vy: number; vz: number; /** Meant for a wingman, not for the player. */ at?: Wing }
/** The ship's own shots. */
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; /** Fired by a wingman. */ mate?: boolean }
export interface Burst { x: number; y: number; z: number; vz: number; /** 0 to 1; below 0 it has yet to go off. */ age: number; size: number; /** A raider blowing up, rather than a hit or a broken rock. */ blast?: boolean }
export interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; shape: number; turn: number; age: number; /** A torn piece of a raider, not of a rock. */ wreck: boolean }
/** What a trip has brought so far. */
export interface Tally { score: number; raiders: number; rocks: number; dodged: number }
export const POINTS = { raider: 100, rock: 20, dodge: 5 };
export type RaidEvent = 'shot' | 'raider down' | /** Brought down by a wingman. */ 'mate down' | /** A wingman is driven off. */ 'wing out' | 'rock down' | 'start' | 'rock' | 'bolt' | /** Something struck, but did no harm: too soon after the last hit, or with the drive off, when nobody can dodge. */ 'knock' | /** The same, of an alien shot. */ 'tap' | 'near' | 'aliens' | 'gone' | 'fire' | /** A dart comes straight at the ship. */ 'dive';

/** How far the ship can slide from the middle of its lane, and how it moves there. */
export const LANE = { x: 30, y: 20 };
export const PUSH = 120, TOP = 34; // m/s^2 and m/s
/** Slowing down with the controls let go, m/s^2: gentler, so the ship drifts on. How fast thrusters ease off near the wanted speed, per second, and how long they take to answer, seconds. */
const COAST = 75, EASE = 7, ANSWER = 0.06;
/** Before the edge of the lane the ship starts to brake once stopping there takes the first of these, and does nothing else from the second on, m/s^2. */
const EDGE = [50, 80] as const;
export const SHIP_SIZE = 1.9;
export const FAR = 1500;
export const DAMAGE = { rock: 0.2, bolt: 0.1 };
export type Level = 'easy' | 'normal' | 'hard';
interface Rules { /** Time between rocks. */ gap: number; /** Share of rocks thrown at the ship. */ aimed: number; speed: number; /** Share of the full damage. */ damage: number; /** Seconds nothing can hit again after a hit. */ rest: number; raiders: [number, number]; raiderLife: number; /** Time between their shots. */ wait: number; /** How far the guns swing by themselves, radians. */ swing: number }
export const LEVELS: Record<Level, Rules> = {
  easy: { gap: 2.6, aimed: 0.28, speed: 0.75, damage: 0.4, rest: 1.6, raiders: [1, 2], raiderLife: 4, wait: 1.8, swing: 0.22 },
  normal: { gap: 1.6, aimed: 0.34, speed: 0.9, damage: 0.7, rest: 1.1, raiders: [2, 2], raiderLife: 6, wait: 1.3, swing: 0.16 },
  hard: { gap: 1, aimed: 0.4, speed: 1, damage: 1, rest: 0.7, raiders: [2, 3], raiderLife: 8, wait: 1, swing: 0.12 },
};
/** Hull won back for each raider brought down. */
export const REPAIR = 0.1;
/** Share of the boost store filled by each raider brought down. */
export const RECHARGE = 0.25;
const GRACE = 2.5, FIRST_ALIENS = 13, ALIEN_GAP = 24, ALIEN_STAY = 13, HOLD = 115, BOLT_SPEED = 150;
const SHOT_SPEED = 430, SHOT_GAP = 0.11, SHOT_LIFE = 2, GUN_HEAT = 0.045, GUN_COOL = 0.4;
/** The guns reach this far aside for a target the pilot has picked, radians. */
const PICKED_SWING = 0.5;
const REACH = 650;
/** Where a portal opens: high ahead, metres. */
const GATE = { y: 95, z: -470 };
/** In a battle they shoot this much more often. */
const HASTE = 0.72;
/** How often raiders of a battle send a second bolt to where the ship is going, so that steady flight one way is not enough. */
const LEADS: Record<Level, number> = { easy: 0.4, normal: 0.6, hard: 0.7 };
/** Places of the wingmen: to the sides and a little ahead, where they are seen from the seat and out of the line of fire. */
const SLOTS: readonly (readonly [number, number, number])[] = [[-20, 3.5, -30], [21, -2, -34], [-34, -4, -48], [36, 5, -52], [-48, 7, -66]];
/** A wingman's burst: shots, time between them, and how far they stray at the target, metres. */
const BURST = 4, BURST_GAP = 0.2, STRAY = { x: 26, y: 12 };
/** Share of a wingman lost to one bolt, at full damage. */
const WING_HARM = 0.16;
/** The mothership: size, life in raiders, and how far off it stays. */
export const MOTHER = { size: 7, life: 16, hold: 300 };
/** Life of a heavy ship and of a dart, in raiders. */
const HEAVY = 3, LIGHT = 0.5;
/** A dart's dive: speed, how far it falls back first, how close it has to pass to hit, metres, and seconds between dives. */
const DIVE = { speed: 165, from: -430, hits: 4.2, rest: [6, 10] } as const;
/** Where the shots of a heavy ship's row pass the ship, metres aside. There is room between them. */
const ROW = [-20, -10, 0, 10, 20];

export interface Hold { /** On the way somewhere. */ travelling: boolean; /** Far enough from both ends for trouble. */ open: boolean; /** Fighting off waves, on the spot or on the way. */ battle?: boolean; /** A mission sends the raiders, so none come by chance. */ planned?: boolean }

/** Asteroids and alien raiders met on the way. Knows nothing of pictures or sound. */
export class Raid {
  x = 0; y = 0; vx = 0; vy = 0; /** What the thrusters give now, m/s^2. */ ax = 0; ay = 0;
  gates: Gate[] = []; /** Wingmen driven off in this battle. */ driven = 0;
  rocks: Rock[] = []; aliens: Alien[] = []; bolts: Bolt[] = [];
  /** Mouth of the gun on the right, metres; the other mirrors it. */ gun: readonly [number, number, number] = [1.15, -0.55, -1.5];
  /** The latest shot: seconds since, from which side, and how many there have been. */ shot = { age: 9, side: 1, count: 0 };
  /** Those who fly along. */ wings: Wing[] = [];
  shots: Shot[] = []; bursts: Burst[] = []; bits: Bit[] = [];
  tally: Tally = { score: 0, raiders: 0, rocks: 0, dodged: 0 };
  /** 0 to 1. At 1 the guns stop until they have cooled. */ heat = 0; hot = false;
  /** What the guns point at. */ lock: Rock | Alien | null = null;
  armed = false;
  level: Level = 'easy';
  /** Target the pilot chose; the guns stay on it while it can be reached. */ picked: Rock | Alien | null = null;
  private nextShot = 0; private left = false;
  /** Seconds of this trip. */ time = 0;
  /** 0 to 1: how much of the travelling look is on. */ power = 0;
  /** Metres flown through the dust, for drawing it. */ flow = 0;
  /** 1 just after a hit, falling to 0. */ flash = 0;
  readonly events: RaidEvent[] = [];
  private nextRock = 0; private nextAliens = FIRST_ALIENS; private safe = 0;

  constructor(private readonly rnd: () => number = Math.random) {}

  reset(): void { this.x = this.y = this.vx = this.vy = this.ax = this.ay = this.time = this.nextRock = this.safe = this.flash = 0; this.nextAliens = FIRST_ALIENS; this.gates = []; this.rocks = []; this.aliens = []; this.bolts = []; this.shots = []; this.bursts = []; this.bits = []; this.power = this.heat = 0; this.hot = false; this.lock = this.picked = null; }
  private span(a: number, b: number): number { return a + (b - a) * this.rnd(); }

  /** `steer` is -1 to 1 right and up. `trouble` false gives the travelling look with nothing to dodge. */
  update(dt: number, steer: { x: number; y: number }, hold: Hold, trouble = true, fire = false): void {
    const battle = !!hold.battle, on = hold.travelling || battle;
    this.shot.age += dt; this.armed = trouble && on;
    this.power += ((hold.travelling ? 1 : 0) - this.power) * (1 - Math.exp(-dt * (hold.travelling ? 1.1 : 2)));
    if (!hold.travelling && this.power < 0.002) this.power = 0;
    this.flow += dt * 190 * (0.25 + 0.75 * this.power);
    this.flash = Math.max(0, this.flash - dt * 2.2); this.safe = Math.max(0, this.safe - dt);
    if (!hold.travelling) { if (this.time > 0) { this.time = 0; this.nextRock = 0; this.nextAliens = FIRST_ALIENS; } } else {
      if (this.time === 0 && trouble) { this.tally = { score: 0, raiders: 0, rocks: 0, dodged: 0 }; this.events.push('start'); }
      this.time += dt;
    }
    this.slide(dt, on && trouble ? steer : { x: 0, y: 0 }, on);
    if (hold.travelling && hold.open && trouble && this.time > GRACE) this.spawn(dt, !!hold.planned);
    this.gates = this.gates.filter((g) => { g.age += dt; if (g.shut < 0 && g.age > g.until) g.shut = 0; return g.shut < 0 || (g.shut += dt) < SHUTS; });
    this.flyRocks(dt); this.flyAliens(dt, hold.open && trouble && hold.travelling, battle); this.flyBolts(dt); this.flyWings(dt, trouble && on);
    this.guns(dt, fire && on && trouble); this.flyShots(dt);
  }

  /** Ships that fly along from now on. */
  join(n: number): void { this.driven = 0; this.wings = SLOTS.slice(0, n).map((_, i) => this.fresh(i)); }
  private fresh(i: number): Wing { const slot = SLOTS[i]; return { x: slot[0] * 3, y: slot[1], z: 60, vx: 0, vy: 0, roll: 0, slot, life: 1, wait: 1 + i * 0.6, burst: 0, aim: null, shot: { age: 9, side: 1, count: 0 }, out: false, away: false, age: i * 2.1 }; }
  /** Help arrives: up to `n` fresh ships, first in the places of those driven off. The others are patched up. Returns how many came. */
  relieve(n: number): number {
    let came = 0; this.wings = this.wings.map((w, i) => (w.out && came < n ? (came++, this.fresh(i)) : w)); for (const w of this.wings) if (!w.out) w.life = 1;
    while (came < n && this.wings.length < SLOTS.length) { this.wings.push(this.fresh(this.wings.length)); came++; } return came;
  }
  /** Opens a portal that stays for as long as `n` raiders need, and says when the first can come. */
  private tear(n: number, gap: number, size: number, z = GATE.z): Gate { const g = { x: this.x + this.span(-60, 60), y: this.y + GATE.y, z, size, age: 0, shut: -1, until: OPENS + n * gap + 0.8 }; this.gates.push(g); return g; }
  /** A wave of a battle: raiders that stay until they are destroyed, with their mothership or without. */
  send(n: number, mother = false, darts = 0, guns = 0): void {
    const life = LEVELS[this.level].raiderLife;
    const g = n ? this.tear(n, 0.5, 46) : null;
    if (g) for (let i = 0; i < n; i++) { const seat = i - (n - 1) / 2; this.aliens.push({ x: g.x, y: g.y, z: g.z, age: -OPENS - i * 0.5, seat, wait: 2.6 + i * 0.5, leaving: false, roll: 0, vx: 0, vy: 0, life, hurt: 0, post: true }); }
    const more = darts + guns, h = more ? this.tear(more, 0.5, guns ? 90 : 46) : null;
    if (h) for (let i = 0; i < more; i++) { const dart = i < darts, seat = dart ? i - (darts - 1) / 2 : i - darts - (guns - 1) / 2; this.aliens.push({ x: h.x, y: h.y, z: h.z, age: -OPENS - i * 0.5, seat, wait: 2.6 + i * 0.5, leaving: false, roll: 0, vx: 0, vy: 0, life: Math.ceil(life * (dart ? LIGHT : HEAVY)), hurt: 0, post: true, kind: dart ? 'dart' : 'gun', rest: dart ? 4 + i * 2.5 : undefined }); }
    if (mother) { const m = this.tear(4, 1, 190, -900); this.aliens.push({ x: m.x, y: m.y, z: m.z, age: -OPENS, seat: 0, wait: 4, leaving: false, roll: 0, vx: 0, vy: 0, life: life * MOTHER.life, hurt: 0, post: true, big: MOTHER.size }); }
  }

  private slide(dt: number, s: { x: number; y: number }, on: boolean): void {
    // The ship has weight: thrusters change its speed, and take a moment to answer. It drifts on when let go, and brakes before the edge.
    const axis = (p: number, v: number, a: number, want: number, lim: number): [number, number, number] => {
      const goal = on ? want * TOP : Math.max(-TOP, Math.min(TOP, -p * 1.6)), most = want || !on ? PUSH : COAST, way = Math.sign(v || goal);
      let ask = Math.max(-most, Math.min(most, (goal - v) * EASE));
      const need = v ** 2 / 2 / Math.max(0.02, lim - way * p - way * v * ANSWER), k = Math.max(0, Math.min(1, (need - EDGE[0]) / (EDGE[1] - EDGE[0])));
      if (way * ask > -need) ask += (-way * Math.min(PUSH, need) - ask) * k;
      a += (ask - a) * (1 - Math.exp(-dt / ANSWER)); v += a * dt;
      p += v * dt; if (Math.abs(p) > lim) { p = Math.sign(p) * lim; v = a = 0; } return [p, v, a];
    };
    [this.x, this.vx, this.ax] = axis(this.x, this.vx, this.ax, s.x, LANE.x); [this.y, this.vy, this.ay] = axis(this.y, this.vy, this.ay, s.y, LANE.y);
  }

  private spawn(dt: number, planned: boolean): void {
    const hard = Math.min(1, this.time / 60), rules = LEVELS[this.level];
    if ((this.nextRock -= dt) <= 0) {
      this.nextRock = this.span(0.32, 0.75) * (1 - 0.35 * hard) * rules.gap;
      const aimed = this.rnd() < rules.aimed + 0.15 * hard * rules.aimed / 0.4, size = aimed ? this.span(3, 6.5) : this.span(2, 12), speed = this.span(150, 200 + 50 * hard) * rules.speed, t = FAR / speed;
      // An aimed rock crosses the place where the ship is now; the rest fill the space around.
      const a = this.span(0, 2 * Math.PI), d = Math.sqrt(this.rnd()) * 150 + size + 6, tx = aimed ? this.x + this.span(-3, 3) : Math.cos(a) * d, ty = aimed ? this.y + this.span(-3, 3) : Math.sin(a) * d * 0.7, vx = this.span(-7, 7), vy = this.span(-5, 5);
      this.rocks.push({ x: tx - vx * t, y: ty - vy * t, z: -FAR, vx, vy, vz: speed, size, shape: Math.floor(this.rnd() * 4), turn: this.span(0, 6), rate: this.span(-0.9, 0.9), ax: this.span(-1, 1), ay: this.span(-1, 1), threat: false, life: Math.ceil(size / 1.6) });
    }
    if (!planned && (this.nextAliens -= dt) <= 0 && !this.aliens.length) {
      this.nextAliens = ALIEN_GAP;
      const n = rules.raiders[hard > 0.6 ? 1 : 0];
      const g = this.tear(n, 0.6, 46); for (let i = 0; i < n; i++) this.aliens.push({ x: g.x, y: g.y, z: g.z, age: -OPENS - i * 0.6, seat: i - (n - 1) / 2, wait: 2.6 + i * 0.7, leaving: false, roll: 0, vx: 0, vy: 0, life: rules.raiderLife, hurt: 0 });
      this.events.push('aliens');
    }
  }

  private hit(kind: 'rock' | 'bolt'): void { if (this.safe > 0 || !this.armed) { this.flash = Math.max(this.flash, 0.4); this.events.push(kind === 'rock' ? 'knock' : 'tap'); return; } this.safe = LEVELS[this.level].rest; this.flash = 1; this.events.push(kind); }
  /** Where along this frame something passed the ship, checked on the way so that nothing fast slips through. */
  private miss(o: { x: number; y: number; z: number; vx: number; vy: number; vz: number }): number {
    const back = o.z / o.vz;
    return Math.hypot(o.x - o.vx * back - this.x, o.y - o.vy * back - this.y);
  }

  private dodge(): void { if (!this.armed) return; this.tally.dodged++; this.tally.score += POINTS.dodge; }

  /** Where to shoot so that shot and target meet. */
  private lead(o: { x: number; y: number; z: number; vx: number; vy: number }, vz: number): { x: number; y: number; z: number } { const t = -o.z / (SHOT_SPEED + vz); return { x: o.x + o.vx * t, y: o.y + o.vy * t, z: -t * SHOT_SPEED }; }
  private off(p: { x: number; y: number; z: number }): number { return Math.atan2(Math.hypot(p.x - this.x, p.y - this.y), -p.z); }

  /** Everything the guns could be turned on, raiders first, then rocks about to hit, then other rocks, each from the middle out. */
  private targets(): (Rock | Alien)[] {
    const near = <T extends Rock | Alien>(all: T[]): T[] => all.filter((o) => this.inReach(o)).sort((a, b) => this.off(a) - this.off(b));
    const raiders = near(this.aliens); if (raiders.length > 1) return raiders; // rocks can be dodged, so raiders have the guns to themselves
    return [...raiders, ...near(this.rocks.filter((k) => k.threat)), ...near(this.rocks.filter((k) => !k.threat))];
  }
  private inReach(o: Rock | Alien): boolean { return ('size' in o ? this.rocks.includes(o) : this.aliens.includes(o) && o.age > 0) && o.z > -REACH && o.z < -20 && this.off(o) < PICKED_SWING; }
  /** Moves the guns on to the next target. False if there is nothing to shoot at. */
  next(): boolean { const all = this.targets(); if (!all.length) return false; this.picked = all[(this.lock ? all.indexOf(this.lock) + 1 : 0) % all.length]; return true; }

  private guns(dt: number, fire: boolean): void {
    // Raiders come first, then rocks about to hit; of those, whatever is nearest to dead ahead.
    if (this.picked && !this.inReach(this.picked)) this.picked = null;
    this.lock = this.picked; let best = LEVELS[this.level].swing;
    if (!this.lock) for (const a of this.aliens) if (a.age > 0 && a.z > -REACH) { const d = this.off(this.lead(a, a.vz ?? 0)); if (d < best) { best = d; this.lock = a; } }
    if (!this.lock) for (const k of this.rocks) if (k.z > -REACH && k.z < -20) { const d = this.off(this.lead(k, k.vz)) + (k.threat ? 0 : 0.06); if (d < best) { best = d; this.lock = k; } }
    this.heat = Math.max(0, this.heat - dt * GUN_COOL); if (this.heat < 0.3) this.hot = false;
    this.nextShot = Math.max(0, this.nextShot - dt);
    if (!fire || this.hot || this.nextShot > 0) return;
    this.nextShot = SHOT_GAP; this.left = !this.left; this.heat += GUN_HEAT + SHOT_GAP * GUN_COOL; if (this.heat >= 1) this.hot = true;
    const side = this.left ? -1 : 1, x = this.x + side * this.gun[0], y = this.y + this.gun[1], z = this.gun[2], to = this.lock ? this.lead(this.lock, this.lock.vz ?? 0) : { x: this.x, y: this.y, z: -260 }, t = (z - to.z) / SHOT_SPEED;
    this.shots.push({ x, y, z, vx: (to.x - x) / t + this.span(-1.5, 1.5), vy: (to.y - y) / t + this.span(-1.5, 1.5), vz: -SHOT_SPEED, age: 0 }); this.events.push('shot'); this.shot = { age: 0, side, count: this.shot.count + 1 };
  }

  private flyShots(dt: number): void {
    /** Distance sideways when shot and target were level during this frame, or null if they were not. */
    const meet = (s: Shot, o: { x: number; y: number; z: number; vx: number; vy: number }, vz: number, deep: number): [number, number] | null => {
      const now = s.z - o.z - deep, before = now - (s.vz - vz) * dt; if (before < 0 || now > 0) return null;
      const back = now / (s.vz - vz); return [s.x - s.vx * back - (o.x - o.vx * back), s.y - s.vy * back - (o.y - o.vy * back)];
    };
    this.shots = this.shots.filter((s) => {
      s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      for (const a of this.aliens) {
        const b = girth(a), m = a.age > 0 ? meet(s, a, a.vz ?? 0, 3 * b) : null; if (!m || (m[0] / 10 / b) ** 2 + (m[1] / 4 / b) ** 2 > 1) continue;
        a.life--; a.hurt = 1; this.bursts.push({ x: s.x, y: s.y, z: a.z + 4 * b, vz: 0, age: 0, size: 1.6 * Math.sqrt(b) });
        if (a.life <= 0) { this.explode(a); this.aliens.splice(this.aliens.indexOf(a), 1); if (s.mate) this.events.push('mate down'); else { this.tally.raiders++; this.tally.score += POINTS.raider * (a.big ? 5 : a.kind === 'gun' ? 2 : 1); this.events.push('raider down'); } if (!this.aliens.length) this.nextAliens = Math.min(this.nextAliens, 9); }
        return false;
      }
      for (const k of this.rocks) {
        const m = meet(s, k, k.vz, 0); if (!m || Math.hypot(...m) > k.size) continue;
        this.bursts.push({ x: s.x, y: s.y, z: k.z + k.size * 0.8, vz: k.vz, age: 0, size: 1.1 });
        if (--k.life <= 0) { this.smash(k.x, k.y, k.z, k.vz, k.size * 1.3, 9); this.rocks.splice(this.rocks.indexOf(k), 1); if (!s.mate) { this.tally.rocks++; this.tally.score += POINTS.rock; } this.events.push('rock down'); }
        return false;
      }
      return s.age < SHOT_LIFE;
    });
    this.bursts = this.bursts.filter((b) => { b.age += dt * (b.blast ? 0.6 : b.size > 3 ? 1.2 : 5); b.z += b.vz * dt; return b.age < 1 && b.z < 0; });
    this.bits = this.bits.filter((b) => { b.age += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += dt * 4; return b.age < (b.wreck ? 2 : 5) && b.z < 30; });
  }
  /** A raider goes up: one great blast, then smaller ones as what is left of it burns. The wreck drops back towards the ship. */
  private explode(a: Alien): void {
    const b = girth(a); this.smash(a.x, a.y, a.z, 25, 13 * b, 24, true);
    this.bursts.push({ x: a.x, y: a.y, z: a.z, vz: 25, age: 0, size: 42 * b, blast: true });
    for (let i = 1; i <= 5; i++) { const t = i * 2.4 + a.age, d = (4 + i * 1.8) * b; this.bursts.push({ x: a.x + Math.cos(t) * d, y: a.y + Math.sin(t) * d * 0.7, z: a.z + 2, vz: 25, age: -0.13 * i * Math.sqrt(b), size: (9 - i) * b, blast: b > 1 }); }
  }
  /** Breaks something up. The pieces are too small to harm. */
  private smash(x: number, y: number, z: number, vz: number, size: number, n: number, wreck = false): void {
    this.bursts.push({ x, y, z, vz, age: 0, size });
    for (let i = 0; i < n; i++) { const a = this.span(0, 6.283), v = this.span(6, 26); this.bits.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: vz + this.span(20, 70) * (wreck ? 0.3 : 1), size: size * this.span(0.04, 0.13), shape: Math.floor(this.rnd() * 4), turn: a, age: 0, wreck }); }
  }

  /** A rock breaks on the hull, and its splinters fly off ahead and to the sides. */
  private shatter(r: Rock): void {
    for (let i = 0; i < 10; i++) { const a = this.span(0, 6.283), v = this.span(5, 22); this.bits.push({ x: this.x + Math.cos(a) * 2.5, y: this.y + Math.sin(a) * 2, z: -5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: -this.span(6, 30), size: r.size * this.span(0.03, 0.09), shape: r.shape, turn: a, age: 0, wreck: false }); }
  }

  private flyRocks(dt: number): void {
    this.rocks = this.rocks.filter((r) => {
      const before = r.z; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.turn += r.rate * dt;
      const t = -r.z / r.vz; r.threat = this.armed && t > 0 && t < 4 && Math.hypot(r.x + r.vx * t - this.x, r.y + r.vy * t - this.y) < r.size + SHIP_SIZE + 0.8;
      if (before < 0 && r.z >= 0) { const d = this.miss(r) - r.size * 0.92 - SHIP_SIZE; if (d < 0) { this.hit('rock'); this.shatter(r); return false; } if (d < 12) { this.dodge(); this.events.push('near'); } }
      return r.z < 60;
    });
  }

  /** Wingmen keep their places, weave when shot at, and fire bursts at whatever raider is nearest to their line. */
  private flyWings(dt: number, fight: boolean): void {
    for (const w of this.wings) {
      if (w.away) continue;
      w.age += dt; w.shot.age += dt; const ox = w.x, oy = w.y, side = Math.sign(w.slot[0]);
      if (w.out) { w.vx += side * 26 * dt; w.x += w.vx * dt; w.y -= 9 * dt; w.z += 34 * dt; w.aim = null; if (w.z > 160) w.away = true; }
      else {
        const foes = fight ? this.aliens.filter((a) => a.age > 0 && !a.leaving && a.z > -REACH) : [], wild = foes.length ? 1 : 0.25, k = 1 - Math.exp(-dt * 2.4);
        w.x += (this.x * 0.9 + w.slot[0] + Math.sin(w.age * 0.9) * 5 * wild - w.x) * k; w.y += (this.y * 0.9 + w.slot[1] + Math.sin(w.age * 1.3 + 1) * 3 * wild - w.y) * k; w.z += (w.slot[2] - w.z) * k;
        if (dt > 0) { w.vx = (w.x - ox) / dt; w.vy = (w.y - oy) / dt; }
        w.aim = foes.reduce<Alien | null>((a, b) => (!a || Math.abs(b.x - w.x) < Math.abs(a.x - w.x) ? b : a), null);
        if ((w.wait -= dt) <= 0 && w.aim) {
          if (!w.burst) w.burst = BURST; w.wait = --w.burst ? BURST_GAP : this.span(2, 3.4);
          const a = w.aim, t = (w.z - a.z) / SHOT_SPEED; w.shot = { age: 0, side: -w.shot.side, count: w.shot.count + 1 };
          const x = w.x + w.shot.side * this.gun[0], y = w.y + this.gun[1]; this.shots.push({ x, y, z: w.z, vx: (a.x + a.vx * t + this.span(-STRAY.x, STRAY.x) - x) / t, vy: (a.y + a.vy * t + this.span(-STRAY.y, STRAY.y) - y) / t, vz: -SHOT_SPEED, age: 0, mate: true });
        }
      }
      if (dt > 0) w.roll += (Math.max(-0.9, Math.min(0.9, -w.vx * 0.05)) - w.roll) * (1 - Math.exp(-dt * 4));
    }
  }
  private strike(w: Wing): void {
    if (w.out) return;
    this.bursts.push({ x: w.x, y: w.y, z: w.z - 3, vz: 0, age: 0, size: 2.4 }); w.life = Math.max(0, w.life - WING_HARM * LEVELS[this.level].damage);
    if (!w.life) { w.out = true; this.driven++; this.smash(w.x, w.y, w.z - 2, 0, 4, 6, true); this.events.push('wing out'); }
  }

  private flyAliens(dt: number, stay: boolean, battle: boolean): void {
    this.aliens = this.aliens.filter((a) => {
      a.age += dt; a.hurt = Math.max(0, a.hurt - dt * 6); if (a.age < 0) return true;
      if (!a.leaving && (a.post ? !battle : a.age > ALIEN_STAY || !stay)) a.leaving = true;
      if (a.leaving) { a.z -= (60 + (a.age) * 14) * dt; a.y += 70 * dt; a.x += Math.sign(a.seat || 1) * 50 * dt; a.roll += (Math.sign(a.seat || 1) * -0.7 - a.roll) * dt * 2; const gone = a.z < -1100; if (gone && this.aliens.length === 1) this.events.push('gone'); return !gone; }
      if (a.dive) return this.plunge(a, dt);
      if (a.kind === 'dart' && (a.rest! -= dt) <= 0 && !this.aliens.some((o) => o.dive)) { a.dive = 'back'; a.rest = this.span(DIVE.rest[0], DIVE.rest[1]); }
      // They hold ahead, weaving, and follow the ship loosely.
      // In a battle there are more of them, so they stand closer and in two rows, and leave the player to pick a side.
      const near = a.post ? 0.3 : 0.7, row = a.post && Math.round(a.seat + 20) % 2 ? 15 : 0, heavy = a.kind === 'gun', dart = a.kind === 'dart', wx = a.big ? Math.sin(a.age * 0.3) * 22 : heavy ? a.seat * 58 + Math.sin(a.age * 0.4) * 14 : dart ? this.x * 0.3 + a.seat * 26 + Math.sin(a.age * 1.9 + a.seat * 2) * 20 : this.x * near + a.seat * (a.post ? 23 : 34) + Math.sin(a.age * 1.1 + a.seat * 2) * (a.post ? 11 : 16), wy = a.big ? 34 : heavy ? 26 + Math.sin(a.age * 0.6) * 5 : dart ? this.y * 0.3 - 8 + Math.sin(a.age * 2.3 + a.seat) * 9 : this.y * near + (a.post ? 3 : 9) + row + Math.sin(a.age * 1.7 + a.seat) * 8, k = 1 - Math.exp(-dt * (a.big || heavy ? 0.7 : dart ? 2.6 : 1.7)), ox = a.x, oy = a.y;
      a.x += (wx - a.x) * k; a.y += (wy - a.y) * k; a.z += ((a.big ? -MOTHER.hold : heavy ? -230 : -HOLD - Math.abs(a.seat) * 18) - a.z) * (1 - Math.exp(-dt * (a.big ? 0.7 : 1.5)));
      a.vx = (a.x - ox) / Math.max(dt, 1e-6); a.vy = (a.y - oy) / Math.max(dt, 1e-6);
      a.roll += (Math.max(-0.8, Math.min(0.8, -(a.x - ox) / dt * 0.02)) - a.roll) * (1 - Math.exp(-dt * 4));
      if ((a.wait -= dt) <= 0) {
        a.wait = this.span(1.1, 1.9) * LEVELS[this.level].wait * (a.post ? HASTE : 1);
        if (heavy) { // a row across or down, with gaps to slip through
          const t = -a.z / BOLT_SPEED, down = this.rnd() < 0.4; a.wait *= 1.9;
          for (const o of ROW) this.bolts.push({ x: a.x, y: a.y, z: a.z, vx: (this.x + (down ? 0 : o) - a.x) / t, vy: (this.y + (down ? o * 0.8 : 0) - a.y) / t, vz: BOLT_SPEED }); this.events.push('fire'); return true;
        }
        const mates = this.wings.filter((w) => !w.out), many = a.big ? 3 : 1;
        for (let i = 1; i < many; i++) { const t = -a.z / BOLT_SPEED, off = i === 1 ? -9 : 9; this.bolts.push({ x: a.x + off * 3, y: a.y - 4, z: a.z, vx: (this.x + off - a.x - off * 3) / t, vy: (this.y - a.y + 4) / t, vz: BOLT_SPEED }); }
        if (mates.length && this.rnd() < 0.5) { const w = mates[Math.floor(this.rnd() * mates.length)], t = (w.z - a.z) / BOLT_SPEED; this.bolts.push({ x: a.x, y: a.y, z: a.z, vx: (w.x - a.x) / t, vy: (w.y - a.y) / t, vz: BOLT_SPEED, at: w }); this.events.push('fire'); return true; }
        const t = -a.z / BOLT_SPEED; // aimed at where the ship is, not where it will be: keep moving and it misses
        if (a.post && this.rnd() < LEADS[this.level]) { const k = t * this.span(0.7, 1.1), hold = (p: number, m: number) => Math.max(-m, Math.min(m, p)); this.bolts.push({ x: a.x, y: a.y, z: a.z, vx: (hold(this.x + this.vx * k, LANE.x) - a.x) / t, vy: (hold(this.y + this.vy * k, LANE.y) - a.y) / t, vz: BOLT_SPEED }); }
        this.bolts.push({ x: a.x, y: a.y, z: a.z, vx: (this.x - a.x) / t, vy: (this.y - a.y) / t, vz: BOLT_SPEED }); this.events.push('fire');
      }
      return true;
    });
  }

  /** A dart's dive. It aims once, at where the ship is then, so moving aside is enough; or it can be shot on the way in. */
  private plunge(a: Alien, dt: number): boolean {
    if (a.dive === 'back') {
      a.z -= 260 * dt; a.vx = a.vy = 0; a.vz = -260; a.roll *= 1 - Math.min(1, dt * 4); if (a.z > DIVE.from) return true;
      const t = -a.z / DIVE.speed; a.dive = 'in'; a.vz = DIVE.speed; a.vx = (this.x - a.x) / t; a.vy = (this.y - a.y) / t; this.events.push('dive'); return true;
    }
    const before = a.z; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz! * dt; a.roll += dt * 5;
    if (before < 0 && a.z >= 0) { const d = this.miss({ ...a, vz: a.vz! }) - DIVE.hits; if (d < 0) { this.hit('rock'); this.explode({ ...a, z: -9 }); return false; } if (d < 12) { this.dodge(); this.events.push('near'); } }
    if (a.z < 50) return true;
    a.dive = undefined; a.vz = a.vx = a.vy = a.roll = 0; a.z = -700; a.y = this.y + 60; return true; // round again, and back in front
  }

  private flyBolts(dt: number): void {
    this.bolts = this.bolts.filter((b) => {
      const before = b.z; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.at && before < b.at.z && b.z >= b.at.z) { const back = (b.z - b.at.z) / b.vz; if (Math.hypot(b.x - b.vx * back - b.at.x, b.y - b.vy * back - b.at.y) < SHIP_SIZE + 0.9) { this.strike(b.at); return false; } b.at = undefined; }
      if (before < 0 && b.z >= 0) { const d = this.miss(b) - SHIP_SIZE - 0.3; if (d < 0) { this.hit('bolt'); return false; } this.dodge(); }
      return b.z < 40;
    });
  }
}
