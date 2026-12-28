import { describe, expect, test } from 'vitest';
import { airTables, EARTH_AIR, transmittance } from '../../src/sim/atmosphere';
import { lunarPhase } from '../../src/sim/moonlight';
import { magFromLux, reflectedLux } from '../../src/sim/photometry';
import { sunVisible } from '../../src/sim/shadow';
import { solarSystem } from '../../src/sim/ephemeris';
import { body } from '../../src/data/bodies';
import { angle, len, sub } from '../../src/math/vec';
import { AU_KM, DEG } from '../../src/sim/units';

const lambert0 = (m: number) => reflectedLux(0.12, 1737.4, AU_KM, 384400, 0) * m;

describe('air', () => {
  const t = airTables(EARTH_AIR);
  test('overhead sunlight loses more blue than red, and most gets through', () => {
    const z = transmittance(EARTH_AIR, 0, 1);
    expect(z[0]).toBeGreaterThan(0.85); expect(z[2]).toBeGreaterThan(0.6); expect(z[0]).toBeGreaterThan(z[1]); expect(z[1]).toBeGreaterThan(z[2]);
  });
  test('the setting Sun is deep red', () => { const s = transmittance(EARTH_AIR, 0, 0.01); expect(s[0] / s[2]).toBeGreaterThan(50); });
  test('skylight at noon is blue and about a tenth of sunlight', () => {
    const o = 62 * 4, blue = t.sky[o + 2], green = t.sky[o + 1], red = t.sky[o];
    expect(blue).toBeGreaterThan(1.8 * red); expect(green).toBeGreaterThan(0.04); expect(green).toBeLessThan(0.2);
  });
  test('tables hold no bad numbers', () => { for (const a of [t.transmit, t.multi, t.sky]) expect(a.every((v) => Number.isFinite(v) && v >= 0)).toBe(true); });
});

describe('moonlight', () => {
  test('full Moon is about -12.7 and half Moon about -10', () => {
    expect(magFromLux(lambert0(lunarPhase(0)))).toBeCloseTo(-12.7, 0);
    expect(Math.abs(magFromLux(lambert0(lunarPhase(Math.PI / 2))) + 10.1)).toBeLessThan(0.5);
  });
});

describe('eclipses', () => {
  const blocked = (iso: string, by: string, at: string, toward?: string) => {
    const s = solarSystem(new Date(iso)), c = s.get(at)!.position, sun = s.get('sun')!.position, o = s.get(by)!.position;
    // Stand on the point of the surface nearest the shadow's centre line.
    const p = toward ? (() => { const d = sub(o, sun), l = len(d), u = d.map((v) => v / l), k = sub(c, sun), along = k[0] * u[0] + k[1] * u[1] + k[2] * u[2], miss = [0, 1, 2].map((i) => sun[i] + u[i] * along - c[i]), m = Math.hypot(...miss), R = body(at).equatorialRadius; return m < R ? [0, 1, 2].map((i) => c[i] + miss[i] - u[i] * Math.sqrt(R * R - m * m)) as unknown as typeof c : c; })() : c;
    const S = sub(sun, p), O = sub(o, p);
    return sunVisible(Math.asin(body('sun').equatorialRadius / len(S)), Math.asin(body(by).equatorialRadius / len(O)), angle(S, O));
  };
  test('8 April 2024: total somewhere on Earth', () => expect(blocked('2024-04-08T18:18:00Z', 'moon', 'earth', 'near')).toBe(0));
  test('14 October 2023: a ring of Sun remains', () => { const v = blocked('2023-10-14T18:00:00Z', 'moon', 'earth', 'near'); expect(v).toBeGreaterThan(0.05); expect(v).toBeLessThan(0.15); });
  test('14 March 2025: the Moon is fully in Earth\'s shadow', () => expect(blocked('2025-03-14T06:59:00Z', 'earth', 'moon')).toBe(0));
  test('an ordinary day has no eclipse', () => expect(blocked('2026-12-28T12:00:00Z', 'moon', 'earth')).toBe(1));
  test('half-covered arithmetic', () => { expect(sunVisible(1, 1, 2)).toBe(1); expect(sunVisible(1, 1, 0)).toBe(0); expect(sunVisible(1, 0.5, 0)).toBeCloseTo(0.75); expect(sunVisible(0.0046, 0.0046, 0.0046) ).toBeCloseTo(0.609, 2); expect(DEG).toBeGreaterThan(0); });
});
