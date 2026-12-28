import { AU_KM, PC_KM } from './units';

/** Illuminance of a V = 0 star outside the atmosphere, lux (Allen's Astrophysical Quantities, 4th ed.). */
export const MAG0_LUX = 2.54e-6;
/** Apparent V magnitude of the Sun at 1 AU (NASA Sun Fact Sheet). */
export const SUN_MAG = -26.74;
/** The same Sun moved to 10 pc. NASA rounds this to +4.83. */
export const SUN_ABS_MAG = SUN_MAG + 5 * Math.log10((10 * PC_KM) / AU_KM);

export const luxFromMag = (m: number): number => MAG0_LUX * 10 ** (-0.4 * m);
export const magFromLux = (e: number): number => -2.5 * Math.log10(e / MAG0_LUX);
export const apparentMag = (absMag: number, parsecs: number): number => absMag + 5 * Math.log10(parsecs / 10);
export const sunLux = (km: number): number => luxFromMag(SUN_MAG) * (AU_KM / km) ** 2;

/** Light from a star of a given absolute magnitude, lux. */
export const starLux = (absMag: number, km: number): number => luxFromMag(apparentMag(absMag, km / PC_KM));
/** Mean surface luminance of a star, cd/m^2. */
export const starLuminance = (absMag: number, radiusKm: number): number => starLux(absMag, PC_KM) / (Math.PI * (radiusKm / PC_KM) ** 2);
/**
 * How much darker a star's edge is than its middle, by colour (610, 540, 460 nm): 0 is an even disc, 1 a black edge.
 * Grey atmosphere (Eddington): temperature^4 = 3/4 Teff^4 (depth + 2/3), and we see down to a depth equal to the cosine of the angle.
 */
export const edgeDarkening = (teff: number): [number, number, number] => [610, 540, 460].map((nm) => {
  const light = (depth: number) => 1 / Math.expm1(1.4387769e7 / nm / (teff * (0.75 * (depth + 2 / 3)) ** 0.25));
  return 1 - light(0) / light(1);
}) as [number, number, number];

/** Mean surface luminance of the Sun, cd/m^2: its light divided by its solid angle. */
export const sunLuminance = (radiusKm: number): number => sunLux(AU_KM) / (Math.PI * (radiusKm / AU_KM) ** 2);

/** Brightness of a matte sphere at phase angle `a`, relative to full. */
export const lambertPhase = (a: number): number => (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;

/** Light reaching the viewer from a sunlit sphere, lux. */
export const reflectedLux = (albedo: number, radius: number, sunDist: number, viewDist: number, phase: number): number =>
  albedo * sunLux(sunDist) * (radius / viewDist) ** 2 * lambertPhase(phase);

/** Effective temperature from B-V (Ballesteros 2012, EPL 97, 34008). */
export const temperatureFromBV = (bv: number): number => 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
