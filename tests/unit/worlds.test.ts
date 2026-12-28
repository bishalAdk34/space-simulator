import { describe, expect, test } from 'vitest';
import textures from '../../public/data/textures.json';
import { BODIES, body } from '../../src/data/bodies';
import { LOOKS, RINGS } from '../../src/data/looks';
import { airTables, AIRS, transmittance } from '../../src/sim/atmosphere';

describe('how worlds look', () => {
  for (const b of BODIES.filter((x) => LOOKS[x.id])) test(`${b.name}: green albedo agrees with the fact sheet, and its maps exist`, () => {
    // Venus and the ice giants differ by up to a fifth between sources and wavelengths.
    expect(Math.abs(LOOKS[b.id].albedo[1] / b.geometricAlbedo - 1)).toBeLessThan(0.2);
    expect(textures).toHaveProperty(b.map!);
    if (LOOKS[b.id].slope) expect(textures).toHaveProperty(LOOKS[b.id].slope!);
  });
  test('rings lie outside Saturn and inside Titan’s orbit', () => { expect(RINGS.inner).toBeGreaterThan(body('saturn').equatorialRadius); expect(RINGS.outer).toBeLessThan(RINGS.to + 1); });
});
describe('other airs', () => {
  for (const [id, a] of Object.entries(AIRS)) test(`${id}: finite tables, never brighter than the light coming in`, () => {
    const t = airTables(a);
    expect([...t.transmit, ...t.multi, ...t.sky].every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    for (let c = 0; c < 3; c++) expect(a.mie[c]).toBeLessThanOrEqual(a.mieExtinction[c]);
  });
  test('dust dims Mars’s noon Sun by about a third; Titan’s ground gets little blue', () => {
    expect(transmittance(AIRS.mars, 0, 1)[1]).toBeCloseTo(Math.exp(-0.4), 1);
    expect(transmittance(AIRS.titan, 0, 1)[2]).toBeLessThan(0.02);
  });
});
