import { describe, expect, it } from 'vitest';
import { angle, type V3 } from '../../src/math/vec';
import { DryLand } from '../../src/render/land';
import { body } from '../../src/data/bodies';
import { airDensity, bottomless } from '../../src/sim/hull';

const W = 1024, H = 512, at = (lat: number, lon: number): V3 => { const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
/** All sea, but for one island from 10 to 20 north and 30 to 50 east, and one lone dry spot. */
const wet = new Uint8Array(W * H).fill(255);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const lat = 90 - ((j + 0.5) / H) * 180, lon = ((i + 0.5) / W) * 360 - 180; if (lat > 10 && lat < 20 && lon > 30 && lon < 50) wet[j * W + i] = 0; }
wet[Math.floor(H / 2) * W + Math.floor(W / 2)] = 0;

describe('dry land', () => {
  const land = new DryLand(wet);
  it('tells land from sea', () => { expect(land.at(at(15, 40))).toBe(true); expect(land.at(at(-15, 40))).toBe(false); expect(land.at(at(15, -40))).toBe(false); expect(land.at(at(90, 0))).toBe(false); });
  it('finds the near shore from the sea, a little inland', () => { const p = land.nearest(at(15, 20))!; expect(land.at(p)).toBe(true); const lon = (Math.atan2(p[1], p[0]) * 180) / Math.PI; expect(lon).toBeGreaterThan(30.35); expect(lon).toBeLessThan(31.5); });
  it('does not take a spot too small to hit', () => expect((angle(land.nearest(at(0, 0))!, at(0, 0)) * 180) / Math.PI).toBeGreaterThan(20));
  it('stays put over land', () => expect(land.nearest(at(15, 40))).toBeNull());
});
describe('the air of Venus', () => {
  const v = body('venus');
  it('has ground below it', () => expect(bottomless(v)).toBe(false));
  it('weighs 65 kg per cubic metre at the ground, 0.21 at the cloud tops, and never jumps', () => { expect(airDensity(v.id, 0)).toBeCloseTo(65, 1); expect(airDensity(v.id, 65)).toBeCloseTo(0.21, 2); for (let h = 0; h < 120; h++) expect(airDensity(v.id, h + 1) / airDensity(v.id, h)).toBeGreaterThan(0.8); });
});
