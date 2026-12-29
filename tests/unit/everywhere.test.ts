import { describe, expect, it } from 'vitest';
import { BODIES, body } from '../../src/data/bodies';
import { choices, nextStep } from '../../src/game/guide';
import { add, cross, dot, len, mul, unit, type V3 } from '../../src/math/vec';
import { orbitOf } from '../../src/sim/orbit';
import { arrivalHeight, HANDS_OFF } from '../../src/sim/ship';
import { push, setup } from './orbiter';

describe('landing everywhere else', () => {
  const ground = ['mercury', 'venus', 'earth', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'pluto'], clouds = ['jupiter', 'saturn', 'uranus', 'neptune'];
  it('leaves out no world but stars', () => expect([...ground, ...clouds, 'moon', 'mars'].sort()).toEqual(BODIES.filter((b) => b.kind !== 'star').map((b) => b.id).sort()));
  for (const id of ground) for (const dt of [1 / 60, 1 / 20]) it(`comes down softly on ${id} from where the autopilot arrives, and climbs back, ${Math.round(1 / dt)} frames a second`, () => {
    const { s, w, run, tilt, slip } = setup(id, [0.8, 0.5, 0.3], arrivalHeight(body(id))); expect(s.land(w)).toBe(true); let load = 0, hot = 0;
    const t = run(900, HANDS_OFF, dt, () => { load = Math.max(load, s.hull.load); hot = Math.max(hot, s.hull.skin); return !!s.landed || !!s.hull.lost; }), e = s.events.find((k) => k.kind === 'landed');
    expect(s.landed).toBe(id); expect(e!.value).toBeLessThan(0.005); expect(s.hull.sound).toBe(1); expect(load).toBeLessThan(5); expect(s.events.some((k) => k.kind === 'contact')).toBe(false);
    run(2, HANDS_OFF, dt); expect(tilt()).toBeGreaterThan(0.999); expect(slip()).toBeLessThan(1e-6); expect(s.takeOff()).toBe(true);
    const back = run(900, HANDS_OFF, dt, () => s.events.some((k) => k.kind === 'in orbit') || !!s.hull.lost); run(1, HANDS_OFF, dt);
    expect(s.hull.sound).toBe(1); expect(s.pilot).toBeNull(); expect(s.landed).toBeNull(); expect(orbitOf(s.fromHome(w), s.velocity, body(id).gm).low - body(id).equatorialRadius).toBeGreaterThan(20);
    console.log(`${id}: down ${t.toFixed(0)} s, touch ${(e!.value * 1000).toFixed(1)} m/s, load ${load.toFixed(1)} g, ${hot.toFixed(0)} K, up ${back.toFixed(0)} s`);
  });
  for (const id of clouds) for (const dt of [1 / 60, 1 / 20]) it(`floats over the clouds of ${id}, held against its pull, and climbs back, ${Math.round(1 / dt)} frames a second`, () => {
    const { s, w, run, tilt, clock } = setup(id, [0.8, 0.5, 0.3], arrivalHeight(body(id))); expect(choices(s, w, id)[0].text).toMatch(/^Float over/); expect(s.land(w)).toBe(true); expect(nextStep(s, w, id)).toMatch(/cloud tops/);
    const t = run(300, HANDS_OFF, dt, () => s.floating || !!s.hull.lost); expect(s.floating).toBe(true); expect(s.landed).toBe(id); expect(s.events.some((k) => k.kind === 'floating')).toBe(true);
    const high = () => len(s.fromHome(w)) - body(id).equatorialRadius; run(30, HANDS_OFF, dt); expect(Math.abs(high() - 8)).toBeLessThan(0.6); expect(tilt()).toBeGreaterThan(0.99);
    clock.warp = 1000; run(20, HANDS_OFF, dt); clock.warp = 1; expect(Math.abs(high() - 8)).toBeLessThan(0.6); expect(s.hull.sound).toBe(1); expect(choices(s, w, id)[0].text).toBe('Climb to orbit');
    let least = Infinity; run(0.5, push(0, 1, 0), dt); expect(s.landed).toBeNull(); const back = run(300, HANDS_OFF, dt, () => { least = Math.min(least, high()); return s.events.some((k) => k.kind === 'in orbit') || !!s.hull.lost; });
    expect(s.hull.sound).toBe(1); expect(least).toBeGreaterThan(7); expect(high()).toBeGreaterThan(0.9 * arrivalHeight(body(id))); expect(back).toBeLessThan(300); console.log(`${id}: down ${t.toFixed(0)} s, up ${back.toFixed(0)} s`);
  });
  it.each([[0.02, 1 / 60], [0.2, 1 / 20], [0.42, 1 / 60]])('flies to dry land on Earth when over the sea, %s radians off', (off, dt) => {
    const { s, w, run } = setup('earth', [1, 0, 0], 408), { x, y, z } = w.states.get('earth')!.axes, r = unit(s.fromHome(w)), a: V3 = [dot(r, x), dot(r, y), dot(r, z)], side = unit(cross(a, [0.3, 0.2, 1])), site = unit(add(mul(a, Math.cos(off)), mul(side, Math.sin(off))));
    w.dry = () => site; s.land(w); let least = Infinity; const t = run(600, HANDS_OFF, dt, () => { if (s.pilot?.stage === 'lower' && (s.pilot.away ?? 0) > 20) least = Math.min(least, s.nearest.height); return !!s.landed || !!s.hull.lost; });
    const q = w.states.get('earth')!.axes, e = unit(s.fromHome(w)), miss = Math.acos(Math.min(1, dot([dot(e, q.x), dot(e, q.y), dot(e, q.z)], site))) * 6378;
    expect(s.landed).toBe('earth'); expect(miss).toBeLessThan(3); expect(s.hull.sound).toBe(1); expect(least).toBeGreaterThan(5); console.log(`Earth, ${(off * 6378).toFixed(0)} km to land: ${t.toFixed(0)} s, missed by ${miss.toFixed(2)} km`);
  });
  it.each(['earth', 'venus', 'jupiter'])('leaves a pilot who takes over on the way down to %s alive', (id) => {
    const { s, w, run } = setup(id, [1, 0, 0], 2000); s.land(w); run(200, HANDS_OFF, 1 / 60, () => s.nearest.height < 60 || s.floating); expect(s.floating).toBe(false); run(0.1, push(0, 0, 1)); expect(s.pilot).toBeNull(); run(5);
    expect(s.hull.lost).toBeNull(); expect(s.hull.sound).toBe(1); expect(s.land(w)).toBe(true); run(400, HANDS_OFF, 1 / 60, () => !!s.landed || !!s.hull.lost); expect(s.landed).toBe(id); expect(s.hull.sound).toBeGreaterThan(0.95);
  });
});
