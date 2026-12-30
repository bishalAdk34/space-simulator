import type { BodyData } from './bodies';

/**
 * Stars the ship can fly to. Place and brightness come from the HYG catalogue; the rest is measured, one source per value.
 * K17 = Kervella, Thévenin & Lovis 2017 (A&A 597 A137; Proxima: A&A 598 L7). AK21 = Akeson et al. 2021 (AJ 162 14).
 * B17 = Bond et al. 2017 (ApJ 840 70). M14 = Montargès et al. 2014 (A&A 572 A17). LM20 = Levesque & Massey 2020 (ApJL 891 L37).
 * J20 = Joyce et al. 2020 (ApJ 902 63). W17 = White et al. 2017 (MNRAS 471 2882). H17 = Habibi et al. 2017 (ApJ 847 120).
 * GR22 and EB23: see deep.ts, where the black holes that the last two circle are.
 */
export interface StarBody extends BodyData {
  kind: 'star';
  system: string;
  /** Hipparcos number, which finds the star in the catalogue. */ hip?: string;
  /** Absolute V magnitude, only where the catalogue lacks the star. */ absMag?: number;
  /** Surface temperature, K. */ teff: number;
  /** Strength of the drawn convection pattern, where telescopes have seen one. */ cells?: number;
  /** What is known, and what in the picture is not. */ known: string;
}

const SUN_KM = 695700, SUN_GM = 132712e6, SUN_MASS = 1988400;
const star = (id: string, name: string, system: string, radius: number, mass: number, teff: number, known: string, more: Partial<StarBody> = {}): StarBody =>
  ({ id, name, kind: 'star', system, equatorialRadius: radius * SUN_KM, polarRadius: radius * SUN_KM, meanRadius: radius * SUN_KM, gm: mass * SUN_GM, mass: mass * SUN_MASS, geometricAlbedo: 0, teff, known, ...more });

const PLAIN = 'Its size, temperature and brightness are measured. No telescope has seen its surface, so it is drawn plain.';
/** Betelgeuse's measured disc, 42.28 thousandths of an arcsecond (M14), at the catalogue's distance. 1 mas at 1 pc is 0.001 AU. */
const BETELGEUSE_RADII = ((42.28e-3 * 152.6718) / 2) * (149597870.7 / SUN_KM);

export const STARS: readonly StarBody[] = [
  star('rigil', 'Alpha Centauri A', 'alphacen', 1.2175 /* AK21 */, 1.0788 /* AK21 */, 5795 /* K17 */, PLAIN, { hip: '71683' }),
  star('toliman', 'Alpha Centauri B', 'alphacen', 0.8591 /* AK21 */, 0.9092 /* AK21 */, 5231 /* K17 */, PLAIN, { hip: '71681', parent: 'rigil' }),
  star('proxima', 'Proxima Centauri', 'alphacen', 0.1542 /* K17 */, 0.1221 /* K17 */, 3050 /* K17 */, `${PLAIN} At least one planet circles it, but nobody knows what it looks like, so it is not shown.`, { hip: '70890', parent: 'rigil' }),
  star('sirius', 'Sirius A', 'sirius', 1.7144 /* B17 */, 2.063 /* B17 */, 9845 /* B17 */, PLAIN, { hip: '32349' }),
  star('siriusb', 'Sirius B', 'sirius', 0.008098 /* B17 */, 1.018 /* B17 */, 25369 /* B17 */, `A white dwarf: more mass than the Sun in a ball smaller than Earth. ${PLAIN}`, { parent: 'sirius', absMag: 8.44 - 5 * Math.log10(2.6371 / 10) /* V 8.44: Holberg et al. 1998, at the catalogue distance */ }),
  star('betelgeuse', 'Betelgeuse', 'betelgeuse', BETELGEUSE_RADII, 17.75 /* J20: 16.5 to 19 */, 3600 /* LM20 */, 'Artist’s impression: telescopes see a few huge bright patches on its face, but these ones are made up. Its distance is uncertain by about a fifth, and its size with it.', { hip: '27989', cells: 1 }),
  star('alcyone', 'Alcyone, Pleiades', 'pleiades', 9.3 /* W17 */, 5.9 /* W17 */, 12258 /* W17 */, 'Brightest of the Pleiades. Its sisters are the bright stars around you. It spins fast, so it is really somewhat flattened, and a faint gas disc surrounds it. Neither is mapped, so neither is drawn.', { hip: '17702' }),
  star('s2', 'S2', 'sgra', 5.53 /* H17 */, 13.6 /* H17 */, 28513 /* H17 */, `${PLAIN} Dust hides its visible light from Earth, so its brightness is worked out from its size and temperature.`, { parent: 'sgra', absMag: -3.2 }),
  star('bh1star', 'Gaia BH1’s star', 'gaiabh1', 0.99 /* EB23 */, 0.93 /* EB23 */, 5850 /* EB23 */, PLAIN, { parent: 'gaiabh1', absMag: 4.75 /* 1.06 suns of light, EB23 */ }),
];

/** Orbit of the second star about the first, as seen from the Sun: size in arcseconds, angles in degrees, times in years. */
export interface Visual { a: number; e: number; i: number; node: number; peri: number; period: number; t0: number }
export const PAIRS: Record<string, { of: string; about: string; orbit: Visual }> = {
  alphacen: { about: 'rigil', of: 'toliman', orbit: { a: 17.493, e: 0.51947, i: 79.243, node: 205.073, peri: 231.519, period: 79.762, t0: 1955.564 } }, // AK21 table 8
  sirius: { about: 'sirius', of: 'siriusb', orbit: { a: 7.4957, e: 0.59142, i: 136.336, node: 45.4, peri: 149.161, period: 50.1284, t0: 1994.5715 } }, // B17 table 4
  sgra: { about: 'sgra', of: 's2', orbit: { a: 0.12495, e: 0.88441, i: 134.7, node: 228.19, peri: 66.25, period: 16.0455, t0: 2018.3789 } }, // GR22 table B.1; the period follows from its size and the mass
  gaiabh1: { about: 'gaiabh1', of: 'bh1star', orbit: { a: 1.4 * 2.09e-3, e: 0.451, i: 126.6, node: 97.8, peri: 12.8, period: 185.59 / 365.25, t0: 2016 - 1.1 / 365.25 } }, // EB23 table 1; 1 AU at 1000 pc is 0.001 arcseconds
};
