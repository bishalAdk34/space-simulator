import { describe, expect, it } from 'vitest';
import { around } from '../../src/render/photos';

const at = (lat: number, lon: number): [number, number] => [lon / 360 + 0.5, lat / 180 + 0.5];

describe('satellite photos', () => {
  it('asks first for the square under the ship', () => {
    const { squares } = around(13, ...at(48.86, 2.35)), n = 2 ** 13;
    expect([squares[0].x, squares[0].y]).toEqual([Math.floor((182.35 / 360) * 2 * n), Math.floor((41.14 / 180) * n)]);
  });

  it('gives every square its own slot, everywhere on the globe', () => {
    for (const z of [9, 11, 13]) for (const [lat, lon] of [[0, 0], [27.7, 85.3], [-33, -179.999], [12, 179.999], [89.99, 40], [-89.99, -40]]) {
      const { squares, at: [x, y] } = around(z, ...at(lat, lon));
      expect(new Set(squares.map((s) => s.slot)).size).toBe(64);
      for (const s of squares) { expect(s.x).toBeGreaterThanOrEqual(0); expect(s.x).toBeLessThan(2 ** (z + 1)); expect(s.y).toBeGreaterThanOrEqual(0); expect(s.y).toBeLessThan(2 ** z); }
      expect(x).toBeGreaterThanOrEqual(3.5); expect(x).toBeLessThanOrEqual(4.5); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(8);
    }
  });

  it('keeps a square in its slot while the ship moves', () => {
    const a = around(13, ...at(10, 20)).squares, b = new Map(around(13, ...at(10.03, 20.03)).squares.map((s) => [`${s.x},${s.y}`, s.slot]));
    const shared = a.filter((s) => b.has(`${s.x},${s.y}`));
    expect(shared.length).toBeGreaterThan(30);
    for (const s of shared) expect(b.get(`${s.x},${s.y}`)).toBe(s.slot);
  });
});
