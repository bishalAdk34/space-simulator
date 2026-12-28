import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { body } from '../../src/data/bodies';
import { STARS } from '../../src/data/destinations';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { LocalWorld } from '../../src/sim/galaxy';
import { airDensity, drag, entryHeat, HULL_CAUTION, HULL_LIMIT, settles, starHeat } from '../../src/sim/hull';
import { move, type Position } from '../../src/sim/position';
import { arrivalHeight, HANDS_OFF, Ship, type Controls } from '../../src/sim/ship';
import { AU_KM } from '../../src/sim/units';
import { galaxy } from './catalogue';

const T = Date.parse('2026-12-28T12:00:00Z');
function setup(near: string, up: V3, height: number) {
  const clock = new Clock(T), s = new Ship(), w: LocalWorld = new LocalWorld(clock, galaxy, () => s.position, (b) => b.equatorialRadius, () => 0), p = w.position(near), R = body(near).equatorialRadius;
  s.put({ anchor: p.anchor, offset: add(p.offset, mul(unit(up), R + height)) } as Position, w);
  let peak = { skin: 0, load: 0 };
  const run = (seconds: number, c: Controls = HANDS_OFF, until?: () => boolean, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { const a = w.states.get(s.home)!.position; clock.advance(dt); s.position = move(s.position, sub(w.states.get(s.home)!.position, a)); s.step(dt, clock.warp, c, w); peak = { skin: Math.max(peak.skin, s.hull.skin), load: Math.max(peak.load, s.hull.load) }; if (s.hull.lost || until?.()) return t; } return seconds; };
  return { s, w, clock, run, height: () => len(s.fromHome(w)) - R, peak: () => peak, aim: (d: V3) => { const u = unit(d); s.attitude.setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(...u)); } };
}

describe('heat from stars', () => {
  it('is 1361 W/m^2 at Earth, as satellites measure', () => expect(starHeat(body('sun'), AU_KM)).toBeGreaterThan(1355) );
  it('leaves a turning body near Earth at about 5 °C', () => expect(settles(starHeat(body('sun'), AU_KM), 0)).toBeCloseTo(278, -1));
  it.each(['sun', ...STARS.map((s) => s.id)])('%s: the autopilot stops where the hull is safe', (id) => {
    const b = body(id); expect(settles(starHeat(b, b.meanRadius + arrivalHeight(b)), 0)).toBeLessThan(HULL_CAUTION - 50);
  });
  it('burns through a ship that goes too close, and not one that turns back', () => {
    const near = setup('sun', [1, 0, 0], 695700 * 1.2); near.run(60); expect(near.s.hull.lost).toBe('heat');
    const far = setup('sun', [1, 0, 0], 695700 * 6); far.run(60); expect(far.s.hull.lost).toBeNull(); expect(far.s.hull.sound).toBe(1); expect(far.peak().skin).toBeLessThan(HULL_LIMIT);
  });
  it('a trip to the far side of the Sun keeps out of its heat', () => {
    const { s, w, run, peak, aim } = setup('earth', [0, 0, 1], 20000), sun = w.states.get('sun')!.position;
    s.position = { anchor: s.position.anchor, offset: add(sun, mul(unit(sub(sun, w.states.get('mars')!.position)), 0.4 * AU_KM)) }; s.put(s.position, w); aim([0, 0, 1]);
    s.goTo('mars'); run(240, HANDS_OFF, () => !s.pilot, 1 / 60);
    expect(s.home).toBe('mars'); expect(s.hull.lost).toBeNull(); expect(peak().skin).toBeLessThan(HULL_CAUTION + 60);
  });
});

describe('air', () => {
  it('thins with height as measured (US Standard Atmosphere 1976, kg/m^3)', () => {
    for (const [h, d] of [[30, 1.84e-2], [50, 1.03e-3], [60, 3.1e-4], [70, 8.28e-5], [80, 1.85e-5]]) { const k = airDensity('earth', h) / d; expect(k).toBeGreaterThan(0.45); expect(k).toBeLessThan(2.2); }
    expect(airDensity('earth', 408)).toBe(0); expect(airDensity('moon', 0)).toBe(0);
  });
  it('gives Apollo-like heat at entry', () => { const q = entryHeat('earth', airDensity('earth', 60), 7.5); expect(q).toBeGreaterThan(0.8e6); expect(q).toBeLessThan(2e6); });
  it('falling ship settles at the speed where drag equals weight', () => {
    const { s, w, run } = setup('earth', [0, 0, 1], 30); s.assist = false; s.velocity = [0, 0, 0]; run(110);
    const up = unit(s.fromHome(w)), v = -dot(s.velocity, up); expect(drag(airDensity('earth', s.nearest.height), v) / 0.0098).toBeCloseTo(1, 0);
  });
  it('a shallow entry from low orbit is hard but can be lived through; a steep one cannot', () => {
    const go = (degrees: number) => { const q = setup('earth', [0, 0, 1], 120), up = unit(q.s.fromHome(q.w)), flat = unit(cross(up, [1, 0, 0])); q.s.assist = false; const v = 7.8; q.s.velocity = add(mul(flat, v * Math.cos(degrees * Math.PI / 180)), mul(up, -v * Math.sin(degrees * Math.PI / 180))); q.run(700, HANDS_OFF, () => q.height() < 12); return q; };
    const shallow = go(1.5), steep = go(35);
    expect(shallow.s.hull.lost).toBeNull(); expect(shallow.peak().load).toBeGreaterThan(4); expect(shallow.peak().load).toBeLessThan(12); expect(shallow.peak().skin).toBeGreaterThan(1300);
    expect(steep.s.hull.lost).not.toBeNull();
  }, 60000);
  it('does not touch an orbit above it', () => { const { s, run, height } = setup('earth', [1, 0.2, 0], 408); run(200); expect(s.air).toBe(0); expect(Math.abs(height() - 408)).toBeLessThan(0.5); });
});

describe('ground', () => {
  const drop = (v: number) => { const q = setup('moon', [0, 0, 1], 0.01); q.s.assist = false; q.s.velocity = mul([0, 0, 1], -v); q.run(8, HANDS_OFF, undefined, 1 / 60); return q.s; };
  it('forgives a firm landing and not a crash', () => { expect(drop(0.004).hull.sound).toBe(1); const hard = drop(0.03).hull; expect(hard.lost).toBeNull(); expect(hard.sound).toBeLessThan(0.7); expect(drop(0.08).hull.lost).toBe('crash'); });
  it('clouds and stars have none', () => { const j = setup('jupiter', [0, 0, 1], 0.5); j.s.assist = false; j.s.velocity = add(cross(j.w.spin('jupiter'), j.s.fromHome(j.w)), mul(unit(j.s.fromHome(j.w)), -0.1)); j.run(60); expect(j.s.hull.lost).toBe('deep'); });
  it('stays in its own star system when it touches a star', () => { const q = setup('sirius', [0, 0, 1], 10), a = q.s.position.anchor; q.s.velocity = [0, 0, -100]; q.run(3); expect(q.s.hull.lost).toBe('heat'); expect(q.s.position.anchor).toBe(a); });
  it('mends slowly in peace', () => { const { s, run } = setup('earth', [1, 0, 0], 408); s.hull.sound = 0.5; run(30); expect(s.hull.sound).toBeGreaterThan(0.7); });
});
