import type { V3 } from '../math/vec';

export interface StarName {
  i: number; name?: string; bf?: string; con: string; hip?: string; sp?: string;
  mag: number; ci: number | null; /** parsecs; null when HYG has no usable parallax */ dist: number | null;
}

export interface StarCatalogue {
  /** Stars with real distances, sorted by brightness from Earth. The rest are sky backdrop only. */
  real: number;
  total: number;
  /** Parsecs for real stars; unit direction for backdrop stars. */
  position: Float32Array;
  /** Absolute magnitude for real stars; apparent magnitude for backdrop stars. */
  mag: Float32Array;
  /** B-V, or NaN where the catalogue has none. */
  bv: Float32Array;
}

export function parseStars(buf: ArrayBuffer): StarCatalogue {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x53545231) throw new Error('stars.bin: bad header');
  const real = v.getUint32(4, true), total = real + v.getUint32(8, true);
  const position = new Float32Array(total * 3), mag = new Float32Array(total), bv = new Float32Array(total);
  for (let i = 0, o = 16; i < total; i++, o += 16) {
    for (let j = 0; j < 3; j++) position[i * 3 + j] = v.getFloat32(o + j * 4, true);
    mag[i] = v.getInt16(o + 12, true) / 1000;
    const c = v.getInt16(o + 14, true);
    bv[i] = c === 32767 ? NaN : c / 1000;
  }
  return { real, total, position, mag, bv };
}

export const starPosition = (c: StarCatalogue, i: number): V3 =>
  [c.position[i * 3], c.position[i * 3 + 1], c.position[i * 3 + 2]];
