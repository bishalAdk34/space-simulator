import { STARS, PAIRS, type Visual } from '../data/destinations';
import { ALL_GALAXIES, HOLES } from '../data/deep';
import type { BodyData } from '../data/bodies';
import { BODIES } from '../data/bodies';
import { starPosition, type StarCatalogue, type StarName } from '../data/stars';
import { add, cross, fromRaDec, len, mul, sub, unit, type V3 } from '../math/vec';
import type { Clock } from './clock';
import type { BodyState } from './ephemeris';
import { at, relative, SOL, type Position } from './position';
import type { World } from './ship';
import { AU_KM, DEG, PC_KM } from './units';

const YEAR_MS = 365.25 * 864e5, J2000 = Date.UTC(2000, 0, 1, 12);
export const yearOf = (ms: number): number => 2000 + (ms - J2000) / YEAR_MS;

/** Second star relative to the first in the plane of the sky: north, east, away from the Sun, arcseconds. */
export function pairOffset(o: Visual, year: number): V3 {
  const M = (((2 * Math.PI * (year - o.t0)) / o.period) % (2 * Math.PI));
  let E = M + o.e * Math.sin(M); for (let k = 0; k < 12; k++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
  const r = o.a * (1 - o.e * Math.cos(E)), v = 2 * Math.atan2(Math.sqrt(1 + o.e) * Math.sin(E / 2), Math.sqrt(1 - o.e) * Math.cos(E / 2));
  const u = v + o.peri * DEG, n = o.node * DEG, ci = Math.cos(o.i * DEG), si = Math.sin(o.i * DEG);
  return [r * (Math.cos(n) * Math.cos(u) - Math.sin(n) * Math.sin(u) * ci), r * (Math.sin(n) * Math.cos(u) + Math.cos(n) * Math.sin(u) * ci), r * Math.sin(u) * si];
}

interface System { id: string; anchor: V3; bodies: readonly BodyData[]; fixed: Map<string, V3>; parsecs: number }

/** Where every star system is. Each has its own fixed anchor, so that things inside it are exact however far from the Sun it lies. */
export class Galaxy {
  readonly systems = new Map<string, System>();
  readonly absMag = new Map<string, number>();
  /** Catalogue rows drawn here as real bodies, so not drawn again as points. */
  readonly taken: number[] = [];

  private readonly homes = new Map<string, System>();

  constructor(cat: StarCatalogue, names: StarName[]) {
    this.systems.set('sol', { id: 'sol', anchor: SOL, bodies: BODIES, fixed: new Map(), parsecs: 0 });
    // Black holes come first: the stars round them count from where they are.
    for (const h of [...HOLES, ...ALL_GALAXIES]) this.systems.set(h.system, { id: h.system, anchor: mul(fromRaDec(h.sky[0], h.sky[1]), h.sky[2] * PC_KM), bodies: [h, ...STARS.filter((x) => x.system === h.system)], fixed: new Map([[h.id, [0, 0, 0] as V3]]), parsecs: h.sky[2] });
    for (const s of STARS) {
      let place: V3 | null = null;
      if (s.hip) {
        const n = names.find((x) => x.hip === s.hip);
        if (!n || n.dist === null) throw new Error(`${s.name} is missing from the star catalogue`);
        place = starPosition(cat, n.i); this.taken.push(n.i); this.absMag.set(s.id, cat.mag[n.i]);
      } else this.absMag.set(s.id, s.absMag!);
      let sys = this.systems.get(s.system);
      if (!sys) this.systems.set(s.system, (sys = { id: s.system, anchor: mul(place!, PC_KM), bodies: STARS.filter((x) => x.system === s.system), fixed: new Map(), parsecs: len(place!) }));
      sys.fixed.set(s.id, place ? sub(mul(place, PC_KM), sys.anchor) : [0, 0, 0]);
    }
    for (const s of this.systems.values()) for (const b of s.bodies) this.homes.set(b.id, s);
  }

  of(id: string): System { return this.homes.get(id) ?? this.systems.get('sol')!; }
  at(anchor: V3): System { for (const s of this.systems.values()) if (s.anchor === anchor) return s; throw new Error('Unknown star system'); }

  /** Stars of one system at a moment, km from its anchor. Their tilt and spin are unknown or unmapped, so their axes are only a frame to draw in. */
  states(id: string, time: number): Map<string, BodyState> {
    const s = this.systems.get(id)!, out = new Map<string, BodyState>(), axes = { x: [1, 0, 0] as V3, y: [0, 1, 0] as V3, z: [0, 0, 1] as V3 };
    for (const [star, p] of s.fixed) out.set(star, { position: p, axes });
    const pair = PAIRS[id];
    if (pair) { // the anchor is where the catalogue puts the pair; both stars circle it by weight
      const out1 = unit(s.anchor), east = unit(cross([0, 0, 1], out1)), north = cross(out1, east), [n, e, z] = pairOffset(pair.orbit, yearOf(time)), k = s.parsecs * AU_KM; // 1 arcsecond at 1 pc is 1 AU
      const r = add(add(mul(north, n * k), mul(east, e * k)), mul(out1, z * k)), a = s.bodies.find((b) => b.id === pair.about)!, b = s.bodies.find((x) => x.id === pair.of)!, m = b.gm / (a.gm + b.gm);
      out.set(a.id, { position: mul(r, -m), axes }); out.set(b.id, { position: mul(r, 1 - m), axes });
    }
    return out;
  }
}

/** The bodies around the ship, measured from the anchor of the star system it is in. */
export class LocalWorld implements World {
  private stamp = NaN;
  private readonly cache = new Map<string, Map<string, BodyState>>();
  constructor(private readonly clock: Clock, private readonly galaxy: Galaxy, private readonly here: () => Position, readonly radius: (b: BodyData) => number, readonly ground: (id: string) => number, readonly slope?: (id: string) => V3 | null, readonly flat?: (id: string) => V3 | null, readonly dry?: (id: string) => V3 | null, readonly airFrom?: (id: string) => number) {}

  private in(system: string): Map<string, BodyState> {
    if (system === 'sol') return this.clock.states;
    if (this.stamp !== this.clock.time) { this.cache.clear(); this.stamp = this.clock.time; }
    let s = this.cache.get(system);
    if (!s) this.cache.set(system, (s = this.galaxy.states(system, this.clock.time)));
    return s;
  }
  get system(): string { return this.galaxy.at(this.here().anchor).id; }
  get bodies(): readonly BodyData[] { return this.galaxy.at(this.here().anchor).bodies; }
  get states(): Map<string, BodyState> { return this.in(this.system); }
  kin(id: string): readonly BodyData[] { return this.galaxy.of(id).bodies; }
  position(id: string): Position { const s = this.galaxy.of(id); return at(this.in(s.id).get(id)!.position, s.anchor); }
  to(id: string, from: Position): V3 { return relative(this.position(id), from); }
  velocity(id: string): V3 {
    const s = this.galaxy.of(id); if (s.id === 'sol') return this.clock.velocity(id);
    const d = 5 * 86400, p = this.galaxy.states(s.id, this.clock.time - d * 1000).get(id)!.position, q = this.galaxy.states(s.id, this.clock.time + d * 1000).get(id)!.position;
    return mul(sub(q, p), 1 / (2 * d));
  }
  spin(id: string): V3 { return this.galaxy.of(id).id === 'sol' ? this.clock.spin(id) : [0, 0, 0]; }
}
