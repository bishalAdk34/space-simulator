import { describe, expect, it } from 'vitest';
import { BODIES, body } from '../../src/data/bodies';
import { STARS } from '../../src/data/destinations';
import { SIGHTS, sights } from '../../src/data/sights';
import { angle, dot, len, mul, sub, unit } from '../../src/math/vec';
import { dayLength, goodLight, hidden, placeOf, reach, sunHeight, Tour, towards } from '../../src/sim/tour';

const r = Math.PI / 180, NOW = Date.UTC(2026, 11, 30), fly = (t: Tour, s = 6) => { for (let i = 0; i < s * 60; i++) t.update(1 / 60); };

describe('places to see', () => {
  it('are on worlds that exist, with sane positions and different names', () => {
    for (const [id, all] of Object.entries(SIGHTS)) {
      expect(BODIES.some((b) => b.id === id)).toBe(true); expect(new Set(all.map((k) => k.name)).size).toBe(all.length);
      for (const k of all) { expect(Math.abs(k.lat)).toBeLessThanOrEqual(90); expect(Math.abs(k.lon)).toBeLessThanOrEqual(180); expect(k.size ?? k.frame).toBeGreaterThan(0); expect(k.text.length).toBeLessThan(175); if (k.ring) expect(k.ring).toBeGreaterThan(body(id).equatorialRadius); }
    }
  });
  it('cover every world with ground', () => { for (const b of BODIES) if (b.kind !== 'star') expect(sights(b.id).length).toBeGreaterThan(0); });
});

describe('the camera that looks round', () => {
  it('turns map positions into directions and back, on flattened worlds too', () => { for (const q of [1, 1.07]) { const p = placeOf(towards(0.6, -2, q), q); expect(p.lat).toBeCloseTo(0.6, 10); expect(p.lon).toBeCloseTo(-2, 10); } });
  it.each(['moon', 'mars', 'saturn', 'pluto'])('%s: reaches every place, looks straight at it, and never comes too low on the way', (id) => {
    const b = body(id), R = b.meanRadius, t = new Tour(b, { lat: 0, lon: 0, range: 2 * R, tilt: 0 });
    for (const k of sights(id)) {
      const lat = Math.max(-89, Math.min(89, k.lat)) * r; t.flyTo({ lat, lon: k.lon * r, range: 0.01 * R, tilt: 32 * r });
      for (let i = 0; i < 400; i++) { t.update(1 / 60); const e = t.eye(() => R); expect(len(e.at) - R).toBeGreaterThan(t.near * 0.99); expect(len(e.at)).toBeLessThan(14 * R); }
      const e = t.eye(() => R); expect(t.flying).toBeNull(); expect(angle(sub(mul(towards(lat, k.lon * r), R), e.at), e.look)).toBeLessThan(1e-6); expect(dot(e.look, e.up)).toBeCloseTo(0, 9); expect(len(e.up)).toBeCloseTo(1, 9);
    }
  });
  it('flies smoothly: no jump from one frame to the next', () => {
    const b = body('mars'), t = new Tour(b, { lat: -0.9, lon: 3, range: 500, tilt: 0.5 }); t.flyTo({ lat: 0.8, lon: -0.4, range: 300, tilt: 0.5 }); let was = t.eye(() => b.meanRadius).at;
    for (let i = 0; i < 400; i++) { t.update(1 / 60); const at = t.eye(() => b.meanRadius).at; expect(len(sub(at, was))).toBeLessThan(b.meanRadius * 0.12); was = at; }
  });
  it('stays above 150 km over all of Earth, where satellite photos would be fetched', () => {
    const b = body('earth'), q = b.equatorialRadius / b.polarRadius, t = new Tour(b, { lat: 0, lon: 0, range: 500, tilt: 0 }, q), ground = (d: readonly [number, number, number]) => b.equatorialRadius / Math.hypot(d[0], d[1], d[2] * q);
    for (const lat of [-89, -40, 0, 60, 89]) for (const tilt of [0, 1.2]) { t.flyTo({ lat: lat * r, lon: 1, range: 1, tilt }); fly(t); t.steer(0, 0, 0.001, 0.1); fly(t, 2); expect(len(t.eye(ground).at) - b.equatorialRadius).toBeGreaterThan(150); }
  });
  it('lets the hand take over from a flight, and holds the limits', () => {
    const b = body('moon'), t = new Tour(b, { lat: 0, lon: 0, range: 4000, tilt: 0 }); t.flyTo({ lat: 1, lon: 2, range: 200, tilt: 0 }); t.update(0.5); t.steer(0.01, 0); expect(t.flying).toBeNull();
    t.steer(0, 9, 1e6); fly(t, 3); expect(t.pose.lat).toBeCloseTo(89 * r, 3); expect(t.pose.range).toBeCloseTo(reach(b).far, 0);
  });
  it('goes round the back of the map without turning the long way', () => { const t = new Tour(body('moon'), { lat: 0, lon: 3.1, range: 1000, tilt: 0 }); t.steer(0.1, 0); t.update(1 / 60); expect(Math.abs(t.pose.lon)).toBeGreaterThan(3); });
  it('knows what the world hides', () => { expect(hidden([10, 0, 0], [-10, 0, 0], 1)).toBe(true); expect(hidden([10, 0, 0], [0, 5, 0], 1)).toBe(false); expect(hidden([10, 0, 0], [5, 0, 0], 1)).toBe(false); });
});

describe('daylight', () => {
  it.each([['earth', 1], ['moon', 29.5], ['mars', 1.0275], ['mercury', 176], ['venus', 116.75], ['titan', 15.97], ['pluto', 6.387], ['jupiter', 0.4137]])('%s: a day is right', (id, days) => { expect(dayLength(id, NOW) / 864e5 / days).toBeGreaterThan(id === 'mercury' ? 0.5 : 0.94); expect(dayLength(id, NOW) / 864e5 / days).toBeLessThan(id === 'mercury' ? 2.2 : 1.06); });
  it('finds light for every place that ever has any that day, and never goes back in time', () => {
    for (const [id, all] of Object.entries(SIGHTS)) for (const k of all) {
      if (k.ring) continue; const d = towards(k.lat * r, k.lon * r), l = goodLight(id, d, NOW); expect(l.time).toBeGreaterThanOrEqual(NOW); expect(sunHeight(id, d, l.time)).toBeCloseTo(l.high, 6);
      const noon = Math.cos(k.lat * r - Math.asin(sunHeight(id, [0, 0, 1], NOW))); expect(l.high, `${id} ${k.name}`).toBeGreaterThan(Math.min(0.29, noon - 0.03)); // as high as the Sun gets there at this season
    }
  });
  it('stars have no marked places', () => { for (const s of STARS) expect(sights(s.id)).toEqual([]); expect(unit([0, 0, 2])).toEqual([0, 0, 1]); });
});
