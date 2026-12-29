import { describe, expect, it } from 'vitest';
import { BODIES, body } from '../../src/data/bodies';
import { nextStep } from '../../src/game/guide';
import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { LocalWorld } from '../../src/sim/galaxy';
import { galaxy } from './catalogue';
import { orbitOf } from '../../src/sim/orbit';
import { at, move } from '../../src/sim/position';
import { arrivalHeight, cruiseFloor, HANDS_OFF, MAIN, Ship, type Controls, type World } from '../../src/sim/ship';

const T = Date.parse('2026-12-28T12:00:00Z');
function setup(id: string, up: V3, height: number) {
  const clock = new Clock(T), s = new Ship(), b = body(id), w: World = new LocalWorld(clock, galaxy, () => s.position, (q) => q.equatorialRadius, () => 0);
  s.position = at(add(clock.states.get(id)!.position, mul(unit(up), b.equatorialRadius + height)));
  s.put(s.position, w);
  const run = (seconds: number, c: Controls = HANDS_OFF, dt = 1 / 60, until?: () => boolean) => {
    for (let t = 0; t < seconds; t += dt) { const before = clock.states.get(s.home)!.position; clock.advance(dt); s.position = move(s.position, sub(clock.states.get(s.home)!.position, before)); s.step(dt, clock.warp, c, w); if (until?.()) return t; }
    return seconds;
  };
  const height_ = () => len(s.fromHome(w)) - body(s.home).equatorialRadius;
  return { clock, w, s, run, height: height_ };
}
const ahead: Controls = { push: [0, 0, 1], turn: [0, 0, 0] };

describe('orbit', () => {
  it('circles Earth at 408 km in the real time, 92.6 minutes, and keeps its height', () => {
    const { s, w, clock, run, height } = setup('earth', [1, 0.3, 0.2], 408);
    expect(len(s.velocity)).toBeCloseTo(7.664, 2);
    const o = orbitOf(s.fromHome(w), s.velocity, body('earth').gm);
    expect(o.period / 60).toBeCloseTo(92.7, 0);
    const start = unit(s.fromHome(w));
    clock.warp = 100;
    let lo = 1e9, hi = 0;
    run(o.period / 100, HANDS_OFF, 1 / 60, () => { lo = Math.min(lo, height()); hi = Math.max(hi, height()); return false; });
    expect(dot(start, unit(s.fromHome(w)))).toBeGreaterThan(0.9995);
    expect(hi - lo).toBeLessThan(0.5); // the Moon and Sun nudge it a few tens of metres
  });
  it('stays bound to the Moon while the Moon moves', () => {
    const { s, clock, run, height } = setup('moon', [0.2, 1, 0], 100);
    clock.warp = 100; run(140);
    expect(s.home).toBe('moon'); expect(Math.abs(height() - 100)).toBeLessThan(3);
  });
  it('gives the same path at time x1 and x100', () => {
    const a = setup('earth', [1, 0, 0], 408), b = setup('earth', [1, 0, 0], 408);
    b.clock.warp = 100; a.run(300); b.run(3);
    const t = (a.clock.time - b.clock.time) / 1000;
    expect(Math.abs(t)).toBeLessThan(2);
    expect(len(sub(a.s.fromHome(a.w), b.s.fromHome(b.w)))).toBeLessThan(Math.abs(t) * 7.7 + 0.05);
  });
});

describe('momentum', () => {
  it('keeps speed after the engine stops and gains what the thrust gives', () => {
    const { s, run } = setup('earth', [1, 0, 0], 2e5);
    const v0 = s.velocity; run(10, ahead); const v1 = s.velocity;
    expect(len(sub(v1, v0))).toBeCloseTo(MAIN * 10, 2);
    run(20); expect(len(sub(s.velocity, v1))).toBeLessThan(0.4); // only gravity since
  });
  it('without assist keeps turning; with assist stops turning', () => {
    const { s, run } = setup('earth', [1, 0, 0], 408), left: Controls = { push: [0, 0, 0], turn: [0, 1, 0] };
    s.assist = false; run(0.5, left); const w = s.spin[1]; run(3); expect(s.spin[1]).toBeCloseTo(w, 6); expect(w).toBeGreaterThan(0.15);
    s.assist = true; run(2); expect(Math.abs(s.spin[1])).toBeLessThan(1e-6);
  });
  it('with assist takes sideways drift back out, without assist leaves it', () => {
    const go = (assist: boolean) => { const { s, run } = setup('earth', [1, 0, 0], 4e5), v = s.velocity; s.assist = assist; run(2, { push: [1, 0, 0], turn: [0, 0, 0] }); run(4); return len(sub(s.velocity, v)); };
    expect(go(true)).toBeLessThan(0.001 + 0.02); expect(go(false)).toBeGreaterThan(0.012);
  });
});

describe('near the ground', () => {
  it('assist hovers over the Moon; without it the ship falls at lunar gravity', () => {
    const { s, w, run, height } = setup('moon', [0, 1, 0.1], 2);
    s.velocity = [0, 0, 0]; run(20);
    expect(s.hovering).toBe(true); expect(Math.abs(height() - 2)).toBeLessThan(0.05);
    const h = height(); s.assist = false; run(20);
    expect(h - height()).toBeCloseTo(0.5 * 0.001622 * 400, 1);
    run(60); expect(height()).toBeGreaterThan(-0.001); expect(s.events.some((e) => e.kind === 'contact')).toBe(true);
    expect(s.timeToGround(w)).toBeGreaterThan(0);
  });
  it('will not cruise under the floor', () => {
    const { s, w } = setup('earth', [1, 0, 0], 120);
    expect(s.setCruise(true, w)).toBe(false); expect(s.cruising).toBe(false);
  });
});

describe('autopilot', () => {
  // Start where the planet is between the ship and the target, the hardest case.
  for (const [from, to, limit] of [['earth', 'moon', 90], ['earth', 'neptune', 180], ['moon', 'earth', 90], ['earth', 'sun', 150], ['earth', 'mercury', 180], ['earth', 'venus', 180], ['earth', 'mars', 180], ['earth', 'jupiter', 240], ['jupiter', 'io', 120], ['io', 'europa', 120], ['earth', 'ganymede', 240], ['earth', 'callisto', 240], ['earth', 'saturn', 180], ['saturn', 'titan', 120], ['titan', 'saturn', 120], ['earth', 'uranus', 180], ['earth', 'pluto', 180]] as const) {
    it(`flies ${from} to ${to}, slows down and arrives in orbit`, () => {
      const c = new Clock(T), dir = sub(c.states.get(from)!.position, c.states.get(to)!.position), { s, w, run } = setup(from, add(unit(dir), [0.02, 0.01, 0]), Math.max(408, 1.2 * cruiseFloor(body(from))));
      s.goTo(to);
      let least = Infinity, top = 0, jump = 0, last = 0;
      const t = run(limit, HANDS_OFF, 1 / 60, () => {
        least = Math.min(least, s.nearest.height); top = Math.max(top, s.cruiseSpeed);
        if (s.cruising && last > 0) jump = Math.max(jump, s.cruiseSpeed / last); last = s.cruiseSpeed;
        return s.events.some((e) => e.kind === 'arrived');
      });
      expect(t).toBeLessThan(limit);
      expect(least).toBeGreaterThan(100);
      const h = len(sub(s.place, w.states.get(to)!.position)) - body(to).equatorialRadius;
      expect(h / arrivalHeight(body(to))).toBeGreaterThan(0.95); expect(h / arrivalHeight(body(to))).toBeLessThan(1.05);
      expect(s.home).toBe(to); expect(s.offNose(to, w)).toBeLessThan(0.05);
      const o = orbitOf(s.fromHome(w), s.velocity, body(to).gm); expect(o.eccentricity).toBeLessThan(0.01);
      console.log(`${from} to ${to}: ${t.toFixed(0)} s, top ${top.toExponential(2)} km/s, lowest ${least.toFixed(0)} km`);
    });
  }
  it.each([[1, 0, 0], [-1, 0.3, 0.2], [0, 0, -1]] as V3[])('lines up, cruises and arrives with hands off, starting towards %s', (...d) => {
    const { s, run } = setup('earth', d as unknown as V3, 408); expect(s.lineUp('moon')).toBe(true); run(12); expect(s.cruising).toBe(true); expect(s.pilot).toBeNull();
    run(110); expect(s.cruising).toBe(false); expect(s.home).toBe('moon');
  });
  it('a pilot who steers off the course is left alone', () => {
    const { s, run } = setup('earth', [1, 0, 0], 408); s.lineUp('moon'); run(12); run(3, { push: [0, 0, 0], turn: [0, 1, 0] }); run(1); const f = s.forward; run(2); expect(s.holding).toBe(false); expect(angle(f, s.forward)).toBeLessThan(0.02);
  });
  for (const [from, high, to] of [['saturn', 1360, 'titan'], ['saturn', 300, 'titan'], ['jupiter', 1000, 'io'], ['earth', 145, 'moon'], ['earth', 3, 'moon'], ['mars', 40, 'earth'], ['moon', 5, 'earth'], ['titan', 40, 'saturn']] as [string, number, string][]) for (const auto of [false, true]) {
    it(`climbs clear by itself from ${high} km over ${from}, then sets off for ${to}, ${auto ? 'on autopilot' : 'on cruise'}, even with W held`, () => {
      const { s, w, run } = setup(from, [1, 0.2, 0.3], high); if (from === 'titan' || high === 3) s.velocity = cross(w.spin(from), s.fromHome(w)); /* deep in air nothing flies at orbital speed */ if (auto) s.goTo(to); else expect(s.lineUp(to)).toBe(true);
      expect(nextStep(s, w, to)).toMatch(/^Climbing away from/); let load = 0;
      const t = run(400, { push: [0, 0, 1], turn: [0, 0, 0] }, 1 / 30, () => { load = Math.max(load, s.hull.load); return !s.grounding; });
      expect(t).toBeLessThan(240); expect(s.nearest.height).toBeGreaterThan(cruiseFloor(body(from))); expect(auto ? s.pilot?.target : s.aim).toBe(to);
      run(40, HANDS_OFF, 1 / 30); expect(s.cruising || !!s.jumping || s.events.some((e) => e.kind === 'arrived')).toBe(true); expect(s.hull.sound).toBe(1); expect(load).toBeLessThan(5); expect(s.events.some((e) => e.kind === 'too low' || e.kind === 'taken over')).toBe(false);
      console.log(`${from} ${high} km ${auto ? 'G' : 'C'}: clear after ${t.toFixed(0)} s, load ${load.toFixed(1)}`);
    });
  }
  it('gives the controls back when the pilot steers during that climb', () => {
    const { s, run } = setup('saturn', [1, 0, 0], 1360); s.lineUp('titan'); run(0.2, { push: [0, 0, 0], turn: [0, 1, 0] }); expect(s.pilot).toBeNull(); expect(s.liningUp).toBe(false);
  });
  it('steering cancels lining up', () => {
    const b = setup('earth', [1, 0, 0], 408); b.s.lineUp('moon'); b.run(0.2, { push: [0, 0, 0], turn: [0, 1, 0] }); expect(b.s.liningUp).toBe(false); expect(b.s.cruising).toBe(false);
  });
  it('lets go when the pilot steers', () => {
    const { s, run } = setup('earth', [1, 0, 0], 408); s.goTo('moon'); run(0.2, { push: [0, 0, 0], turn: [0, 1, 0] }); expect(s.pilot).toBeNull();
  });
});

it('knows every body', () => { for (const b of BODIES) expect(b.gm).toBeGreaterThan(0); });
