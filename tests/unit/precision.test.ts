import { describe, expect, test } from 'vitest';
import { body } from '../../src/data/bodies';
import { len, sub, type V3 } from '../../src/math/vec';
import { apparentMag, magFromLux, reflectedLux, SUN_ABS_MAG, sunLux } from '../../src/sim/photometry';
import { adapt, MAX_EXPOSURE, meter } from '../../src/sim/exposure';
import { at, move, rebase, relative } from '../../src/sim/position';
import { solarSystem } from '../../src/sim/ephemeris';
import { globeFrame } from '../../src/render/surface';
import { AU_KM, LY_KM, PC_KM } from '../../src/sim/units';

const f = Math.fround;

describe('positions', () => {
  test('one metre next to the ship stays one metre at 10 and at 640 light years', () => {
    for (const ly of [10, 640]) {
      const anchor: V3 = [ly * LY_KM * 0.6, ly * LY_KM * 0.8, 0], ship = at([1e6, 2e5, -3e5], anchor);
      expect(len(relative(move(ship, [0.001, 0, 0]), ship))).toBeCloseTo(0.001, 8);
    }
  });
  test('changing anchor keeps the place', () => {
    const p = at([4e13, 1e5, 7]), q = rebase(p, [4e13, 0, 0]);
    expect(q.offset).toEqual([0, 1e5, 7]);
  });
  test('1 km steps at 10 light years are still seen from the Sun', () => {
    const p = at([10 * LY_KM, 0, 0]);
    expect(relative(move(p, [1, 0, 0]), at([0, 0, 0]))[0] - 10 * LY_KM).toBeCloseTo(1, 1);
  });
});

describe('1 km above the Moon', () => {
  // Repeats the shader's arithmetic, rounding every step to float32 as a GPU does.
  const m = { ...body('moon'), equatorialRadius: body('moon').meanRadius }, s = solarSystem(new Date('2026-12-28T12:00:00Z')).get('moon')!;
  const cast = (altitude: number, tilt: number) => {
    const rel: V3 = [0, 1, 2].map((i) => -s.axes.x[i] * (m.equatorialRadius + altitude)) as unknown as V3;
    const g = globeFrame(rel, s.axes, m), C = g.centre.map(f), d = [f(-Math.cos(tilt)), f(Math.sin(tilt)), 0], R = f(m.equatorialRadius);
    const b = f(f(d[0] * C[0]) + f(d[1] * C[1])), x = Math.abs(f(f(d[0] * C[1]) - f(d[1] * C[0])));
    const root = f(Math.sqrt(Math.max(0, f(f(R - x) * f(R + x)))));
    return f(f(g.c) / f(b + root));
  };
  test('ground distance is right to a metre straight down', () => expect(cast(1, 0)).toBeCloseTo(1, 3));
  test('and to better than one pixel towards the horizon', () => {
    for (const tilt of [0.5, 1, 1.3, 1.5]) {
      const h = 1, R = m.equatorialRadius, c = Math.cos(tilt), D = R + h;
      const exact = D * c - Math.sqrt(R * R - (D * Math.sin(tilt)) ** 2);
      expect(Math.abs(cast(h, tilt) - exact) / exact).toBeLessThan(0.002);
    }
  });
  test('moving 10 cm changes the picture smoothly, without steps', () => {
    let last = cast(1, 1);
    for (let i = 1; i < 50; i++) { const t = cast(1 + i * 1e-4, 1); expect(t).toBeGreaterThan(last); expect(t - last).toBeLessThan(1e-3); last = t; }
  });
});

describe('light', () => {
  test('the Sun as a star matches the Sun as a disc', () => expect(magFromLux(sunLux(10 * PC_KM))).toBeCloseTo(SUN_ABS_MAG, 6));
  test('NASA lists +4.83 for the Sun', () => expect(SUN_ABS_MAG).toBeCloseTo(4.83, 1));
  test('the full Moon is about magnitude -12.7', () => expect(magFromLux(reflectedLux(0.12, 1737.4, AU_KM, 384400, 0))).toBeCloseTo(-12.7, 0));
  test('Jupiter at opposition is about magnitude -2.7', () => expect(magFromLux(reflectedLux(0.538, 69911, 5.2 * AU_KM, 4.2 * AU_KM, 0))).toBeCloseTo(-2.7, 0));
  test('stars dim with the square of distance', () => expect(apparentMag(1, 20) - apparentMag(1, 10)).toBeCloseTo(1.505, 3));
});

describe('exposure', () => {
  test('stars vanish beside sunlit ground and return slowly in the dark', () => {
    const day = meter(1, [{ solidAngle: 0.5, luminance: 1e4 }]);
    expect(day * 2.54e-6 / 6e-7).toBeLessThan(0.004); // a magnitude 0 star is below the display floor
    expect(meter(1, [])).toBe(MAX_EXPOSURE);
    const after = (s: number) => { let e = day; for (let t = 0; t < s; t += 0.05) e = adapt(e, MAX_EXPOSURE, 0.05); return e; };
    expect(after(1)).toBeLessThan(MAX_EXPOSURE / 1000);
    expect(after(20)).toBeGreaterThan(MAX_EXPOSURE / 2);
  });
  test('sub() is exact for shared anchors', () => expect(sub([1, 2, 3], [1, 2, 3])).toEqual([0, 0, 0]));
});
