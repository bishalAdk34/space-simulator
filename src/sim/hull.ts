import type { BodyData } from '../data/bodies';
import { sunless } from '../data/bodies';
import { STARS } from '../data/destinations';

/** What the hull can take. The ship is invented, so these are chosen; the heat, air and loads it meets are real. */
export const HULL_LIMIT = 2200; // K. For comparison, Parker Solar Probe's shield is made for 1,650 K (NASA); this is set so that a shallow entry from low orbit, near 2,000 K, can be lived through
export const HULL_CAUTION = 1500;
/** Where the autopilot stops at a star, K. */
const COMFORT = 1400;
export const LOAD_LIMIT = 12; // g
/** Seconds the skin takes to follow a change of heat. */
const SKIN = 6;

const SIGMA = 5.670374e-8; // W/m^2/K^4, CODATA 2018
const SUN_TEFF = 5772; // K, NASA sunfact
const teff = (b: BodyData): number => STARS.find((s) => s.id === b.id)?.teff ?? SUN_TEFF;

/** Heat from a star, W/m^2 facing it. `d` is from its centre, km. */
export const starHeat = (b: BodyData, d: number): number => SIGMA * teff(b) ** 4 * (b.meanRadius / Math.max(d, b.meanRadius)) ** 2;
/** Temperature the skin settles at: it takes heat in on one side and gives it off all round. */
export const settles = (star: number, entry: number): number => ((star / 4 + entry) / SIGMA) ** 0.25;
/** Distance from a star's centre at which the skin settles at a temperature, km. */
export const heatRadius = (b: BodyData, kelvin: number): number => Math.max(b.meanRadius, (b.meanRadius / 2) * (teff(b) / kelvin) ** 2);
export const safeRadius = (b: BodyData): number => heatRadius(b, COMFORT);

/** Air as the ship meets it: density at the level heights are measured from, kg/m^3; how fast it thins, km; heating constant of the gas. */
interface Breath { density: number; height: number; k: number; /** Nothing solid at that level: below it lie only cloud and pressure. */ deep?: true; /** Where it thins faster from some height on, km. */ upper?: { from: number; height: number } }
// PFS = NASA Planetary Fact Sheets (surface or 1 bar density, scale height). Heating: Sutton & Graves 1971, NASA TR R-376, SI units.
const AIR_K = 1.7415e-4, CO2_K = 1.9027e-4, H2_K = 0.6556e-4;
export const BREATH: Record<string, Breath> = {
  earth: { density: 1.217, height: 7.25, k: AIR_K }, // PFS; the height is the mean up to 60 km, where entry happens, in the US Standard Atmosphere 1976
  mars: { density: 0.016, height: 11, k: CO2_K }, // PFS
  venus: { density: 65, height: 11.35, k: CO2_K, upper: { from: 65, height: 5 } }, // PFS at the ground; the height is the mean up to the cloud tops at 65 km, where 0.1 bar and 243 K give 0.21 (Venus International Reference Atmosphere)
  titan: { density: 5.2, height: 40, k: AIR_K }, // from 1.47 bar and 94 K at the ground (Huygens, Fulchignoni et al. 2005); height is the mean up to 500 km
  jupiter: { density: 0.16, height: 27, k: H2_K, deep: true }, // PFS, 1 bar
  saturn: { density: 0.19, height: 59.5, k: H2_K, deep: true }, // PFS, 1 bar
  uranus: { density: 0.42, height: 27.7, k: H2_K, deep: true }, // PFS, 1 bar
  neptune: { density: 0.45, height: 19.7, k: H2_K, deep: true }, // PFS, 1 bar
};
const VACUUM = 1e-10; // kg/m^3: thinner than this does nothing worth counting
/** Air density at a height, kg/m^3. */
export function airDensity(id: string, height: number): number {
  const a = BREATH[id];
  if (!a) return 0;
  const h = Math.max(0, height), over = a.upper ? Math.max(0, h - a.upper.from) : 0, d = a.density * Math.exp(-(h - over) / a.height - (over ? over / a.upper!.height : 0));
  return d < VACUUM ? 0 : d;
}
/** No ground to land on: a star, or a world of cloud. */
export const bottomless = (b: BodyData): boolean => sunless(b) || !!BREATH[b.id]?.deep;

/** Mass per area against the wind, kg/m^2: as Apollo's capsule, about 5.5 t behind a shield 3.9 m wide with drag 1.3. */
const BALLAST = 355;
/** Slowing by the air, km/s^2, at `v` km/s. */
export const drag = (density: number, v: number): number => (density * (v * 1000) ** 2) / (2 * BALLAST) / 1000;
/** Heat from pushing through the air, W/m^2, for a nose about 1 m round. */
export const entryHeat = (id: string, density: number, v: number): number => (BREATH[id]?.k ?? 0) * Math.sqrt(density) * (v * 1000) ** 3;

export type Loss = 'heat' | 'load' | 'crash' | 'deep' | 'struck' | 'tide' | 'hole';
export const LOSS_TEXT: Record<Loss, string> = { heat: 'The hull burned through', load: 'The hull broke up under the strain', tide: 'The tide of the black hole pulled the ship apart', hole: 'The ship crossed the horizon. Nothing comes back from there', struck: 'The ship took too many hits', crash: 'The ship hit the ground too fast', deep: 'The ship sank into depths that crush any hull' };

/** Condition of the ship. */
export class Hull {
  /** 1 is sound, 0 is lost. */ sound = 1;
  /** Skin temperature, K. */ skin = 280;
  /** Load on ship and crew, in g. */ load = 0;
  /** Part of that load that comes from a black hole's tide, g. */ tide = 0;
  /** Heat from pushing through air, W/m^2. */ entry = 0;
  lost: Loss | null = null;

  hurt(amount: number, why: Loss): void { if (this.lost || amount <= 0) return; this.sound = Math.max(0, this.sound - amount); if (this.sound === 0) this.lost = why; }
  reset(): void { this.sound = 1; this.skin = 280; this.load = this.entry = this.tide = 0; this.lost = null; }

  /** `seconds` is how long passed for the ship; damage is felt in the pilot's own time. */
  update(dt: number, seconds: number, star: number): void {
    this.skin += (settles(star, this.entry) - this.skin) * (1 - Math.exp(-seconds / SKIN));
    const over = this.skin / HULL_LIMIT - 1, strain = this.load - LOAD_LIMIT;
    if (over > 0) this.hurt(dt * (0.05 + 1.5 * over), 'heat');
    if (strain > 0) this.hurt(dt * 0.08 * strain, this.tide > this.load / 2 ? 'tide' : 'load');
    // The crew patches things up once all is calm.
    if (!this.lost && this.skin < HULL_CAUTION && this.load < 4) this.sound = Math.min(1, this.sound + dt / 120);
  }
  /** A knock at `v` km/s. A firm landing does nothing; about 50 m/s ends the flight. */
  knock(v: number): void { this.hurt((v * 1000 - 8) / 40, 'crash'); }
}
