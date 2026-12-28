/**
 * How the Moon dims away from full, in magnitudes: Allen's Astrophysical Quantities, 0.026|a| + 4e-9 a^4 with a in degrees.
 * It is far steeper than a matte ball, because dust hides its own shadows only when the Sun is behind the viewer.
 */
export const lunarPhase = (a: number): number => { const d = Math.min(150, (Math.abs(a) * 180) / Math.PI); return 10 ** (-0.4 * (0.026 * d + 4e-9 * d ** 4)); };

/** GLSL: brightness of Moon ground relative to sunlight/pi. Lommel-Seeliger, scaled so the whole disc follows the curve above. */
export const MOON_GLSL = /* glsl */ `
  float moonGround(float mu0, float mu, float cosPhase) {
    float a = min(acos(clamp(cosPhase, -1.0, 1.0)), 2.618), d = degrees(a), d2 = d * d;
    float curve = pow(10.0, -0.4 * (0.026 * d + 4.0e-9 * d2 * d2));
    float disc = a < 0.01 ? 1.0 : 1.0 - sin(0.5 * a) * tan(0.5 * a) * log(1.0 / tan(0.25 * a));
    return 2.0 * mu0 / max(mu0 + mu, 1e-4) * curve / max(disc, 0.01);
  }`;
