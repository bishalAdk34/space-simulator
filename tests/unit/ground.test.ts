import { describe, expect, it } from 'vitest';
import { cross, dot, mul, unit, type V3 } from '../../src/math/vec';
import { cellOf, gridAt, LAYERS, patchAt, rocksRound } from '../../src/render/ground';

const R = 1737.4, place = (lat: number, lon: number): V3 => mul([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], R);

describe('ground close up', () => {
  it('has a patch with square axes everywhere, never far from its middle', () => {
    for (let lat = -90; lat <= 90; lat += 7.5) for (let lon = -180; lon < 180; lon += 11) {
      const p = place(lat * Math.PI / 180, lon * Math.PI / 180), a = patchAt(p, null);
      expect(Math.abs(dot(a.up, a.east)) + Math.abs(dot(a.up, a.north)) + Math.abs(dot(a.east, a.north))).toBeLessThan(1e-9);
      expect(dot(cross(a.east, a.north), a.up)).toBeCloseTo(1, 9); expect(Math.acos(Math.min(1, dot(unit(p), a.up))) * 180 / Math.PI).toBeLessThan(1.6);
    }
  });
  it('is the same ground whichever way one comes, and craters stay put as the eye moves', () => {
    const p = place(0.3, 1.1), q = place(0.3, 1.1 + 40 / (R * 1000 * Math.cos(0.3))), patch = patchAt(p, null); // 40 m east
    expect(patchAt(q, patch)).toBe(patch);
    for (let i = 0; i < LAYERS; i++) { const a = gridAt(p, patch, i), b = gridAt(q, patch, i); expect(Math.hypot(b[0] + b[2] - a[0] - a[2], b[1] + b[3] - a[1] - a[3]) * cellOf(i)).toBeCloseTo(40, 1); }
    const key = (r: { e: number; n: number }) => `${r.e} ${r.n}`, one = rocksRound(1000, -2000), two = new Set(rocksRound(1040, -2000).map(key)), near = one.filter((r) => r.reach < 200 && Math.abs(r.e - 1000) < 80 && Math.abs(r.n + 2000) < 80);
    expect(near.length).toBeGreaterThan(250); expect(near.every((r) => two.has(key(r)))).toBe(true);
  });
  it('strews mostly small rocks and a few large ones', () => {
    const all = rocksRound(-31234, 5678), s = all.map((r) => r.size).sort((a, b) => a - b);
    expect(all.length).toBeGreaterThan(1500); expect(s[Math.floor(s.length / 2)]).toBeLessThan(0.3); expect(s.at(-1)).toBeGreaterThan(1.5); expect(s.at(-1)).toBeLessThanOrEqual(3);
  });
});
