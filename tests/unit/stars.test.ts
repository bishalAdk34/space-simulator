import { Constellation } from 'astronomy-engine';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { parseStars, starPosition, type StarName } from '../../src/data/stars';
import { angle, dot, fromRaDec, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { apparentMag, SUN_ABS_MAG } from '../../src/sim/photometry';
import { DEG } from '../../src/sim/units';

const file = readFileSync('public/data/stars.bin');
const cat = parseStars(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
const names: StarName[] = JSON.parse(readFileSync('public/data/star-names.json', 'utf8'));
const star = (n: string) => { const s = names.find((x) => x.name === n); if (!s) throw new Error(n); return s; };
const pos = (n: string) => starPosition(cat, star(n).i);

// J2000 right ascension (h, m, s), declination (d, m, s), V magnitude: SIMBAD / Bright Star Catalogue values.
const CHART: Record<string, [string, [number, number, number], [number, number, number], number][]> = {
  Orion: [
    ['Betelgeuse', [5, 55, 10.3], [7, 24, 25], 0.5], ['Rigel', [5, 14, 32.3], [-8, 12, 6], 0.13], ['Bellatrix', [5, 25, 7.9], [6, 20, 59], 1.64],
    ['Mintaka', [5, 32, 0.4], [0, -17, 57], 2.23], ['Alnilam', [5, 36, 12.8], [-1, 12, 7], 1.7], ['Alnitak', [5, 40, 45.5], [-1, 56, 34], 1.77], ['Saiph', [5, 47, 45.4], [-9, 40, 11], 2.09],
  ],
  'Ursa Major': [
    ['Dubhe', [11, 3, 43.7], [61, 45, 4], 1.79], ['Merak', [11, 1, 50.5], [56, 22, 57], 2.37], ['Phecda', [11, 53, 49.8], [53, 41, 41], 2.44], ['Megrez', [12, 15, 25.6], [57, 1, 57], 3.31],
    ['Alioth', [12, 54, 1.7], [55, 57, 35], 1.77], ['Mizar', [13, 23, 55.5], [54, 55, 31], 2.27], ['Alkaid', [13, 47, 32.4], [49, 18, 48], 1.86],
  ],
};
const deg = ([d, m, s]: [number, number, number]) => (d < 0 ? d - m / 60 - s / 3600 : d + m / 60 + (m < 0 ? -s : s) / 3600);

describe('catalogue', () => {
  test('holds every HYG star except the Sun', () => { expect(cat.total).toBeGreaterThan(119000); expect(cat.total).toBeLessThan(120000); });
  test('backdrop stars are directions only and never offered as places', () => {
    expect(cat.real).toBeLessThan(cat.total);
    for (let i = cat.real; i < cat.total; i += 50) expect(len(starPosition(cat, i))).toBeCloseTo(1, 3);
    expect(names.filter((n) => n.i >= cat.real).every((n) => n.dist === null)).toBe(true);
  });
  test('magnitude from distance and absolute magnitude agrees with the sky', () => {
    for (const n of names) if (n.dist !== null) expect(Math.abs(apparentMag(cat.mag[n.i], len(starPosition(cat, n.i))) - n.mag)).toBeLessThan(0.02);
  });
});

describe.each(Object.entries(CHART))('%s from Earth', (_, list) => {
  test.each(list)('%s', (name, ra, dec, mag) => {
    expect(angle(pos(name), fromRaDec(deg(ra) * 15, deg(dec))) / DEG * 60).toBeLessThan(1);
    expect(Math.abs(star(name).mag - mag)).toBeLessThan(0.15);
  });
});

describe('from Alpha Centauri', () => {
  const here = pos('Rigil Kentaurus');
  test('the Sun is a star of about magnitude 0.4', () => expect(apparentMag(SUN_ABS_MAG, len(here))).toBeCloseTo(0.4, 0.9));
  test('the Sun is in Cassiopeia', () => {
    const d = unit(mul(here, -1)), ra = (Math.atan2(d[1], d[0]) / DEG + 360) % 360;
    expect(Constellation(ra / 15, Math.asin(d[2]) / DEG).symbol).toBe('Cas');
  });
  test('near stars shift and far ones do not', () => {
    const shift = (n: string) => angle(pos(n), sub(pos(n), here)) / DEG;
    expect(shift('Sirius')).toBeGreaterThan(20);
    expect(shift('Alnilam')).toBeLessThan(0.5);
  });
});

describe('Milky Way panorama', () => {
  test('is brightest towards Sagittarius and lies along the galactic plane', async () => {
    const { data, info } = await sharp('public/textures/milkyway_2k.jpg').resize(720, 360).greyscale().raw().toBuffer({ resolveWithObject: true });
    const pole = fromRaDec(192.859, 27.128); // IAU north galactic pole, J2000
    let plane = 0, np = 0, poles = 0, nq = 0; const centre: number[] = [], anti: number[] = [];
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const d: V3 = fromRaDec((0.5 - (x + 0.5) / info.width) * 360, (0.5 - (y + 0.5) / info.height) * 180), v = (data[y * info.width + x] / 255) ** 2, b = Math.abs(Math.asin(dot(d, pole)) / DEG);
      const w = Math.cos(Math.asin(d[2]));
      if (b < 8) { plane += v * w; np += w; } else if (b > 60) { poles += v * w; nq += w; }
      if (b < 10 && angle(d, fromRaDec(266.4, -28.94)) < 12 * DEG) centre.push(v);
      if (b < 10 && angle(d, fromRaDec(86.4, 28.94)) < 12 * DEG) anti.push(v);
    }
    const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
    expect(plane / np).toBeGreaterThan(4 * (poles / nq));
    expect(mean(centre)).toBeGreaterThan(3 * mean(anti));
  });
});
