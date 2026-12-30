import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { body } from '../../src/data/bodies';
import { add, cross, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { LocalWorld } from '../../src/sim/galaxy';
import { orbitOf } from '../../src/sim/orbit';
import { at, move } from '../../src/sim/position';
import { arrivalHeight, BOOST, BOOST_FILL, BOOST_TIME, CRUISE_RATE, cruiseFloor, HANDS_OFF, Ship, type Controls, type World } from '../../src/sim/ship';
import { galaxy } from './catalogue';

const T = Date.parse('2026-12-28T12:00:00Z');
function setup(id: string, up: V3, height: number) {
  const clock = new Clock(T), s = new Ship(), b = body(id), w: World = new LocalWorld(clock, galaxy, () => s.position, (q) => q.equatorialRadius, () => 0);
  s.put(at(add(clock.states.get(id)!.position, mul(unit(up), b.equatorialRadius + height))), w);
  const run = (seconds: number, c: Controls = HANDS_OFF, dt = 1 / 60, until?: () => boolean) => {
    for (let t = 0; t < seconds; t += dt) { const before = clock.states.get(s.home)!.position; clock.advance(dt); s.position = move(s.position, sub(clock.states.get(s.home)!.position, before)); s.step(dt, clock.warp, c, w); if (until?.()) return t; }
    return seconds;
  };
  return { clock, w, s, run };
}
const said = (s: Ship, kind: string) => s.events.filter((e) => e.kind === kind).length;

describe('boost', () => {
  it('starts only when full, lasts its time, and fills again', () => {
    const { s, run } = setup('earth', [1, 0, 0], 408);
    expect(s.startBoost()).toBe(false); run(BOOST_FILL - 1); expect(s.startBoost()).toBe(false);
    run(1.1); expect(s.boost).toBe(1); expect(said(s, 'boost ready')).toBe(1); expect(s.startBoost()).toBe(true); expect(s.startBoost()).toBe(false);
    expect(run(20, HANDS_OFF, 1 / 60, () => !s.boosting)).toBeCloseTo(BOOST_TIME, 1); expect(s.boost).toBe(0);
    run(BOOST_FILL / 2); expect(s.boost).toBeCloseTo(0.5, 1); expect(s.startBoost()).toBe(false); expect(s.surge).toBe(0);
  });
  it('comes and goes smoothly, and leaves the orbit as it was', () => {
    const { s, w, run } = setup('earth', [1, 0.3, 0.2], 408), v = s.speed; s.fillBoost(1); s.startBoost();
    let top = 0, leap = 0, last = v; run(8, HANDS_OFF, 1 / 60, () => { top = Math.max(top, s.speed); leap = Math.max(leap, Math.abs(s.speed - last)); last = s.speed; return false; });
    expect(top / v).toBeCloseTo(BOOST, 2); expect(leap / v).toBeLessThan(0.08); expect(s.speed).toBeCloseTo(v, 2);
    const o = orbitOf(s.fromHome(w), s.velocity, body('earth').gm); expect(o.eccentricity).toBeLessThan(1e-3); expect(o.low - body('earth').equatorialRadius).toBeCloseTo(408, 0);
  });
  it('makes cruise that much faster for the same place, then lets it go back', () => {
    const { s, w, run } = setup('earth', [1, 0, 0], 2e6), pace = () => s.cruiseSpeed / s.nearest.height; s.attitude.setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(1, 0, 0)); s.setCruise(true, w); run(15);
    const usual = pace(); s.fillBoost(1); s.startBoost(); run(4); expect(pace() / usual).toBeGreaterThan(2); expect(pace()).toBeLessThan(CRUISE_RATE * BOOST * 1.05); run(6); expect(pace()).toBeLessThan(CRUISE_RATE * 1.03);
  });
  for (const [from, to, dt] of [['earth', 'moon', 1 / 60], ['earth', 'moon', 0.1], ['moon', 'earth', 0.1], ['earth', 'neptune', 0.1], ['earth', 'sun', 0.1], ['earth', 'mars', 1 / 60], ['earth', 'saturn', 0.1], ['jupiter', 'io', 0.1], ['io', 'europa', 0.1], ['titan', 'saturn', 0.1]] as const) {
    it(`${from} to ${to} is safe and quicker with a boost that never ends, ${Math.round(1 / dt)} frames a second`, () => {
      const c = new Clock(T), dir = sub(c.states.get(from)!.position, c.states.get(to)!.position);
      const fly = (boosted: boolean) => {
        const { s, w, run } = setup(from, add(unit(dir), [0.02, 0.01, 0]), Math.max(408, 1.2 * cruiseFloor(body(from)))); s.goTo(to); let least = Infinity;
        const t = run(240, HANDS_OFF, dt, () => { least = Math.min(least, s.nearest.height); if (said(s, 'arrived')) return true; if (boosted) { s.boost = 1; s.startBoost(); } return false; });
        expect(t).toBeLessThan(240); expect(least).toBeGreaterThan(100); expect(said(s, 'too low')).toBe(0); expect(s.hull.sound).toBe(1);
        const h = (len(sub(s.place, w.states.get(to)!.position)) - body(to).equatorialRadius) / arrivalHeight(body(to)); expect(h).toBeGreaterThan(0.95); expect(h).toBeLessThan(1.05); expect(s.boosting).toBe(false);
        return t;
      };
      expect(fly(true)).toBeLessThan(fly(false));
    });
  }
  it('stops for a landing, which goes as it would without, and keeps what is left', () => {
    const { s, w, run } = setup('moon', [0, 1, 0.1], 100); s.fillBoost(1); s.startBoost(); run(1); expect(s.surge).toBeGreaterThan(0.5);
    expect(s.land(w)).toBe(true); run(1 / 60); expect(s.boosting).toBe(false); expect(s.surge).toBe(0); expect(s.boost).toBeGreaterThan(0.7);
    run(200, HANDS_OFF, 1 / 60, () => { s.boost = 1; expect(s.startBoost()).toBe(false); return !!s.landed; });
    expect(s.landed).toBe('moon'); expect(s.hull.sound).toBe(1); s.boost = 0.5; run(5); expect(s.boost).toBe(0.5);
  });
  it('holds still over a turning world while hovering, and stops at the ground', () => {
    const { s, w, run } = setup('earth', [1, 0, 0], 3); s.velocity = cross(w.spin('earth'), s.fromHome(w)); run(5); expect(s.hovering).toBe(true);
    const spot = () => { const { x, y, z } = w.states.get('earth')!.axes, r = s.fromHome(w); return [x, y, z].map((a) => a[0] * r[0] + a[1] * r[1] + a[2] * r[2]) as unknown as V3; }, a = spot(); s.fillBoost(1); s.startBoost(); run(6); expect(len(sub(spot(), a))).toBeLessThan(0.05);
    const m = setup('moon', [1, 0, 0], 1); m.s.assist = false; m.s.velocity = mul(unit(m.s.fromHome(m.w)), -0.5); m.s.fillBoost(1); m.s.startBoost(); let low = Infinity;
    m.run(5, HANDS_OFF, 0.1, () => { low = Math.min(low, len(m.s.fromHome(m.w)) - body('moon').equatorialRadius); return false; }); expect(low).toBeGreaterThan(-1e-6);
  });
  it('starts empty in a new place, and ends when cruise does', () => {
    const { s, w, run } = setup('earth', [1, 0, 0], 2e5); s.setCruise(true, w); s.fillBoost(1); s.startBoost(); run(2); s.setCruise(false, w); expect(s.boosting).toBe(false); expect(s.boost).toBeCloseTo(0.6, 1);
    s.put(s.position, w); expect(s.boost).toBe(0); expect(s.surge).toBe(0);
  });
});
