import type { BodyData } from './bodies';
import { cross, dot, fromRaDec, mul, add, sub, unit, type V3 } from '../math/vec';

/**
 * Places beyond the catalogue of stars: black holes and galaxies. One source per value.
 * GR22 = GRAVITY Collaboration 2022 (A&A 657 L12). EB23 = El-Badry et al. 2023 (MNRAS 518 1057). EHT19 = Event Horizon Telescope 2019, paper VI (ApJL 875 L6).
 * EHT22 = Event Horizon Telescope 2022, Sagittarius A* paper I (ApJL 930 L12). R19 = Reid et al. 2019 (ApJ 885 131). BHG16 = Bland-Hawthorn & Gerhard 2016 (ARA&A 54 529).
 * L21 = Li et al. 2021 (ApJ 920 84). B23 = Breuval et al. 2023 (ApJ 951 118). P19 = Pietrzyński et al. 2019 (Nature 567 200). M16 = McQuinn et al. 2016 (ApJ 826 21; AJ 152 144).
 */
interface Far { system: string; /** Right ascension and declination, degrees, and distance, parsecs. */ sky: readonly [number, number, number]; /** What is known, and what in the picture is not. */ known: string }

export interface HoleBody extends BodyData, Far {
  kind: 'hole';
  /** Glowing gas around it: which way it turns (the axis, J2000), how far out it shines in horizon radii, and how bright it is drawn. */
  gas?: { axis: V3; out: number; bright: number };
  /** Stars crowded round it: how many are drawn, and within how many parsecs. */ swarm?: { count: number; parsecs: number };
  /** How far the eyes open for the sky here, against the usual: less in the glare of a galaxy's middle. */ open: number;
}

export interface GalaxyShape {
  /** Absolute V magnitude, all of it. */ absMag: number;
  /** Share of the light in the round middle part. */ round: number;
  /** The flat part, kpc: how fast it thins outwards, and half how thick it is. */ disc: number; thick: number;
  /** The round part, kpc: size of its core, where it ends, how steeply it thins, and how flat it is. */ core: number; end: number; steep: number; flat: number;
  /** Bar in the middle: half its length in kpc, and its angle, radians. */ bar?: readonly [number, number];
  arms: { /** 0 for the measured arms of the Milky Way. */ count: number; /** degrees */ pitch: number; /** 0 to 1 */ strength: number; ragged: number };
  /** Rings of gas and young stars: radius and width in kpc, strength. */ ring?: readonly [number, number, number];
  /** How much dust, as optical depth seen from above. */ dust: number;
  /** Share of the flat part's light that comes from young blue stars. */ young: number;
  /** Way it turns about its axis: 1 or -1. */ turn: number;
}

export interface GalaxyBody extends BodyData, Far {
  kind: 'galaxy';
  /** Its own axes: z out of the disc, J2000. */ axes: { x: V3; y: V3; z: V3 };
  shape: GalaxyShape;
  /** Drawn, but not a destination. */ minor?: true;
}

const SUN_GM = 132712e6, SUN_MASS = 1988400, C = 299792.458, KPC = 3.0856775814913673e16;

/** Axes of a disc seen from the Sun: how far it is tipped from face-on, the direction of its long axis and of its far side on the sky, degrees from north through east. */
export function tipped(ra: number, dec: number, tilt: number, long: number, far: number): { x: V3; y: V3; z: V3 } {
  const d = fromRaDec(ra, dec), east = unit(cross([0, 0, 1], d)), north = cross(d, east), r = Math.PI / 180;
  const on = (pa: number): V3 => add(mul(north, Math.cos(pa * r)), mul(east, Math.sin(pa * r)));
  const z = unit(add(mul(d, -Math.cos(tilt * r)), mul(on(far), Math.sin(tilt * r)))), l = on(long), x = unit(sub(l, mul(z, dot(l, z))));
  return { x, y: cross(z, x), z };
}

/** Galactic centre, where Sagittarius A* is (Reid & Brunthaler 2004), at the distance of GR22. */
const CENTRE = [266.41683, -29.00781, 8277] as const;
/** The Milky Way's own axes: x from its centre to the Sun, z to the north galactic pole (IAU). */
export const MILKY_AXES = (() => { const z = fromRaDec(192.85948, 27.12825), s = mul(fromRaDec(CENTRE[0], CENTRE[1]), -1), x = unit(sub(s, mul(z, dot(s, z)))); return { x, y: cross(z, x), z }; })();

const hole = (id: string, name: string, system: string, suns: number, sky: Far['sky'], known: string, more: Partial<HoleBody>): HoleBody => {
  const R = (2 * suns * SUN_GM) / C ** 2;
  return { id, name, kind: 'hole', system, equatorialRadius: R, polarRadius: R, meanRadius: R, gm: suns * SUN_GM, mass: suns * SUN_MASS, geometricAlbedo: 0, sky, known, open: 1, ...more };
};
/** An axis tipped from the line to the Sun by so many degrees, towards a direction on the sky. */
const axis = (ra: number, dec: number, tilt: number, pa: number): V3 => tipped(ra, dec, tilt, pa + 90, pa).z;

const BENT = 'The bending of light is worked out for every point of the picture from Einstein’s equations, for a hole that does not spin.';
const RADIO = `${BENT} The gas really glows in radio waves, shown here in orange as in the telescope’s pictures. Its streaks are made up.`;
export const HOLES: readonly HoleBody[] = [
  hole('gaiabh1', 'Gaia BH1', 'gaiabh1', 9.62 /* EB23 */, [262.17120816, -0.58109202, 1000 / 2.09] /* EB23 */, `${BENT} Nothing falls in here, so there is no glow: only the sky shows where it is.`, {}),
  hole('sgra', 'Sagittarius A*', 'sgra', 4.297e6 /* GR22 */, CENTRE, `${RADIO} The stars crowding round are made up too, all but S2.`, { gas: { axis: axis(CENTRE[0], CENTRE[1], 30 /* EHT22: the models that fit best */, 0), out: 14, bright: 0.9 }, swarm: { count: 9000, parsecs: 3 }, open: 0.05 }),
  hole('m87hole', 'M87*', 'm87hole', 6.5e9 /* EHT19 */, [187.70593, 12.39112, 16.8e6] /* EHT19 */, `${RADIO} The great jet that leaves it is not drawn.`, { gas: { axis: axis(187.70593, 12.39112, 17 /* EHT19 */, 108), out: 14, bright: 1 }, swarm: { count: 3000, parsecs: 300 }, open: 0.03 }),
];

const galaxy = (id: string, name: string, kpc: number, suns: number, sky: Far['sky'], axes: GalaxyBody['axes'], shape: GalaxyShape, known = '', more: Partial<GalaxyBody> = {}): GalaxyBody =>
  ({ id, name, kind: 'galaxy', system: id, equatorialRadius: kpc * KPC, polarRadius: kpc * KPC, meanRadius: kpc * KPC, gm: suns * SUN_GM, mass: suns * SUN_MASS, geometricAlbedo: 0, sky, axes, shape, known, ...more });

const DRAWN = 'Its size, distance, tilt and light are measured. The clouds, knots and exact run of its arms are an artist’s impression, shown as a long exposure: to the eye it would be a faint grey glow, even from here.';
const none = { count: 2, pitch: 15, strength: 0, ragged: 0 };
/** A small round companion. */
const small = (id: string, kpc: number, absMag: number, core: number, flat: number, ra: number, dec: number, pc: number): GalaxyBody =>
  galaxy(id, id, kpc, 1e9, [ra, dec, pc], tipped(ra, dec, 50, 0, 90), { absMag, round: 1, disc: 1, thick: 0.3, core, end: kpc, steep: 1.35, flat, arms: none, dust: 0, young: 0, turn: 1 }, '', { minor: true });

export const ALL_GALAXIES: readonly GalaxyBody[] = [
  galaxy('milkyway', 'Milky Way', 15.3 /* 100,000 light years across */, 1.3e12 /* BHG16 */, CENTRE, MILKY_AXES,
    { absMag: -20.9 /* BHG16 */, round: 0.2, disc: 2.6 /* BHG16 */, thick: 0.3 /* BHG16 */, core: 0.42, end: 3.2, steep: 1.5, flat: 0.55, bar: [5 /* BHG16 */, 0.49 /* BHG16: 28° */], arms: { count: 0, pitch: 10, strength: 0.75, ragged: 0.5 }, dust: 1.1, young: 0.42, turn: -1 },
    'Nobody has ever seen this view. The arms run where radio telescopes have measured them (Reid and others, 2019), on our side of the centre. The far side is a guess, and so are the clouds and knots. It is shown as a long exposure.'),
  galaxy('lmc', 'Large Magellanic Cloud', 4.9, 1.4e11 /* Erkal et al. 2019 */, [80.89, -69.76, 49590] /* P19 */, tipped(80.89, -69.76, 34, 139, 49),
    { absMag: -18.1, round: 0.04, disc: 1.5, thick: 0.35, core: 0.5, end: 1.5, steep: 1.5, flat: 0.6, bar: [1.6, 0.6], arms: { count: 1, pitch: 22, strength: 0.4, ragged: 1 }, dust: 0.3, young: 0.6, turn: -1 }, DRAWN),
  galaxy('andromeda', 'Andromeda, M31', 23.3 /* 152,000 light years across: NASA */, 1.5e12, [10.6847, 41.269, 761000] /* L21 */, tipped(10.6847, 41.269, 77, 38, 128),
    { absMag: -21.6, round: 0.28, disc: 5.3, thick: 0.4, core: 0.45, end: 6, steep: 1.4, flat: 0.75, arms: { count: 2, pitch: 8, strength: 0.4, ragged: 0.7 }, ring: [10.5, 1.5, 0.75], dust: 1.3, young: 0.32, turn: 1 }, DRAWN),
  galaxy('triangulum', 'Triangulum, M33', 9.2 /* 60,000 light years across */, 5e11, [23.4621, 30.6599, 840000] /* B23 */, tipped(23.4621, 30.6599, 54, 23, 113),
    { absMag: -18.9, round: 0.02, disc: 1.9, thick: 0.25, core: 0.12, end: 0.8, steep: 1.5, flat: 0.8, arms: { count: 2, pitch: 32, strength: 0.6, ragged: 1 }, dust: 0.5, young: 0.62, turn: -1 }, DRAWN),
  galaxy('whirlpool', 'Whirlpool, M51', 11.7, 1.6e11 /* NASA */, [202.4696, 47.1952, 8.58e6] /* M16 */, tipped(202.4696, 47.1952, 22, 173, 83),
    { absMag: -21.3, round: 0.12, disc: 3.4, thick: 0.25, core: 0.25, end: 2, steep: 1.5, flat: 0.8, arms: { count: 2, pitch: 19, strength: 1, ragged: 0.35 }, dust: 1.6, young: 0.55, turn: 1 }, DRAWN),
  galaxy('sombrero', 'Sombrero, M104', 15.3, 8e11 /* NASA */, [189.9976, -11.6231, 9.55e6] /* M16 */, tipped(189.9976, -11.6231, 84, 90, 0),
    { absMag: -22, round: 0.72, disc: 3.8, thick: 0.25, core: 0.4, end: 13, steep: 1.25, flat: 0.7, arms: { count: 2, pitch: 6, strength: 0.12, ragged: 0.3 }, ring: [10.8, 1.3, 1], dust: 1.3, young: 0.12, turn: 1 }, DRAWN),
  galaxy('m87', 'Virgo A, M87', 18.4 /* 120,000 light years across */, 2.4e12, [187.70593, 12.39112, 16.8e6] /* EHT19 */, tipped(187.70593, 12.39112, 60, 155, 65),
    { absMag: -22.6, round: 1, disc: 5, thick: 1, core: 0.75, end: 45, steep: 1.3, flat: 0.88, arms: none, dust: 0, young: 0, turn: 1 }, 'A ball of old stars without arms or gas clouds. Its thousands of star clusters and its jet are not drawn. Shown as a long exposure.'),
  small('smc', 2.8, -16.8, 0.9, 0.6, 13.187, -72.829, 62440), small('m32', 1, -16.4, 0.05, 0.85, 10.6743, 40.8652, 765000), small('m110', 2.5, -16.5, 0.35, 0.55, 10.092, 41.6853, 790000), small('ngc5195', 4, -20.2, 0.22, 0.8, 202.4983, 47.2661, 8.59e6),
];
export const GALAXIES = ALL_GALAXIES.filter((g) => !g.minor);
/** Everything out there one can fly to. */
export const FAR: readonly (HoleBody | GalaxyBody)[] = [...HOLES, ...GALAXIES];

/** Spiral arms of the Milky Way (R19, table 2), by angle from the Sun's side, growing the way the disc turns: angle and radius (kpc) of the bend, pitch before and after it, width, and how bright they are drawn. */
export const MILKY_ARMS: readonly (readonly [number, number, number, number, number, number])[] = [
  [15, 3.52, -4.2, -4.2, 0.18, 0.3], [18, 4.46, -1, 19.5, 0.14, 0.55], [23, 4.91, 14.1, 12.1, 0.23, 1], [24, 6.04, 17.1, 1, 0.27, 0.65], [9, 8.26, 11.4, 11.4, 0.31, 0.45], [40, 8.87, 10.3, 8.7, 0.35, 1], [18, 12.24, 3, 9.4, 0.65, 0.6],
];
