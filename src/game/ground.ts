import { OPENS, SHUTS } from './portal';
import type { Level } from './raid';
import { type Duel, type Point, Sky } from './sky';

/** The battle in the streets of Kraken Station. Metres on level ground: x to the right, y up, z towards the landing field. Knows nothing of pictures or sound. */
export type Kind = 'folk' | 'guard' | 'foe';
export interface Walker {
  kind: Kind; x: number; y: number; z: number; vy: number; /** Faces (-sin, -cos). */ yaw: number; /** Metres a second. */ pace: number; /** Metres walked, for the legs. */ went: number;
  life: number; /** 1 just after being hit. */ hurt: number; /** Seconds since falling; 0 while on their feet. */ down: number; wait: number; burst: number; aim: Spot | null; goal: Spot | null; /** Their own number from 0 to 1. */ own: number;
  /** An animal the invaders brought: it has no gun, but it is fast and bites. */ beast?: boolean; /** Seconds since its latest bite began, and whom that is meant for. */ bite?: number; prey?: Spot; /** One of the soldiers who came when the hero called: their place beside the hero. */ squad?: number;
}
export interface Spot { x: number; z: number }
export interface Shot { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; /** Fired by an invader. */ foe: boolean; mine: boolean; /** Hits it counts for. */ power?: number }
export interface Blast { x: number; y: number; z: number; age: number; size: number }
/** A hole torn in the air that invaders and their beasts come out of. `y` is its middle. */
export interface Portal { x: number; y: number; z: number; age: number; /** How many are still to come through. */ load: number; let: number; /** How many of the load are beasts; they come first. */ beasts: number; /** Rockets it can take. */ life: number; /** 1 just after being hit. */ hurt: number; /** Seconds since it began to close, or -1. */ shut: number }
/** A craft of Titan's own that sets down soldiers. */
export interface Drop { x: number; y: number; z: number; age: number; load: number; let: number }
/** A bomb on its way down from the raiders overhead, and where it will land. */
export interface Bomb extends Spot { age: number }
/** What a rocket can hunt: a craft that sets down invaders, or the raider of a duel overhead. */
export type Craft = Portal | Duel;
export interface Rocket extends Point { /** Its way, of length 1. */ dx: number; dy: number; dz: number; speed: number; age: number; /** What it hunts, and where that was a moment ago. */ to: Craft | null; was: Point | null; puff: number }
export type Weapon = 'rifle' | 'rocket';
export interface Moves { /** To the right and ahead, -1 to 1. */ x: number; ahead: number; run: boolean; jump: boolean; fire: boolean; /** Looking through the scope. */ scope: boolean }
export type GroundEvent = 'shot' | 'zap' | 'hurt' | 'foe down' | 'folk lost' | 'wave' | 'clear' | 'bomb' | 'won' | 'dead' | 'fallen' | 'step' | 'jump' | 'touch' | 'snipe' | 'launch' | 'locked' | 'craft down' | 'burst' | 'bang' | 'snarl' | /** A portal opens. */ 'tear' | /** A rocket strikes one. */ 'crack' | /** One is destroyed. */ 'portal down' | /** Soldiers are on their way, and set down. */ 'call' | 'troops' | /** A bomb is coming down on the hero. */ 'falling' | /** Invaders are at the door of the shelter. */ 'breach';

/** Houses: x, z and radius. The first is the shelter, whose door faces +z. */
export const HOUSES: readonly (readonly [number, number, number])[] = [[0, 0, 13], [-30, 20, 8], [31, 17, 7], [-41, -10, 9.5], [38, -17, 9], [-19, -35, 8], [16, -38, 7], [-52, 32, 6], [54, 36, 6.5], [-4, -62, 9], [-62, -42, 7], [60, -50, 7.5], [-24, 52, 5.5], [27, 50, 5]];
export const DOOR: Spot = { x: 0, z: 14.5 };
/** Where the ship comes down. */
export const FIELD: Spot = { x: 0, z: 92 };
const POSTS: readonly Spot[] = [{ x: -8, z: 22 }, { x: 9, z: 23 }, { x: -20, z: 6 }, { x: 21, z: 2 }, { x: -12, z: 38 }, { x: 14, z: 39 }];
/** Where portals open. */
const TEARS: readonly Spot[] = [{ x: -42, z: 58 }, { x: 45, z: 62 }, { x: -72, z: 6 }, { x: 74, z: 2 }, { x: 36, z: -66 }, { x: -40, z: -70 }];

interface Rules { waves: readonly number[]; life: number; /** Share of the hero lost to one bolt. */ bolt: number; /** Seconds between their bursts. */ wait: number; /** How far the rifle finds its own aim, radians. */ swing: number; /** Share of the station lost with each of its people. */ loss: number; /** Beasts out of every portal, besides the invaders. */ beasts: number; /** Hits a beast can take. */ hide: number; /** Rockets it takes to destroy a portal. */ gate: number; /** How far their shots stray, radians, and how fast they fly, metres a second. */ stray: number; swift: number; /** Share of the station lost each second to one invader at the door of the shelter. */ breach: number; /** Share of the hero lost to a bomb close by. */ bomb: number; /** How often soldiers can be called. */ calls: number }
export const RULES: Record<Level, Rules> = {
  easy: { waves: [6, 9, 11, 14], life: 3, bolt: 0.07, wait: 2.3, swing: 0.1, loss: 0.008, beasts: 3, hide: 6, gate: 2, stray: 0.05, swift: 36, breach: 0.0012, bomb: 0.35, calls: 3 },
  normal: { waves: [8, 11, 14, 17], life: 4, bolt: 0.08, wait: 2.1, swing: 0.07, loss: 0.006, beasts: 3, hide: 7, gate: 3, stray: 0.042, swift: 40, breach: 0.0014, bomb: 0.4, calls: 3 },
  hard: { waves: [7, 10, 13, 16], life: 5, bolt: 0.075, wait: 1.9, swing: 0.045, loss: 0.006, beasts: 4, hide: 8, gate: 3, stray: 0.035, swift: 44, breach: 0.0016, bomb: 0.5, calls: 3 },
};
/** Titan pulls a seventh as hard as Earth. */
export const PULL = 1.35;
const WALK = 3.6, RUN = 7, CREEP = 1.9, LEAP = 2.5, RIFLE = 0.12, SNIPE = 0.38, FAST = 120, SIGHT = 34, CROWD = 16, THROUGH = 5, FALL = 5, HEAL = 0.09;
/** Rockets: seconds to load the next one and to lock on, how far off the middle and how far away a craft can be, metres a second, how close is a hit, and how far a burst reaches on the ground. */
const RELOAD = 3, LOCK = 0.6, CONE = 0.17, RANGE = 420, LAUNCH = 40, SWIFT = 150, PUSH = 130, HIT = 8, LIVES = 6, REACH = 7;
/** Soldiers who come with every call, what each can take, seconds until more can be called, and seconds between their bursts. */
export const SQUAD = { size: 6, life: 12, rest: 25, wait: 1.5 };
/** Seconds between two of them stepping out of a portal. */
const STEP = 1.1;
/** Bombs: seconds from the first sight of one to the ground, how far it reaches, metres, and seconds between them with every raider still overhead. */
export const BOMB = { falls: 2.1, reach: 6.5, gap: 6 };
/** How near the door of the shelter does harm. */
const DOORSTEP = 9;
/** The middle of a portal, metres up, and how near a rocket must come. */
export const GATE = { high: 3.2, reach: 4 };
/** A beast's bite: seconds it lasts, when the jaws close, from how far it starts and how far it reaches, metres, shots it counts for, and how many bolts for the hero. */
export const BITE = { lasts: 1.35, shuts: 0.35, from: 2.4, reach: 2.9, harm: 2, bolts: 1.2 };
/** A beast at a run, metres a second: faster than anyone walks, a little slower than the hero can run. */
const CHASE = 5.8;
/** The far edge of the fighting. */
const EDGE = 150;
/** Metres from one step to the next: longer the faster they go. */
export const stride = (pace: number): number => 0.55 + 0.21 * pace;
/** The height of the eyes, metres. */
const EYES = 1.62;
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Ground {
  /** watch: the battle is still in the air. land: the invaders are down, and the hero is not yet. */
  stage: 'watch' | 'land' | 'fight' | 'won' | 'lost' = 'watch';
  walkers: Walker[] = []; shots: Shot[] = []; blasts: Blast[] = []; portals: Portal[] = []; drops: Drop[] = []; bombs: Bomb[] = [];
  readonly events: GroundEvent[] = [];
  /** The one the player is on foot. */
  readonly hero = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, /** Metres a second to the right and ahead. */ side: 0, ahead: 0, went: 0, life: 1, hurt: 0, /** The way to whoever hit last, as x and z go. */ from: 0, /** Walking, for the legs: goes up by one with every step. */ phase: 0, /** 0 to 1: how far the eye is at the scope. */ scope: 0, /** 1 just after coming down from a jump. */ touch: 0, /** Seconds since the last shot. */ shot: 9, weapon: 'rifle' as Weapon, /** 0 to 1: how far the next rocket is loaded, and how far the launcher has locked on. */ load: 1, hold: 0, calm: 9, out: false };
  /** Where the ship stands, once it does. */ ship: Spot | null = null;
  colony = 1; wave = 0; kills = 0; saved = 0; lost = 0;
  /** What the rifle points at. */ lock: Walker | null = null;
  readonly sky = new Sky(); rockets: Rocket[] = []; /** What rockets leave behind them. */ smoke: (Point & { age: number })[] = [];
  /** What the launcher points at. */ target: Craft | null = null; /** Craft brought down by the player, portals destroyed, and how many invaders the last one still held back. */ downed = 0; closed = 0; aboard = 0; /** Calls for soldiers that are left, and seconds until the next can be made. */ calls: number; rest = 0; private breached = 0; private pulled = false;
  /** Where the camera takes the hero to be: a moment behind, so that it glides. */ private readonly seen = { x: 0, y: 0, z: 0, back: 3.7 };
  private lull = 3; private bomb = 2; private aimed: number = BOMB.gap; private next = 0; private started = false; private sent = 0;

  constructor(readonly level: Level, private readonly rnd: () => number = Math.random) {
    this.calls = RULES[level].calls;
    for (const p of POSTS) this.add('guard', p.x, p.z).goal = p;
    for (let i = 0; i < CROWD; i++) { const w = this.villager(); const k = rnd() * 0.7; w.x += (DOOR.x - w.x) * k; w.z += (DOOR.z - w.z) * k; }
  }

  get waves(): number { return RULES[this.level].waves.length; }
  get left(): number { return this.walkers.filter((w) => w.kind === 'foe' && !w.down).length + this.portals.reduce((n, d) => n + d.load, 0); }
  /** The battle in the air is over: those who came with it are gone, and the real landing begins. */
  land(colony: number): void { this.stage = 'land'; this.colony = colony; this.walkers = this.walkers.filter((w) => w.kind !== 'foe'); this.portals = []; this.bombs = []; this.lull = 3; }
  /** The hero asks for soldiers. False if nobody can come now. */
  call(): boolean {
    const h = this.hero; if (this.stage !== 'fight' || !h.out || h.life <= 0 || !this.calls || this.rest > 0) return false;
    this.calls--; this.rest = SQUAD.rest; const at = { x: h.x + Math.sin(h.yaw) * 9, z: h.z + Math.cos(h.yaw) * 9 }; this.clear(at, 5); this.drops.push({ ...at, y: 200, age: 0, load: SQUAD.size, let: 0 }); this.events.push('call'); return true;
  }
  /** Soldiers still on their feet. */ get troops(): number { return this.walkers.filter((w) => w.squad !== undefined && !w.down).length; }
  /** The hero climbs out, on the side of the ship that faces the station. */
  leave(ship: Spot): void {
    const h = this.hero, l = Math.hypot(ship.x, ship.z) || 1; this.ship = ship; h.x = ship.x - (ship.x / l) * 7; h.z = ship.z - (ship.z / l) * 7; h.y = h.vy = h.pitch = h.side = h.ahead = 0; h.yaw = Math.atan2(h.x, h.z); h.out = true;
    h.scope = h.touch = h.phase = 0; Object.assign(this.seen, { x: h.x, y: 0, z: h.z, back: 3.7 });
    if (this.stage === 'land') this.stage = 'fight';
  }
  /** Which side the hero was last hit from: radians clockwise from straight ahead. */
  get struckFrom(): number { return turn(this.hero.yaw - this.hero.from + Math.PI); }
  /** Near enough to the ship to climb back in. */
  get beside(): boolean { const h = this.hero, s = this.ship; return h.out && !!s && Math.hypot(h.x - s.x, h.z - s.z) < 10; }

  private add(kind: Kind, x: number, z: number, y = 0): Walker {
    const w: Walker = { kind, x, y, z, vy: 0, yaw: Math.atan2(-x, -z) + Math.PI, pace: 0, went: this.rnd() * 9, life: kind === 'foe' ? RULES[this.level].life : kind === 'guard' ? 8 : 2, hurt: 0, down: 0, wait: 0.5 + this.rnd() * 2, burst: 0, aim: null, goal: null, own: this.rnd() };
    this.walkers.push(w); return w;
  }
  private villager(): Walker { const [x, z, r] = HOUSES[1 + Math.floor(this.rnd() * (HOUSES.length - 1))], l = Math.hypot(x, z - DOOR.z), w = this.add('folk', x - (x / l) * (r + 1), z - ((z - DOOR.z) / l) * (r + 1)); w.goal = DOOR; return w; }
  private send(n: number): void {
    const { beasts, gate } = RULES[this.level], many = Math.ceil(n / THROUGH);
    for (let i = 0; i < many; i++) { const s = TEARS[this.next++ % TEARS.length], load = Math.floor(n / many) + +(i < n % many); this.portals.push({ ...s, y: GATE.high, age: -i * 1.5, load: load + beasts, let: 0, beasts, life: gate, hurt: 0, shut: -1 }); }
  }

  update(dt: number, m: Moves): void {
    if (dt <= 0) return;
    for (const b of this.blasts) b.age += dt; this.blasts = this.blasts.filter((b) => b.age < 1.6);
    this.sky.update(dt, (p, size) => { this.blasts.push({ ...p, age: 0, size }); this.events.push('bang'); }); this.flyRockets(dt);
    this.rest = Math.max(0, this.rest - dt); this.flyPortals(dt); this.flyDrops(dt); this.fall(dt); this.walk(dt); if (this.hero.out) this.move(dt, m); this.flyShots(dt);
    if (this.stage === 'won' || this.stage === 'lost') return;
    if (this.walkers.filter((w) => w.kind === 'folk' && !w.down).length < CROWD && this.rnd() < dt * 2.5) this.villager();
    if (this.stage !== 'fight' && this.walkers.filter((w) => w.kind === 'guard' && !w.down).length < POSTS.length && this.rnd() < dt) { const p = POSTS.find((q) => !this.walkers.some((w) => w.goal === q && !w.down))!; this.add('guard', DOOR.x, DOOR.z).goal = p; }
    if ((this.bomb -= dt) < 0) { // the fighters overhead let something fall
      this.bomb = 3 + this.rnd() * 4; const a = this.rnd() * 6.283, d = 25 + this.rnd() * 60, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.hypot(x - this.hero.x, z - this.hero.z) > 14 || !this.hero.out) { this.blasts.push({ x, y: 1, z, age: 0, size: 9 }); this.events.push('bomb'); }
    }
    if (this.stage === 'watch' || this.stage === 'land') { if (!this.left && (this.lull -= dt) < 0) { this.lull = 4; this.send(6); } return; } // a skirmish for as long as nobody is there to help
    if (!this.started) { this.started = true; this.walkers = this.walkers.filter((w) => w.kind !== 'foe' || !w.down); this.lull = 2; }
    if (this.hero.life <= 0) { this.stage = 'lost'; this.events.push('dead'); return; }
    const near = this.walkers.filter((w) => w.kind === 'foe' && !w.down && Math.hypot(w.x - DOOR.x, w.z - DOOR.z) < DOORSTEP).length; this.breached -= dt;
    if (near) { this.colony = Math.max(0, this.colony - near * RULES[this.level].breach * dt); if (this.breached < 0) { this.breached = 16; this.events.push('breach'); } }
    if (this.colony <= 0) { this.stage = 'lost'; this.events.push('fallen'); return; }
    if (this.left) return;
    if (this.wave && this.lull === 4) this.events.push(this.wave === this.waves ? 'won' : 'clear');
    if (this.wave === this.waves) { this.stage = 'won'; return; }
    if ((this.lull -= dt) < 0) { this.lull = 4; this.send(RULES[this.level].waves[this.wave++]); this.events.push('wave'); }
  }

  private flyPortals(dt: number): void {
    this.portals = this.portals.filter((p) => {
      const was = p.age; p.age += dt; p.hurt = Math.max(0, p.hurt - dt * 2); if (was <= 0 && p.age > 0) this.events.push('tear');
      if (p.shut >= 0) return (p.shut += dt) < SHUTS; if (p.age < OPENS) return true;
      if (!p.load) { p.shut = 0; return true; } if ((p.let -= dt) > 0) return true;
      p.let = STEP; p.load--; const l = Math.hypot(p.x, p.z), w = this.add('foe', p.x - (p.x / l) * 0.6 + (this.rnd() - 0.5) * 1.2, p.z - (p.z / l) * 0.6 + (this.rnd() - 0.5) * 1.2); w.yaw = Math.atan2(p.x, p.z);
      if (p.beasts) { p.beasts--; w.beast = true; w.life = RULES[this.level].hide; } return true;
    });
  }
  /** Raiders overhead aim bombs at the hero: the fewer of them are left, the fewer bombs. */
  private fall(dt: number): void {
    const h = this.hero; this.bombs = this.bombs.filter((b) => {
      if ((b.age += dt) < BOMB.falls) return true; this.blasts.push({ x: b.x, y: 1, z: b.z, age: 0, size: 9 }); this.events.push('bomb');
      const near = (o: Point) => Math.max(0, 1 - Math.hypot(o.x - b.x, o.y, o.z - b.z) / BOMB.reach);
      if (h.out && h.life > 0 && near(h)) { h.life = Math.max(0, h.life - RULES[this.level].bomb * Math.min(1, near(h) * 1.6)); h.hurt = 1; h.calm = 0; h.from = Math.atan2(b.x - h.x, b.z - h.z); this.events.push('hurt'); }
      for (const w of this.walkers) if (!w.down && w.kind !== 'folk' && near(w)) { w.life -= 7 * near(w); w.hurt = 1; if (w.life <= 0) this.fell(w, false); } return false;
    });
    if (this.stage !== 'fight' || !this.wave || !h.out || h.life <= 0) return; const raiders = this.sky.duels.filter((d) => this.sky.raider(d)).length; if (!raiders || (this.aimed -= dt * raiders / this.sky.duels.length) > 0) return;
    this.aimed = BOMB.gap * (0.7 + this.rnd() * 0.6); const s = Math.sin(h.yaw), c = Math.cos(h.yaw), k = BOMB.falls * this.rnd() * 0.8; this.bombs.push({ x: h.x + (c * h.side - s * h.ahead) * k + (this.rnd() - 0.5) * 3, z: h.z + (-s * h.side - c * h.ahead) * k + (this.rnd() - 0.5) * 3, age: 0 }); this.events.push('falling');
  }
  /** Titan's own craft come down beside the hero, let the soldiers jump, and leave. */
  private flyDrops(dt: number): void {
    this.drops = this.drops.filter((d) => {
      d.age += dt; const t = Math.max(0, d.age);
      if (d.load) { d.y = 7 + 190 * Math.max(0, 1 - t / FALL) ** 2; if (t > FALL && (d.let -= dt) < 0) { d.let = 0.3; if (--d.load === SQUAD.size - 1) this.events.push('troops'); const w = this.add('guard', d.x + (this.rnd() - 0.5) * 6, d.z + (this.rnd() - 0.5) * 6, 4.5); w.squad = this.sent++; w.life = SQUAD.life; w.vy = -2.5; } return true; }
      d.y += dt * (6 + (d.y - 7) * 1.4); return d.y < 260;
    });
  }

  /** Keeps clear of houses, the ship and the edge. */
  private clear(o: Spot, own: number): void {
    for (const [x, z, r] of HOUSES) this.push(o, x, z, r + own); if (this.ship) this.push(o, this.ship.x, this.ship.z, 4.5 + own);
    const d = Math.hypot(o.x, o.z); if (d > EDGE) { o.x *= EDGE / d; o.z *= EDGE / d; }
  }
  private push(o: Spot, x: number, z: number, r: number): void { const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz); if (d < r) { const k = r / (d || 1e-3); o.x = x + (dx || 1e-3) * k; o.z = z + dz * k; } }
  /** The way to go: straight on, bent round any house ahead. */
  private way(w: Spot, to: Spot): [number, number] {
    let x = to.x - w.x, z = to.z - w.z; const l = Math.hypot(x, z) || 1; x /= l; z /= l;
    for (const [hx, hz, r] of HOUSES) {
      const cx = hx - w.x, cz = hz - w.z, d = Math.hypot(cx, cz), along = cx * x + cz * z; if (along < 0 || along - r > l || d > r + 7) continue;
      const side = cx * z - cz * x > 0 ? 1 : -1; if (Math.abs(cx * z - cz * x) > r + 1.5) continue; const k = Math.min(3, 4 / Math.max(0.6, d - r)); x += (cz / d) * -side * k; z += (cx / d) * side * k; const n = Math.hypot(x, z) || 1; x /= n; z /= n;
    }
    return [x, z];
  }
  /** Is there a house between two places? */
  private hidden(a: Spot, b: Spot): boolean { const x = b.x - a.x, z = b.z - a.z, l2 = x * x + z * z || 1; return HOUSES.some(([hx, hz, r]) => { const k = Math.max(0, Math.min(1, ((hx - a.x) * x + (hz - a.z) * z) / l2)); return Math.hypot(a.x + x * k - hx, a.z + z * k - hz) < r; }); }

  private walk(dt: number): void {
    const up = this.walkers.filter((w) => !w.down), foes = up.filter((w) => w.kind === 'foe'), h = this.hero;
    for (const w of up) {
      w.hurt = Math.max(0, w.hurt - dt * 5); w.wait -= dt;
      if (w.y > 0) { w.vy -= PULL * dt; w.y = Math.max(0, w.y + w.vy * dt); w.pace = 0; if ((w.kind === 'foe' || w.squad !== undefined) && w.y > 0) continue; }
      const near = (all: readonly Spot[], most: number): Spot | null => { let best: Spot | null = null, d = most; for (const o of all) { const k = Math.hypot(o.x - w.x, o.z - w.z); if (k < d) { d = k; best = o; } } return best; };
      let to = w.goal, want = 0;
      if (w.kind === 'folk') {
        want = 4.2 + w.own * 1.6; const f = near(foes, 9); if (f) to = { x: w.x * 2 - f.x + (DOOR.x - w.x) * 0.3, z: w.z * 2 - f.z + (DOOR.z - w.z) * 0.3 };
        if (Math.hypot(w.x - DOOR.x, w.z - DOOR.z) < 2) { w.life = 0; w.down = 99; this.saved++; continue; } // safe inside
      } else {
        const all: readonly Spot[] = w.kind === 'guard' ? foes : [...up.filter((o) => o.kind !== 'foe'), ...(h.out && h.life > 0 ? [h] : [])], close = w.kind === 'foe' && all.includes(h) && Math.hypot(h.x - w.x, h.z - w.z) < 24 + w.own * 20 && w.own > 0.35 ? h : near(all, SIGHT + 12), seen = close && !this.hidden(w, close) ? close : null; w.aim = seen && Math.hypot(seen.x - w.x, seen.z - w.z) < SIGHT ? seen : null;
        if (w.beast) { to = close ?? DOOR; want = this.hunt(w, dt, close); }
        else if (w.kind === 'foe') { to = close ?? DOOR; const d = Math.hypot(to.x - w.x, to.z - w.z); want = w.aim && d < 11 + w.own * 12 ? 0 : 2.6 + w.own; }
        else if (w.squad !== undefined && h.out) { // spread out on both sides of the hero, a little ahead, out of the line of sight
          const side = (w.squad % 2 ? 1 : -1) * (5.5 + (w.squad % 6 >> 1) * 2.5), on = 5 - (w.squad % 6 >> 1) * 1.5, s = Math.sin(h.yaw), c = Math.cos(h.yaw); w.goal = to = { x: h.x + c * side - s * on, z: h.z - s * side - c * on }; this.clear(to, 1);
          const d = Math.hypot(to.x - w.x, to.z - w.z); want = d > (w.aim ? 4 : 1.5) ? Math.min(7.5, 2.5 + d * 0.5) : 0;
        } else if (to && Math.hypot(to.x - w.x, to.z - w.z) > 1) want = 4;
        if (w.aim && w.wait <= 0 && !w.beast) this.shoot(w, w.aim);
      }
      const from = { x: w.x, z: w.z };
      if (want && to) { const [x, z] = this.way(w, to); w.x += x * want * dt; w.z += z * want * dt; }
      for (const o of up) if (o !== w) { const x = w.x - o.x, z = w.z - o.z, d = x * x + z * z; if (d < 1.4 && d > 1e-6) { const k = (dt * 1.6) / Math.sqrt(d); w.x += x * k; w.z += z * k; } }
      this.clear(w, w.beast ? 1 : 0.6);
      const x = w.x - from.x, z = w.z - from.z, gone = Math.hypot(x, z), face = w.aim && w.kind !== 'folk' ? Math.atan2(w.x - w.aim.x, w.z - w.aim.z) : gone > dt * 0.8 ? Math.atan2(-x, -z) : w.yaw;
      w.pace += (gone / dt - w.pace) * (1 - Math.exp(-dt * 8)); w.went += gone; w.yaw += turn(face - w.yaw) * (1 - Math.exp(-dt * 7));
    }
    for (const w of this.walkers) if (w.down) { w.down += dt; w.y = Math.max(0, w.y - dt * 3); }
    this.walkers = this.walkers.filter((w) => w.down < 9);
  }
  /** A beast runs up to whoever is nearest and bites. Whoever has got away by the time the jaws close is safe. Returns how fast it wants to go. */
  private hunt(w: Walker, dt: number, prey: Spot | null): number {
    const h = this.hero, far = (o: Spot) => Math.hypot(o.x - w.x, o.z - w.z), was = w.bite ?? BITE.lasts; w.aim = prey && far(prey) < 5 ? prey : null;
    if (was < BITE.lasts) {
      w.bite = was + dt; const p = w.prey!; w.aim = p; if (was >= BITE.shuts || w.bite < BITE.shuts || far(p) > BITE.reach) return 0;
      if (p === h) { if (h.out && h.life > 0 && h.y < 1.2) { h.from = Math.atan2(w.x - h.x, w.z - h.z); h.life = Math.max(0, h.life - RULES[this.level].bolt * BITE.bolts); h.hurt = 1; h.calm = 0; this.events.push('hurt'); } }
      else { const o = p as Walker; if (!o.down) { o.life -= BITE.harm; o.hurt = 1; if (o.life <= 0) this.fell(o, false); } }
      return 0;
    }
    if (prey && far(prey) < BITE.from && w.wait <= 0) { w.bite = 0; w.prey = prey; w.wait = BITE.lasts + RULES[this.level].wait * (0.2 + this.rnd() * 0.3); this.events.push('snarl'); return 0; }
    return prey && far(prey) < BITE.from * 0.8 ? 0 : CHASE + w.own * 0.8;
  }
  private shoot(w: Walker, at: Spot): void {
    const foe = w.kind === 'foe'; if (!w.burst) w.burst = 3; w.wait = --w.burst ? 0.17 : (foe ? RULES[this.level].wait : w.squad === undefined ? 4.5 : SQUAD.wait) * (0.7 + this.rnd() * 0.7);
    const x = w.x - Math.sin(w.yaw) * 0.9 + Math.cos(w.yaw) * 0.2, z = w.z - Math.cos(w.yaw) * 0.9 - Math.sin(w.yaw) * 0.2, y = 1.25, speed = foe ? RULES[this.level].swift : 70, h = this.hero, s = Math.sin(h.yaw), c = Math.cos(h.yaw), ahead = at === h ? (Math.hypot(at.x - x, at.z - z) / speed) * this.rnd() * 1.2 : 0, // some shots go where the hero is, some where they are going
      dx = at.x + (c * h.side - s * h.ahead) * ahead - x, dz = at.z + (-s * h.side - c * h.ahead) * ahead - z, d = Math.hypot(dx, dz) || 1, off = foe ? RULES[this.level].stray : w.squad === undefined ? 0.09 : 0.05, a = Math.atan2(dx, dz) + (this.rnd() - 0.5) * 2 * off, t = d / speed, high = at === this.hero ? this.hero.y + 1.1 : 1;
    this.shots.push({ x, y, z, vx: Math.sin(a) * speed, vy: (high - y) / t, vz: Math.cos(a) * speed, age: 0, foe, mine: false }); this.events.push('zap');
  }

  /** Where the camera stands behind the hero's right shoulder, or at the scope, and the way it looks. */
  eye(): { x: number; y: number; z: number; dx: number; dy: number; dz: number } {
    const h = this.hero, c0 = this.seen, s = Math.sin(h.yaw), c = Math.cos(h.yaw), p = Math.cos(h.pitch), dx = -s * p, dy = Math.sin(h.pitch), dz = -c * p, k = h.scope * h.scope * (3 - 2 * h.scope), mix = (a: number, b: number) => a + (b - a) * k;
    const spot = { x: mix(c0.x + c * 0.95 - dx * c0.back, h.x - s * 0.2), z: mix(c0.z - s * 0.95 - dz * c0.back, h.z - c * 0.2) }; for (const [x, z, r] of HOUSES) this.push(spot, x, z, r + 0.3); // beside a wall the shoulder itself may be in it
    return { ...spot, y: Math.max(0.35, mix(c0.y + 1.75 - dy * c0.back, h.y + EYES)), dx, dy, dz };
  }
  /** Lets the camera follow. A wall behind it pushes it in at once; it comes back out slowly. */
  private follow(dt: number): void {
    const h = this.hero, o = this.seen, k = 1 - Math.exp(-dt * 16), s = Math.sin(h.yaw), c = Math.cos(h.yaw), p = Math.cos(h.pitch); o.x += (h.x - o.x) * k; o.z += (h.z - o.z) * k; o.y += (h.y - h.touch * 0.12 - o.y) * (1 - Math.exp(-dt * 11));
    let back = 3.7; while (back > 0.6 && HOUSES.some(([x, z, r]) => Math.hypot(o.x + c * 0.95 + s * p * back - x, o.z - s * 0.95 + c * p * back - z) < r + 0.3)) back -= 0.1; o.back = back < o.back ? back : o.back + (back - o.back) * (1 - Math.exp(-dt * 4));
  }
  private move(dt: number, m: Moves): void {
    const h = this.hero; h.hurt = Math.max(0, h.hurt - dt * 2.5); h.touch = Math.max(0, h.touch - dt * 3); h.shot += dt; h.calm += dt; if (h.life <= 0) { h.side = h.ahead = 0; h.scope = Math.max(0, h.scope - dt * 5); this.follow(dt); return; }
    h.load = Math.min(1, h.load + dt / RELOAD); const scope = m.scope && h.weapon === 'rifle';
    if (h.calm > 4) h.life = Math.min(1, h.life + HEAL * dt);
    h.scope = Math.max(0, Math.min(1, h.scope + (scope ? dt : -dt) * 5.5));
    // Weight takes a moment to get going and a shorter one to stop. Off the ground there is little to push against.
    const l = Math.max(1, Math.hypot(m.x, m.ahead)), top = scope ? CREEP : m.run && !m.fire ? RUN : WALK, wx = (m.x / l) * top, wa = (m.ahead / l) * top, still = !m.x && !m.ahead, step = dt * (h.y > 0 ? 3 : still ? 20 : 15), gx = wx - h.side, ga = wa - h.ahead, gap = Math.hypot(gx, ga);
    const k = gap ? Math.min(1, Math.max(step / gap * Math.min(1, 0.35 + gap / 3), 0)) : 0; h.side += gx * k; h.ahead += ga * k;
    if (m.jump && h.y <= 0 && h.touch < 0.5) { h.vy = LEAP; this.events.push('jump'); }
    if (h.y > 0 || h.vy > 0) { h.vy -= PULL * dt; h.y += h.vy * dt; if (h.y <= 0) { h.y = h.vy = 0; h.touch = 1; this.events.push('touch'); } }
    const s = Math.sin(h.yaw), c = Math.cos(h.yaw), x = h.x, z = h.z; h.x += (c * h.side - s * h.ahead) * dt; h.z += (-s * h.side - c * h.ahead) * dt; this.clear(h, 0.5);
    if (h.y <= 0) { const gone = Math.hypot(h.x - x, h.z - z), was = Math.floor(h.phase); h.went += gone; h.phase += gone / stride(gone / dt); if (Math.floor(h.phase) > was) this.events.push('step'); }
    this.follow(dt);
    // The rifle turns by itself towards whoever is nearest to the middle of the view.
    const e = this.eye(); this.lock = null; if (h.weapon === 'rocket') { this.launcher(dt, m.fire, e); return; } this.pulled = m.fire;
    const scoped = h.scope > 0.8; let best = scoped ? 0.004 : RULES[this.level].swing; // through the scope the aim is the player's own
    for (const w of this.walkers) if (w.kind === 'foe' && !w.down) { const tx = w.x - e.x, ty = w.y + 1.2 - e.y, tz = w.z - e.z, d = Math.hypot(tx, ty, tz), a = Math.acos(Math.min(1, (tx * e.dx + ty * e.dy + tz * e.dz) / d)) - 0.6 / d; if (a < best && d < (scoped ? 150 : 70) && !this.hidden(h, w)) { best = a; this.lock = w; } }
    if (!m.fire || h.shot < (scoped ? SNIPE : RIFLE)) return;
    const o = this.muzzle(), far = e.dy < -0.02 ? Math.min(140, e.y / -e.dy) : 140, t = this.lock ? { x: this.lock.x, y: this.lock.y + 1.2, z: this.lock.z } : { x: e.x + e.dx * far, y: e.y + e.dy * far, z: e.z + e.dz * far }, d = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z) || 1, r = () => (scoped ? 0 : (this.rnd() - 0.5) * 1.2), v = FAST * (scoped ? 3 : 1);
    h.shot = 0; this.shots.push({ ...o, vx: ((t.x - o.x) / d) * v + r(), vy: ((t.y - o.y) / d) * v + r(), vz: ((t.z - o.z) / d) * v + r(), age: 0, foe: false, mine: true, power: scoped ? 3 : 1 }); this.events.push(scoped ? 'snipe' : 'shot');
  }
  /** Takes the other weapon in hand, or the one asked for. */
  arm(w: Weapon = this.hero.weapon === 'rifle' ? 'rocket' : 'rifle'): boolean { const h = this.hero; if (h.weapon === w || h.life <= 0) return false; h.weapon = w; h.hold = 0; this.target = null; this.pulled = true; return true; }
  /** Where a craft is, or null once it is gone. */
  spot(c: Craft): Point | null { return 'load' in c ? (c.age > OPENS * 0.5 && c.shut < 0 && this.portals.includes(c) ? c : null) : this.sky.raider(c); }
  /** Is there a house in the line between two places, high or low? */
  private roofed(a: Point, b: Point): boolean { const f = 1 / 0.8, x = b.x - a.x, y = (b.y - a.y) * f, z = b.z - a.z, l2 = x * x + y * y + z * z || 1; return HOUSES.some(([hx, hz, r]) => { const k = Math.max(0, Math.min(1, ((hx - a.x) * x - a.y * f * y + (hz - a.z) * z) / l2)); return Math.hypot(a.x + x * k - hx, a.y * f + y * k, a.z + z * k - hz) < r; }); }
  /** The launcher locks on to a craft held near the middle of the view. Each rocket needs its own pull of the trigger. */
  private launcher(dt: number, fire: boolean, e: { x: number; y: number; z: number; dx: number; dy: number; dz: number }): void {
    const h = this.hero; let best: Craft | null = null, least = CONE;
    for (const c of [...this.portals, ...this.sky.duels]) {
      const p = this.spot(c); if (!p) continue; const x = p.x - e.x, y = p.y - e.y, z = p.z - e.z, d = Math.hypot(x, y, z), a = Math.acos(Math.min(1, (x * e.dx + y * e.dy + z * e.dz) / d)) - 6 / d - (c === this.target ? 0.07 : 0); // it does not let go easily
      if (a < least && d < RANGE && !this.roofed(e, p)) { least = a; best = c; }
    }
    if (best !== this.target) { this.target = best; h.hold = 0; }
    if (best && h.hold < 1 && (h.hold = Math.min(1, h.hold + dt / LOCK)) === 1) this.events.push('locked');
    const pull = fire && !this.pulled; this.pulled = fire; if (!pull || h.load < 1) return;
    const o = this.muzzle(), far = e.dy < -0.02 ? Math.min(140, e.y / -e.dy) : 140, x = e.x + e.dx * far - o.x, y = e.y + e.dy * far - o.y, z = e.z + e.dz * far - o.z, d = Math.hypot(x, y, z) || 1;
    this.rockets.push({ ...o, dx: x / d, dy: y / d, dz: z / d, speed: LAUNCH, age: 0, to: h.hold === 1 ? best : null, was: null, puff: 0 }); h.load = 0; h.shot = 0; this.events.push('launch');
  }
  private flyRockets(dt: number): void {
    for (const s of this.smoke) s.age += dt; this.smoke = this.smoke.filter((s) => s.age < 1.5);
    this.rockets = this.rockets.filter((r) => {
      r.age += dt; r.speed = Math.min(SWIFT, r.speed + PUSH * dt); const p = r.to && this.spot(r.to);
      if (p && dt > 0) { // steers for where the craft will be
        const w = r.was ?? p, t = Math.min(1.5, Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) / r.speed) / dt, x = p.x + (p.x - w.x) * t - r.x, y = p.y + (p.y - w.y) * t - r.y, z = p.z + (p.z - w.z) * t - r.z, d = Math.hypot(x, y, z) || 1, k = 1 - Math.exp(-dt * 6);
        r.dx += (x / d - r.dx) * k; r.dy += (y / d - r.dy) * k; r.dz += (z / d - r.dz) * k; const l = Math.hypot(r.dx, r.dy, r.dz) || 1; r.dx /= l; r.dy /= l; r.dz /= l; r.was = { x: p.x, y: p.y, z: p.z };
      } else r.to = null;
      for (r.puff += r.speed * dt; r.puff > 3.2; r.puff -= 3.2) this.smoke.push({ x: r.x, y: r.y, z: r.z, age: 0 });
      r.x += r.dx * r.speed * dt; r.y += r.dy * r.speed * dt; r.z += r.dz * r.speed * dt;
      for (const c of [...this.portals, ...this.sky.duels]) { const q = this.spot(c); if (q && Math.hypot(q.x - r.x, q.y - r.y, q.z - r.z) < ('load' in c ? GATE.reach : HIT)) { this.wreck(c, q); return false; } }
      if (r.y > 0 && r.age < LIVES && !HOUSES.some(([x, z, s]) => Math.hypot(r.x - x, r.z - z, r.y / 0.8) < s)) return true;
      this.blasts.push({ x: r.x, y: Math.max(0.5, r.y), z: r.z, age: 0, size: 8 }); this.events.push('burst');
      for (const w of this.walkers) if (w.kind === 'foe' && !w.down) { const d = Math.hypot(w.x - r.x, w.y + 1 - r.y, w.z - r.z); if (d < REACH) { w.life -= 9 * (1 - d / REACH); w.hurt = 1; if (w.life <= 0) this.fell(w, true); } }
      return false;
    });
  }
  /** A craft is brought down. A portal cracks, and falls shut for good once it has had enough. */
  private wreck(c: Craft, at: Point): void {
    const { x, y, z } = at;
    if ('load' in c) { this.blasts.push({ x, y, z, age: 0, size: 8 }); c.hurt = 1; if (--c.life > 0) { this.events.push('crack'); return; } this.aboard = c.load; c.load = c.beasts = 0; c.shut = 0; this.closed++; this.events.push('portal down'); return; }
    this.sky.down(c);
    this.blasts.push({ x, y, z, age: 0, size: 18 }); this.downed++; this.events.push('craft down');
  }
  /** The end of the hero's rifle, or of the launcher, which lies on the shoulder. */
  muzzle(): { x: number; y: number; z: number } { const h = this.hero, s = Math.sin(h.yaw), c = Math.cos(h.yaw), l = 1.05 * Math.cos(h.pitch); return { x: h.x + c * 0.17 - s * l, y: h.y + (h.weapon === 'rocket' ? 1.5 : 1.32) + Math.sin(h.pitch) * 1.05, z: h.z - s * 0.17 - c * l }; }

  private flyShots(dt: number): void {
    const h = this.hero, up = this.walkers.filter((w) => !w.down);
    this.shots = this.shots.filter((s) => {
      s.age += dt; const x = s.x, y = s.y, z = s.z, dx = s.vx * dt, dy = s.vy * dt, dz = s.vz * dt; s.x += dx; s.y += dy; s.z += dz;
      const l2 = dx * dx + dz * dz || 1e-9, spark = (k: number, size: number) => { this.blasts.push({ x: x + dx * k, y: y + dy * k, z: z + dz * k, age: 0.9, size }); return false; };
      /** Where along this frame's path it passes someone, or -1. */
      const meets = (o: { x: number; y: number; z: number }, r: number, tall: number) => { const k = Math.max(0, Math.min(1, ((o.x - x) * dx + (o.z - z) * dz) / l2)), high = y + dy * k - o.y; return Math.hypot(x + dx * k - o.x, z + dz * k - o.z) < r && high > 0 && high < tall ? k : -1; };
      for (const w of up) {
        if (w.down || (w.kind === 'foe') === s.foe) continue; const k = meets(w, w.beast ? 0.95 : w.kind === 'foe' ? 0.75 : 0.45, w.beast ? 1.9 : w.kind === 'foe' ? 2.3 : 1.8); if (k < 0) continue;
        w.life -= s.power ?? 1; w.hurt = 1; if (w.life <= 0) this.fell(w, s.mine); return spark(k, 0.7);
      }
      if (s.foe && h.out && h.life > 0) { const k = meets(h, 0.45, 1.85); if (k >= 0) { h.life = Math.max(0, h.life - RULES[this.level].bolt); h.hurt = 1; h.calm = 0; h.from = Math.atan2(-s.vx, -s.vz); this.events.push('hurt'); return spark(k, 0.5); } }
      if (HOUSES.some(([hx, hz, r]) => Math.hypot(s.x - hx, s.z - hz, s.y / 0.8) < r)) return spark(1, 0.6);
      return s.y > 0 ? s.age < 1.6 : spark(1, 0.5);
    });
  }
  private fell(w: Walker, mine: boolean): void {
    w.down = 0.01; w.aim = null;
    if (w.kind === 'foe') { this.blasts.push({ x: w.x, y: w.y + 1.2, z: w.z, age: 0.5, size: 2.6 }); this.events.push('foe down'); if (mine) this.kills++; }
    if (w.kind === 'folk' && this.stage === 'fight') { this.lost++; this.colony = Math.max(0, this.colony - RULES[this.level].loss); this.events.push('folk lost'); }
  }
}
