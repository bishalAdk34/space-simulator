import { describe, expect, it } from 'vitest';
import { body } from '../../src/data/bodies';
import { choices, nextStep } from '../../src/game/guide';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { FLAT, flatNear, level, steepness } from '../../src/sim/landing';
import { orbitOf } from '../../src/sim/orbit';
import { arrivalHeight, HANDS_OFF, Ship, type World } from '../../src/sim/ship';
import { push, setup, T } from './orbiter';

/** Slopes of up to about 20 degrees and 5 km from valley to peak. */
const rough = (u: V3) => 2.5 * Math.sin(u[0] * 230) * Math.cos(u[1] * 190 + u[2] * 90);

describe('landing on the Moon', () => {
  for (const [name, hills] of [['flat', () => 0], ['hilly', rough]] as const) for (const dt of [1 / 60, 1 / 20]) for (const up of [[1, 0.2, 0.1], [0, 0.1, 1], [-0.5, -1, 0.3]] as V3[]) {
    it(`comes down softly from where the autopilot arrives, ${name} ground, ${Math.round(1 / dt)} frames a second, over ${up}`, () => {
      const { s, w, run, tilt, slip } = setup('moon', up, arrivalHeight(body('moon')), hills);
      expect(s.land(w)).toBe(true);
      let least = Infinity, load = 0;
      const t = run(400, HANDS_OFF, dt, () => { if (!s.landed && !s.pilot?.level) least = Math.min(least, s.nearest.height); load = Math.max(load, s.hull.load); return !!s.landed; });
      const e = s.events.find((k) => k.kind === 'landed');
      expect(e).toBeDefined(); expect(e!.value).toBeLessThan(0.004);
      expect(s.hull.sound).toBe(1); expect(least).toBeGreaterThan(1); expect(load).toBeLessThan(3); expect(t).toBeLessThan(260);
      expect(s.events.some((k) => k.kind === 'contact')).toBe(false);
      run(3, HANDS_OFF, dt); expect(tilt()).toBeGreaterThan(0.999); expect(slip()).toBeLessThan(1e-6); expect(s.pilot).toBeNull();
      console.log(`${name}: ${t.toFixed(0)} s, touch ${(e!.value * 1000).toFixed(1)} m/s, lowest while braking ${least.toFixed(1)} km`);
    });
  }
  it('stays put and turns with the ground while time runs fast', () => {
    const { s, w, run, clock } = setup('moon', [1, 0, 0], 60); s.land(w); run(400, HANDS_OFF, 1 / 60, () => !!s.landed); run(3);
    const local = () => { const { x, y, z } = w.states.get('moon')!.axes, r = s.fromHome(w); return [dot(r, x), dot(r, y), dot(r, z)] as V3; }, a = local(), f = s.forward;
    clock.warp = 10000; let off = 0; run(60, HANDS_OFF, 1 / 60, () => { off = Math.max(off, len(sub(local(), a))); return false; });
    // The eyes are only 4 m up, so a centimetre is the most it may stray.
    expect(off).toBeLessThan(1e-5); expect(dot(f, s.forward)).toBeLessThan(0.9); expect(s.landed).toBe('moon'); expect(dot(s.axis(0, 1, 0), unit(s.fromHome(w)))).toBeGreaterThan(0.999);
  });
  it.each([[[1, 0.2, 0.1], 1 / 60], [[0, 0.1, 1], 1 / 60], [[-0.5, -1, 0.3], 1 / 20], [[0.3, 1, 0], 1 / 20]] as [V3, number][])('flies off a slope to flat ground, over %s', (up, dt) => {
    const { s, w, run } = setup('moon', up, 60, rough), R = body('moon').equatorialRadius, turn = (v: V3): V3 => { const { x, y, z } = w.states.get('moon')!.axes; return [dot(v, x), dot(v, y), dot(v, z)]; }, back = (v: V3): V3 => { const { x, y, z } = w.states.get('moon')!.axes; return add(add(mul(x, v[0]), mul(y, v[1])), mul(z, v[2])); };
    const height = (d: V3) => rough(unit(back(d))); // the hills of these tests do not turn with the Moon, but it hardly turns meanwhile
    let from = 0, off = 0, least = Infinity;
    w.flat = () => { const d = unit(turn(s.fromHome(w))); from = steepness(d, R, height); return flatNear(d, R, height); };
    s.land(w); const t = run(400, HANDS_OFF, dt, () => { off = Math.max(off, s.pilot?.level ? s.pilot.away ?? 0 : 0); if ((s.pilot?.away ?? 0) > 0.1) least = Math.min(least, s.nearest.height); return !!s.landed; });
    const now = steepness(unit(turn(s.fromHome(w))), R, height), e = s.events.find((k) => k.kind === 'landed');
    expect(s.landed).toBe('moon'); expect(e!.value).toBeLessThan(0.004); expect(s.hull.sound).toBe(1); expect(now).toBeLessThan(FLAT * 1.15); expect(least).toBeGreaterThan(0.02); expect(t).toBeLessThan(260);
    console.log(`slope ${(from * 57.3).toFixed(1)} to ${(now * 57.3).toFixed(1)} degrees, ${off.toFixed(1)} km across, ${t.toFixed(0)} s, touch ${(e!.value * 1000).toFixed(1)} m/s`);
  });
  it('stays where it is when the ground is flat already, and takes the best there is when none is flat', () => {
    const d = unit([1, 0.4, 0.2]); expect(flatNear(d, 1737, () => 0)).toBe(d);
    const cone = (p: V3) => Math.tan(0.3) * 1737 * Math.acos(Math.min(1, dot(p, d))), t = performance.now(), far = flatNear(unit([1, 0.4, 0.201]), 1737, cone); expect(performance.now() - t).toBeLessThan(400); expect(steepness(far, 1737, cone)).toBeLessThan(0.31);
  });
  it('leans with the slope it stands on, belly on the ground', () => {
    const { s, w, run } = setup('moon', [1, 0, 0], 60), up = () => unit(s.fromHome(w)), side = (): V3 => unit(cross([0, 0, 1], up())), faces = (): V3 => unit(add(mul(up(), Math.cos(0.3)), mul(side(), Math.sin(0.3))));
    w.slope = () => faces(); s.stands = 0.0017; s.land(w); run(400, HANDS_OFF, 1 / 60, () => !!s.landed); run(3);
    expect(s.landed).toBe('moon'); expect(dot(s.axis(0, 1, 0), faces())).toBeGreaterThan(0.999); expect(s.nearest.height * dot(up(), faces())).toBeCloseTo(0.0017, 6); expect(s.hull.sound).toBe(1);
    s.takeOff(); expect(run(200, HANDS_OFF, 1 / 60, () => s.events.some((e) => e.kind === 'in orbit'))).toBeLessThan(150);
  });
  it('takes off again into a steady orbit', () => {
    const { s, w, run } = setup('moon', [0.3, 1, 0], 60, rough); s.land(w); run(400, HANDS_OFF, 1 / 60, () => !!s.landed); expect(s.takeOff()).toBe(true);
    const t = run(200, HANDS_OFF, 1 / 60, () => s.events.some((e) => e.kind === 'in orbit')); expect(t).toBeLessThan(150);
    expect(s.landed).toBeNull(); expect(s.pilot).toBeNull(); expect(s.cruising).toBe(false); expect(s.hull.sound).toBe(1);
    expect(orbitOf(s.fromHome(w), s.velocity, body('moon').gm).low - 1738).toBeGreaterThan(80);
  });
  it('gives the controls back when touched, and lands by hand', () => {
    const { s, w, run } = setup('moon', [1, 0, 0], 60); s.land(w); run(20); run(0.1, push(0, 1, 0)); expect(s.pilot).toBeNull(); expect(s.events.some((e) => e.kind === 'taken over')).toBe(true);
    const m = setup('moon', [1, 0, 0], 60); m.s.land(m.w); m.run(400, HANDS_OFF, 1 / 60, () => !!m.s.landed); m.run(2);
    m.run(1.5, push(0, 1, 0)); expect(m.s.landed).toBeNull(); m.run(3); expect(m.s.hovering).toBe(true); expect(m.s.nearest.height).toBeGreaterThan(0.008);
    m.run(60, push(0, -0.1, 0), 1 / 60, () => !!m.s.landed); expect(m.s.landed).toBe('moon'); expect(m.s.hull.sound).toBeGreaterThan(0.99);
  });
  it('is not offered at a star', () => {
    expect(setup('sun', [1, 0, 0], 3e6).s.land(setup('sun', [1, 0, 0], 3e6).w)).toBe(false);
  });
  it('offers the right buttons', () => {
    const { s, w, run } = setup('moon', [1, 0, 0], 100), keys = () => choices(s, w, 'moon').map((c) => c.text);
    expect(keys()).toContain('Land on the Moon'); s.land(w); expect(keys()).toEqual(['Stop landing']); expect(nextStep(s, w, 'moon')).toMatch(/Going down|Braking/);
    run(400, HANDS_OFF, 1 / 60, () => !!s.landed); expect(keys()[0]).toBe('Take off'); expect(nextStep(s, w, 'earth')).toMatch(/take off/);
  });
});

describe('landing on Mars', () => {
  // Flattened: the ground near the poles lies 20 km lower than at the equator.
  const pole = new Clock(T).states.get('mars')!.axes.z, side = unit(cross(pole, [1, 0, 0])), { equatorialRadius: a, polarRadius: b } = body('mars');
  const flattened = (u: V3) => { const z = dot(u, pole); return 1 / Math.sqrt((1 - z * z) / a ** 2 + (z * z) / b ** 2) - a; };
  for (const [name, up] of [['the equator', side], ['middle latitudes', add(side, pole)], ['the pole', add(pole, mul(side, 0.05))]] as [string, V3][]) for (const dt of [1 / 60, 1 / 20]) it(`comes down softly through the air and climbs back to orbit, over ${name}, ${Math.round(1 / dt)} frames a second`, () => {
    const { s, w, run } = setup('mars', up, arrivalHeight(body('mars')), flattened);
    expect(s.land(w)).toBe(true); let load = 0;
    const t = run(900, HANDS_OFF, dt, () => { load = Math.max(load, s.hull.load); return !!s.landed || !!s.hull.lost; }), e = s.events.find((k) => k.kind === 'landed');
    expect(s.landed).toBe('mars'); expect(e!.value).toBeLessThan(0.004); expect(s.hull.sound).toBe(1); expect(s.events.some((k) => k.kind === 'contact')).toBe(false);
    run(2, HANDS_OFF, dt); expect(s.takeOff()).toBe(true);
    const back = run(900, HANDS_OFF, dt, () => s.events.some((k) => k.kind === 'in orbit') || !!s.hull.lost); run(1, HANDS_OFF, dt);
    expect(s.hull.sound).toBe(1); expect(s.pilot).toBeNull(); expect(orbitOf(s.fromHome(w), s.velocity, body('mars').gm).low - a).toBeGreaterThan(90);
    console.log(`Mars, ${name}: down ${t.toFixed(0)} s, touch ${(e!.value * 1000).toFixed(1)} m/s, load ${load.toFixed(1)}, up ${back.toFixed(0)} s, height ${s.nearest.height.toFixed(0)} km`);
  });
});

it.each(['mars', 'titan', 'mercury'])('a ship set down by hand on %s can take off', (id) => {
  const { s, w, run } = setup(id, [1, 0.2, 0], 0.03); s.velocity = cross(w.spin(id), s.fromHome(w)); s.attitude.copy(upright(s, w));
  run(60, push(0, -0.1, 0), 1 / 60, () => !!s.landed); expect(s.landed).toBe(id); run(2); s.takeOff();
  const t = run(1500, HANDS_OFF, 1 / 60, () => s.events.some((e) => e.kind === 'in orbit') || !!s.hull.lost); expect(s.hull.lost).toBeNull(); expect(t).toBeLessThan(1500);
});
const upright = (s: Ship, w: World) => level(s.forward, s.axis(0, 1, 0), unit(s.fromHome(w)));
