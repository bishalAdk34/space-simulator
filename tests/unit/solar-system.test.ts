import { Body, Illumination } from 'astronomy-engine';
import { describe, expect, test } from 'vitest';
import horizons from '../fixtures/horizons.json';
import { body } from '../../src/data/bodies';
import { angle, dot, len, sub, unit, type V3 } from '../../src/math/vec';
import { solarSystem } from '../../src/sim/ephemeris';
import { AU_KM, DEG } from '../../src/sim/units';

const width = (id: string, from: string, date: Date) => {
  const s = solarSystem(date);
  return (2 * Math.asin(body(id).equatorialRadius / len(sub(s.get(id)!.position, s.get(from)!.position)))) / DEG;
};
const lit = (date: Date) => {
  const s = solarSystem(date), m = s.get('moon')!.position;
  return (1 + Math.cos(angle(sub(s.get('sun')!.position, m), sub(s.get('earth')!.position, m)))) / 2;
};

describe('sizes in the sky', () => {
  test('the Sun is about 0.53 degrees wide from Earth', () => expect(width('sun', 'earth', new Date())).toBeCloseTo(0.533, 1.7));
  test('the Sun is about 0.018 degrees wide from Neptune', () => expect(width('sun', 'neptune', new Date())).toBeCloseTo(0.0178, 3));
  test('the Moon nearly covers the Sun in the 8 April 2024 total eclipse', () => {
    const d = new Date('2024-04-08T18:18:00Z');
    expect(width('moon', 'earth', d) / width('sun', 'earth', d)).toBeGreaterThan(0.98);
  });
});

describe('against JPL Horizons', () => {
  for (const [time, ref] of Object.entries(horizons)) {
    const date = new Date(`${time.replace(' ', 'T')}:00Z`), s = solarSystem(date);
    test(`${time}: Moon phase`, () => expect(lit(date) * 100).toBeCloseTo(ref.moonIllumination, 0));
    test.each(Object.entries(ref.position))(`${time}: %s`, (id, p) => {
      // astronomy-engine promises one arcminute; moons are checked against their own planet.
      const parent = body(id).parent, zero: V3 = [0, 0, 0];
      const ours = sub(s.get(id)!.position, parent ? s.get(parent)!.position : zero);
      const theirs = sub(p as unknown as V3, parent ? ((ref.position as Record<string, number[]>)[parent] as unknown as V3) : zero);
      expect(angle(ours, theirs) / DEG * 60).toBeLessThan(parent === 'jupiter' ? 12 : parent === 'saturn' ? 4 : 1);
      expect(Math.abs(len(ours) / len(theirs) - 1)).toBeLessThan(0.002);
    });
  }
});

describe('today', () => {
  test('Moon phase matches astronomy-engine for right now', () => {
    const now = new Date();
    expect(lit(now)).toBeCloseTo(Illumination(Body.Moon, now).phase_fraction, 2);
  });
});

describe('orientation', () => {
  const lonLat = (id: string, toward: string, d: Date) => {
    const s = solarSystem(d), a = s.get(id)!.axes, v = unit(sub(s.get(toward)!.position, s.get(id)!.position));
    return [Math.atan2(dot(v, a.y), dot(v, a.x)) / DEG, Math.asin(dot(v, a.z)) / DEG];
  };
  test('at the June solstice the Sun stands over the Tropic of Cancer', () => expect(lonLat('earth', 'sun', new Date('2026-06-21T08:25:00Z'))[1]).toBeCloseTo(23.4, 0));
  test('at 12:00 UT in mid-April the Sun stands over Greenwich', () => expect(Math.abs(lonLat('earth', 'sun', new Date('2026-04-15T12:00:00Z'))[0])).toBeLessThan(0.15));
  test('the Moon keeps its near side towards Earth, within libration', () => {
    for (let i = 0; i < 28; i++) {
      const [lon, lat] = lonLat('moon', 'earth', new Date(Date.UTC(2026, 11, 1 + i)));
      expect(Math.abs(lon)).toBeLessThan(8.2);
      expect(Math.abs(lat)).toBeLessThan(7);
    }
  });
  test('Uranus lies on its side', () => {
    const s = solarSystem(new Date()), t = 98 * DEG;
    const p = s.get('uranus')!, orbitPole: V3 = [0, -Math.sin(23.44 * DEG), Math.cos(23.44 * DEG)];
    expect(Math.abs(angle(p.axes.z, orbitPole) - (Math.PI - t))).toBeLessThan(2 * DEG);
    expect(len(p.position) / AU_KM).toBeGreaterThan(18);
  });
});
