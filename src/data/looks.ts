import type { V3 } from '../math/vec';

/**
 * How each world reflects light. Maps give the pattern; measured photometry gives brightness and overall colour, because map makers
 * tune colours for looks (Mars far too red, Neptune deep blue).
 *
 * `albedo` is the geometric albedo at a screen's red, green and blue (about 610, 540 and 460 nm).
 * MKP = Mallama, Krobusek & Pavlov 2017, "Comprehensive wide-band magnitudes and albedos for the planets", table 7 (arXiv 1609.05048),
 * read between its B (440 nm), V (550 nm) and Rc (641 nm) values.
 * BV = geometric albedo from the fact sheet, coloured by the B-V index against the Sun's 0.65; red carries on with half that slope.
 */
export interface Look {
  albedo: V3;
  /** Share of the map's own colour differences and contrast that is kept. */ vivid: number; contrast: number;
  /** For black-and-white maps, and Jupiter's brown belts: how much redder dark ground is than bright ground. */ ruddy?: number;
  /** 1 for bare dust like the Moon's, which stays bright to the edge; 0 for a matte or cloudy ball. */ lunar: number;
  /** Minnaert exponent of the matte part: 1 is plain matte, lower stays brighter towards the edge. */ k: number;
  /** Share of a turn the map starts from: USGS centres some moons on longitude 180. */ turn?: number;
  slope?: string;
  /** Close-up tile pack: true for colour, 'grey' for black and white. */ tiles?: true | 'grey';
  /** Map average over photographed ground only, where a large part is missing. */ mean?: V3;
  /** Brightness correction by colour for worlds seen through their own air, from tests/visual/worlds.mjs. */ gain?: V3;
}

const bv = (p: number, index: number): V3 => { const b = 10 ** (-0.4 * (index - 0.65)); return [p * b ** (-0.5 * 0.55), p * b ** 0.09, p * b ** 0.82]; };

export const LOOKS: Record<string, Look> = {
  mercury: { albedo: [0.153, 0.139, 0.112], vivid: 0.6, contrast: 1, lunar: 1, k: 1, slope: 'mercury_normal' }, // MKP
  venus: { albedo: [0.67, 0.685, 0.664], vivid: 0.25, contrast: 0.16, lunar: 0, k: 1, gain: [1.14, 1.15, 1.16] }, // MKP. To the eye the clouds are almost blank; the pattern in the map was recorded in ultraviolet.
  mars: { albedo: [0.223, 0.163, 0.103], vivid: 0.6, contrast: 1.15, lunar: 0.25, k: 0.8, slope: 'mars_normal', gain: [1.38, 1.4, 1.45] }, // MKP
  jupiter: { albedo: [0.521, 0.529, 0.46], vivid: 0.25, contrast: 1, ruddy: 1.8, lunar: 0, k: 0.95 }, // MKP
  saturn: { albedo: [0.555, 0.485, 0.368], vivid: 0.7, contrast: 0.7, lunar: 0, k: 0.9 }, // MKP, red from its R band: the authors suspect their Rc value (0.646), taken with the rings, is too high
  uranus: { albedo: [0.34, 0.481, 0.548], vivid: 0.3, contrast: 0.45, lunar: 0, k: 0.85 }, // MKP
  neptune: { albedo: [0.299, 0.431, 0.54], vivid: 0.06, contrast: 0.3, lunar: 0, k: 0.85 }, // MKP; agrees with the pale blue of Irwin et al. 2024
  io: { tiles: true, albedo: bv(0.62, 1.17), vivid: 0.4, contrast: 1, lunar: 0.3, k: 0.85 }, // BV, Morrison et al. 1974
  europa: { tiles: 'grey', albedo: bv(0.68, 0.88), vivid: 1, contrast: 1, ruddy: 1.1, lunar: 0.2, k: 0.85, turn: 0.5 }, // BV
  ganymede: { tiles: true, albedo: bv(0.44, 0.83), vivid: 0.5, contrast: 1, lunar: 0.5, k: 0.9, turn: 0.5 }, // BV
  callisto: { tiles: 'grey', albedo: bv(0.19, 0.86), vivid: 1, contrast: 1, ruddy: 0.25, lunar: 0.8, k: 1, turn: 0.5 }, // BV
  titan: { albedo: bv(0.22, 1.28), vivid: 1, contrast: 0.2, lunar: 0, k: 1, turn: 0.5 }, // BV
  pluto: { albedo: bv(0.52, 0.95), vivid: 0.8, contrast: 1, lunar: 0.3, k: 0.85, turn: 0.5, mean: [0.2503, 0.1791, 0.1585] }, // BV
};

/** Saturn's rings, km from its centre. The map runs evenly from FROM to TO: fitted to the inner edges of rings C (74,658) and B (91,975) and the outer edges of B (117,570), the Encke gap (133,589) and A (136,770). */
export const RINGS = { from: 69673, to: 141066, inner: 74500, outer: 140600 };
