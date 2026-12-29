import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { body } from '../../src/data/bodies';
import { Surface, type Shared } from '../../src/render/surface';
import { Heights } from '../../src/render/terrain';
import { cross, dot, len, unit, type V3 } from '../../src/math/vec';
import { FLAT, flatNear, steepness } from '../../src/sim/landing';
import { arrivalHeight, HANDS_OFF } from '../../src/sim/ship';
import { setup } from './orbiter';

const shared = { uExposure: { value: 1 }, uMask: { value: null }, uMaskSize: { value: null } } as unknown as Shared;
const at = (lat: number, lon: number): V3 => { const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
const surface = (id: string, h: Heights | null) => { const s = new Surface(body(id), shared, 'reversed'); s.heights = h; return s; };
/** A world's own file of heights, when it has been built. */
const real = (id: string, w: number, h: number): Heights | null => { const f = `public/data/${id}_height.bin`; if (!existsSync(f)) return null; const b = readFileSync(f), d = new Int16Array(b.buffer, b.byteOffset, w * h); let lo = 1e9, hi = -1e9; for (const v of d) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return new Heights(d, w, h, 0.001, lo, hi); };

describe('a map of heights', () => {
  const W = 8, H = 4, h = new Heights(Int16Array.from({ length: W * H }, (_, i) => i * 10), W, H, 0.001, 0, 310);
  it('gives each point its height, and blends between them', () => { expect(h.at(2.5 / W, 1 - 1.5 / H)).toBeCloseTo(0.1, 9); expect(h.at(3 / W, 1 - 1.5 / H)).toBeCloseTo(0.105, 9); expect(h.at(2.5 / W, 1 - 2 / H)).toBeCloseTo(0.14, 9); });
  it('goes round where longitude wraps, and stops at the poles', () => { expect(h.at(0, 1 - 0.5 / H)).toBeCloseTo(0.035, 9); expect(h.at(1, 1 - 0.5 / H)).toBeCloseTo(0.035, 9); expect(h.at(0.5 / W, 1)).toBeCloseTo(0, 6); expect(h.at(0.5 / W, 0)).toBeCloseTo(0.24, 3); });
});
describe('ground with hills', () => {
  const two = new Heights(new Int16Array(64 * 32).fill(2000), 64, 32, 0.001, 0, 2000);
  it('stands on the flattened shape of the world', () => {
    for (const id of ['mars', 'earth']) { const b = body(id), s = surface(id, null), up = surface(id, two); expect(s.heightAt([1, 0, 0])).toBeCloseTo(0, 9); expect(s.heightAt([0, 0, 1])).toBeCloseTo(b.polarRadius - b.equatorialRadius, 6); for (const d of [at(0, 0), at(40, 20), at(90, 0)]) expect(up.heightAt(d) - s.heightAt(d)).toBeCloseTo(2, 1); }
  });
  it('keeps the air at its old level', () => { const s = surface('mars', two); s.foot = at(50, 10); expect(s.ground - s.level).toBeCloseTo(2, 1); expect(s.level).toBeCloseTo(surface('mars', null).heightAt(s.foot), 9); });
});
describe('hills that load late', () => {
  it('lift a ship that already stands there, and one that flies low', () => {
    for (const landed of [true, false]) {
      let hill = 0; const id = landed ? 'mars' : 'moon', { s, w, run } = setup(id, [1, 0, 0], landed ? arrivalHeight(body('mars')) : 5, () => hill); // over the Moon there is no air to burn in
      if (landed) { s.land(w); run(900, HANDS_OFF, 1 / 20, () => !!s.landed); expect(s.landed).toBe('mars'); } else run(0.1);
      const before = s.nearest.height, r = len(s.fromHome(w)); hill = 8; s.shift(id, 8, w); expect(len(s.fromHome(w)) - r).toBeCloseTo(8, 6);
      run(0.1); expect(s.nearest.height).toBeCloseTo(before, 2); expect(s.hull.sound).toBe(1); expect(s.landed).toBe(landed ? 'mars' : null);
    }
  });
  it('leave a ship far above, or near another world, where it is', () => { const { s, w, run } = setup('mars', [1, 0, 0], 2000); run(0.1); const p = len(s.fromHome(w)); s.shift('mars', 8, w); s.shift('earth', 8, w); expect(len(s.fromHome(w))).toBe(p); });
});
describe('looking for a place to land', () => {
  it('leaves out places that will not do', () => { const p = flatNear([1, 0, 0], 6378, () => 0, (d) => Math.atan2(d[1], d[0]) * 6378 > 3); expect(p[1] * 6378).toBeGreaterThan(3); expect(p[1] * 6378).toBeLessThan(3.7); });
});

const files: [string, number, number, [string, number, number, number, number][]][] = [
  ['mars', 5760, 2880, [['Olympus Mons', 18.6, -134, 17, 21.5], ['Hellas', -42, 66, -8.3, -6], ['Valles Marineris', -13, -72, -5.5, -1], ['the northern plains', 65, 10, -6, -4]]],
  ['earth', 5400, 2700, [['Everest', 27.99, 86.93, 5.5, 8.9], ['Tibet', 33, 88, 4.3, 6], ['the Pacific', 0, -150, 0, 0], ['the Dead Sea', 31.5, 35.45, -0.45, 0.1], ['the South Pole', -89.9, 0, 2.5, 3], ['Nepal\'s plain', 26.7, 85.9, 0.03, 0.3], ['Lake Victoria', -1, 33, 1.1, 1.2]]],
];
for (const [id, w, h, places] of files) {
  const map = real(id, w, h);
  describe.skipIf(!map)(`the measured hills of ${id}`, () => {
    it.each(places)('has %s where it belongs', (_, lat, lon, low, high) => { const s = surface(id, map), d = at(lat, lon); s.foot = d; const up = s.ground - s.level; expect(up).toBeGreaterThanOrEqual(low - 1e-6); expect(up).toBeLessThanOrEqual(high + 1e-6); });
    for (const [name, lat, lon] of [...places, ['a place of no name', 12, 20], ['another', -35, -65]] as [string, number, number][]) it(`comes down safely at ${name}`, () => {
      const g = surface(id, map), R = body(id).equatorialRadius, height = (d: V3) => g.heightAt(d), { s, w: world, run, tilt, slip } = setup(id, [1, 0, 0], arrivalHeight(body(id)), height, at(lat, lon)), local = () => { const { x, y, z } = world.states.get(id)!.axes, r = unit(s.fromHome(world)); return [dot(r, x), dot(r, y), dot(r, z)] as V3; };
      world.flat = () => flatNear(local(), R, height); world.airFrom = () => { g.foot = local(); return g.level; };
      world.slope = () => { g.foot = local(); const { x, y, z } = world.states.get(id)!.axes, [a, b, c] = g.faces; return [0, 1, 2].map((k) => x[k] * a + y[k] * b + z[k] * c) as unknown as V3; };
      expect(s.land(world)).toBe(true); let least = Infinity;
      run(900, HANDS_OFF, 1 / 20, () => { if (!s.landed && !s.pilot?.level && s.nearest.height < 60) least = Math.min(least, s.nearest.height); return !!s.landed || !!s.hull.lost; }); const e = s.events.find((k) => k.kind === 'landed');
      expect(s.landed).toBe(id); expect(e!.value).toBeLessThan(0.005); expect(s.hull.sound).toBe(1); expect(s.events.some((k) => k.kind === 'contact')).toBe(false); expect(least).toBeGreaterThan(0.8);
      run(1, HANDS_OFF, 1 / 20); expect(slip()).toBeLessThan(1e-6); const slope = steepness(local(), R, height); expect(tilt()).toBeGreaterThan(Math.cos(slope + 0.02)); expect(slope).toBeLessThan(name === 'Everest' ? 0.4 : FLAT + 0.02);
      expect(s.takeOff()).toBe(true); run(900, HANDS_OFF, 1 / 20, () => s.events.some((k) => k.kind === 'in orbit') || !!s.hull.lost); expect(s.hull.sound).toBe(1); expect(len(cross(s.fromHome(world), s.velocity))).toBeGreaterThan(0);
    });
  });
}
