// Physical constants, one source comment per value.
// PFS = NASA Planetary Fact Sheet: https://nssdc.gsfc.nasa.gov/planetary/factsheet/<name>fact.html
import { ALL_GALAXIES, FAR } from './deep';
import { STARS } from './destinations';

export interface BodyData {
  id: string;
  name: string;
  kind: 'star' | 'planet' | 'dwarf' | 'moon' | 'hole' | 'galaxy';
  parent?: string;
  /** km */ equatorialRadius: number;
  /** km */ polarRadius: number;
  /** km */ meanRadius: number;
  /** km^3/s^2 */ gm: number;
  /** 10^24 kg */ mass: number;
  /** Visual geometric albedo */ geometricAlbedo: number;
  /** Texture base name in /public/textures */ map?: string;
}

export const BODIES: readonly BodyData[] = [
  {
    id: 'sun', name: 'Sun', kind: 'star', map: 'sun',
    equatorialRadius: 695700, // PFS sunfact: volumetric mean radius; the Sun is round to 0.00005
    polarRadius: 695700, // PFS sunfact: ellipticity 0.00005, treated as a sphere
    meanRadius: 695700, // PFS sunfact
    gm: 132712e6, // PFS sunfact
    mass: 1988400, // PFS sunfact
    geometricAlbedo: 0, // emits, does not reflect
  },
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', map: 'mercury',
    equatorialRadius: 2440.5, // PFS mercuryfact
    polarRadius: 2438.3, // PFS mercuryfact
    meanRadius: 2439.7, // PFS mercuryfact
    gm: 0.022032e6, // PFS mercuryfact
    mass: 0.3301, // PFS mercuryfact
    geometricAlbedo: 0.142, // PFS mercuryfact
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', map: 'venus',
    equatorialRadius: 6051.8, // PFS venusfact
    polarRadius: 6051.8, // PFS venusfact
    meanRadius: 6051.8, // PFS venusfact
    gm: 0.32486e6, // PFS venusfact
    mass: 4.8673, // PFS venusfact
    geometricAlbedo: 0.689, // PFS venusfact
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', map: 'earth_day',
    equatorialRadius: 6378.137, // PFS earthfact
    polarRadius: 6356.752, // PFS earthfact
    meanRadius: 6371.0, // PFS earthfact
    gm: 0.3986e6, // PFS earthfact
    mass: 5.9722, // PFS earthfact
    geometricAlbedo: 0.434, // PFS earthfact
  },
  {
    id: 'moon', name: 'Moon', kind: 'moon', parent: 'earth', map: 'moon',
    equatorialRadius: 1738.1, // PFS moonfact
    polarRadius: 1736.0, // PFS moonfact
    meanRadius: 1737.4, // PFS moonfact
    gm: 0.0049e6, // PFS moonfact
    mass: 0.07346, // PFS moonfact
    geometricAlbedo: 0.12, // PFS moonfact
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', map: 'mars',
    equatorialRadius: 3396.2, // PFS marsfact
    polarRadius: 3376.2, // PFS marsfact
    meanRadius: 3389.5, // PFS marsfact
    gm: 0.042828e6, // PFS marsfact
    mass: 0.64169, // PFS marsfact
    geometricAlbedo: 0.17, // PFS marsfact
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', map: 'jupiter',
    equatorialRadius: 71492, // PFS jupiterfact, 1 bar level
    polarRadius: 66854, // PFS jupiterfact
    meanRadius: 69911, // PFS jupiterfact
    gm: 126.687e6, // PFS jupiterfact
    mass: 1898.13, // PFS jupiterfact
    geometricAlbedo: 0.538, // PFS jupiterfact
  },
  {
    id: 'io', name: 'Io', kind: 'moon', parent: 'jupiter', map: 'io',
    equatorialRadius: 1821.5, // PFS joviansatfact, mean radius
    polarRadius: 1821.5, // PFS joviansatfact, mean radius
    meanRadius: 1821.5, // PFS joviansatfact
    gm: 5961.5, // derived: PFS mass 893.2e20 kg x G (CODATA 2018 6.6743e-11)
    mass: 0.08932, // PFS joviansatfact
    geometricAlbedo: 0.62, // PFS joviansatfact
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', parent: 'jupiter', map: 'europa',
    equatorialRadius: 1560.8, // PFS joviansatfact, mean radius
    polarRadius: 1560.8, // PFS joviansatfact, mean radius
    meanRadius: 1560.8, // PFS joviansatfact
    gm: 3203.7, // derived: PFS mass 480.0e20 kg x G (CODATA 2018)
    mass: 0.048, // PFS joviansatfact
    geometricAlbedo: 0.68, // PFS joviansatfact
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', parent: 'jupiter', map: 'ganymede',
    equatorialRadius: 2631.2, // PFS joviansatfact, mean radius
    polarRadius: 2631.2, // PFS joviansatfact, mean radius
    meanRadius: 2631.2, // PFS joviansatfact
    gm: 9890.6, // derived: PFS mass 1481.9e20 kg x G (CODATA 2018)
    mass: 0.14819, // PFS joviansatfact
    geometricAlbedo: 0.44, // PFS joviansatfact
  },
  {
    id: 'callisto', name: 'Callisto', kind: 'moon', parent: 'jupiter', map: 'callisto',
    equatorialRadius: 2410.3, // PFS joviansatfact, mean radius
    polarRadius: 2410.3, // PFS joviansatfact, mean radius
    meanRadius: 2410.3, // PFS joviansatfact
    gm: 7180.9, // derived: PFS mass 1075.9e20 kg x G (CODATA 2018)
    mass: 0.10759, // PFS joviansatfact
    geometricAlbedo: 0.19, // PFS joviansatfact
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', map: 'saturn',
    equatorialRadius: 60268, // PFS saturnfact, 1 bar level
    polarRadius: 54364, // PFS saturnfact, 1 bar level
    meanRadius: 58232, // PFS saturnfact
    gm: 37.931e6, // PFS saturnfact
    mass: 568.32, // PFS saturnfact
    geometricAlbedo: 0.499, // PFS saturnfact
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', parent: 'saturn', map: 'titan',
    equatorialRadius: 2574.7, // PFS saturniansatfact, mean radius
    polarRadius: 2574.7, // PFS saturniansatfact, mean radius
    meanRadius: 2574.7, // PFS saturniansatfact
    gm: 8978.1, // JPL Solar System Dynamics, satellite physical parameters
    mass: 0.13452, // PFS saturniansatfact
    geometricAlbedo: 0.22, // PFS saturniansatfact
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', map: 'uranus',
    equatorialRadius: 25559, // PFS uranusfact, 1 bar level
    polarRadius: 24973, // PFS uranusfact, 1 bar level
    meanRadius: 25362, // PFS uranusfact
    gm: 5.794e6, // PFS uranusfact
    mass: 86.811, // PFS uranusfact
    geometricAlbedo: 0.488, // PFS uranusfact
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', map: 'neptune',
    equatorialRadius: 24764, // PFS neptunefact, 1 bar level
    polarRadius: 24341, // PFS neptunefact, 1 bar level
    meanRadius: 24622, // PFS neptunefact
    gm: 6.8351e6, // PFS neptunefact
    mass: 102.409, // PFS neptunefact
    geometricAlbedo: 0.442, // PFS neptunefact
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', map: 'pluto',
    equatorialRadius: 1188, // PFS plutofact
    polarRadius: 1188, // PFS plutofact
    meanRadius: 1188, // PFS plutofact
    gm: 0.00087e6, // PFS plutofact
    mass: 0.01303, // PFS plutofact
    geometricAlbedo: 0.52, // PFS plutofact
  },
];

/** Has no sunlit side: a star, a black hole or a galaxy. */
export const sunless = (b: BodyData): boolean => b.kind === 'star' || b.kind === 'hole' || b.kind === 'galaxy';
export const body = (id: string): BodyData => {
  const b = BODIES.find((x) => x.id === id) ?? STARS.find((x) => x.id === id) ?? FAR.find((x) => x.id === id) ?? ALL_GALAXIES.find((x) => x.id === id);
  if (!b) throw new Error(`Unknown body: ${id}`);
  return b;
};
