import type { V3 } from '../math/vec';

// Earth's air as three gases: molecules (Rayleigh), haze (Mie) and ozone. Coefficients at sea level, per km, for
// red, green and blue. Base values: Hillaire 2020 "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", table 1,
// after Bruneton & Neyret 2008, given there at 680, 550 and 440 nm. A screen's red, green and blue centre on about
// 615, 535 and 445 nm, so Rayleigh is moved there by the inverse fourth power of wavelength, and ozone by the shape of its
// Chappuis band, which peaks near 600 nm. Without this, ozone takes out green instead of orange and the limb turns purple.
export interface Air {
  radius: number; top: number;
  rayleigh: V3; rayleighHeight: number;
  /** Scattering and total loss by haze or dust, by colour. */ mie: V3; mieExtinction: V3; mieHeight: number;
  /** Thin upper haze: share of the ground value, and its own scale height. */ mieTail: [number, number];
  /** How strongly haze throws light forwards, by colour. */ mieG: V3;
  ozone: V3; ozoneCentre: number; ozoneWidth: number;
  ground: number;
  /** Angular width of the Sun there, radians. */ sunWidth: number;
}

export const EARTH_AIR: Air = {
  radius: 6378.137, top: 100,
  rayleigh: [8.67e-3, 15.14e-3, 31.63e-3], rayleighHeight: 8,
  mie: [3.996e-3, 3.996e-3, 3.996e-3], mieExtinction: [4.44e-3, 4.44e-3, 4.44e-3], mieHeight: 1.2, mieG: [0.8, 0.8, 0.8],
  mieTail: [0.05, 7], // a thin remainder reaching the stratosphere, which whitens the limb near the Sun
  ozone: [2.5e-3, 1.5e-3, 0.09e-3], ozoneCentre: 25, ozoneWidth: 15,
  ground: 0.3, sunWidth: 0.0093,
};

const NONE = { ozone: [0, 0, 0] as V3, ozoneCentre: 0, ozoneWidth: 1 };
/**
 * Air of the other worlds. Gas scattering follows from surface pressure, gravity and the fourth power of wavelength; dust and
 * haze depths are rounded from spacecraft measurements. How white or orange the haze is (scattering against total loss) is set so
 * that the whole disc has its measured brightness in each colour: tests/visual/worlds.mjs checks this.
 */
export const AIRS: Record<string, Air> = {
  // Cloud tops near 65 km hide everything below, so the "ground" is the cloud deck. Above it, a haze with a 4 to 5 km scale height (Venus Express, Wilquet et al. 2009).
  venus: { radius: 6116.8, top: 45, rayleigh: [0.6e-3, 1.0e-3, 2.2e-3], rayleighHeight: 4.5, mie: [0.04, 0.04, 0.0395], mieExtinction: [0.04, 0.04, 0.04], mieHeight: 4.5, mieTail: [0, 1], mieG: [0.72, 0.72, 0.72], ...NONE, ground: 0.8, sunWidth: 0.0129 },
  // 6 mbar of carbon dioxide and fine dust: optical depth about 0.4 in a calm season, scale height 11 km (Mars Exploration Rovers, Lemmon et al. 2004, 2015). Dust absorbs blue, but scatters it more tightly forwards, which is why sunsets there are blue.
  mars: { radius: 3396.2, top: 90, rayleigh: [0.1e-3, 0.17e-3, 0.36e-3], rayleighHeight: 11.1, mie: [0.034, 0.031, 0.0265], mieExtinction: [0.036, 0.036, 0.036], mieHeight: 11.1, mieTail: [0.004, 30], mieG: [0.66, 0.72, 0.82], ...NONE, ground: 0.2, sunWidth: 0.0061 },
  // 1.5 bar of nitrogen under a deep orange haze with a 45 to 65 km scale height and a thin detached layer far above (Huygens DISR, Tomasko et al. 2008; Cassini ISS).
  titan: { radius: 2574.7, top: 520, rayleigh: [6e-3, 10.5e-3, 22e-3], rayleighHeight: 21, mie: [0.0528, 0.079, 0.1285], mieExtinction: [0.058, 0.092, 0.17], mieHeight: 50, mieTail: [0.0012, 130], mieG: [0.62, 0.62, 0.62], ...NONE, ground: 0.15, sunWidth: 0.00098 },
  // A trace of nitrogen and blue haze reaching 200 km, optical depth 0.013 (New Horizons, Gladstone et al. 2016).
  pluto: { radius: 1188, top: 230, rayleigh: [0, 0, 0], rayleighHeight: 50, mie: [0.17e-3, 0.235e-3, 0.36e-3], mieExtinction: [0.18e-3, 0.245e-3, 0.37e-3], mieHeight: 50, mieTail: [0, 1], mieG: [0.55, 0.55, 0.55], ...NONE, ground: 0.5, sunWidth: 0.00028 },
};

export const haze = (a: Air, h: number) => Math.exp(-h / a.mieHeight) + a.mieTail[0] * Math.exp(-h / a.mieTail[1]);

const density = (a: Air, h: number) => ({
  r: Math.exp(-h / a.rayleighHeight), m: haze(a, h), o: Math.max(0, 1 - Math.abs(h - a.ozoneCentre) / a.ozoneWidth),
});

/** Distance to the ground or the top of the air from height h, looking at cosine mu from straight up. */
export function reach(a: Air, h: number, mu: number): { distance: number; ground: boolean } {
  const r = a.radius + h, b = r * mu, g = b * b - h * (r + a.radius);
  if (mu < 0 && g >= 0) return { distance: -b - Math.sqrt(g), ground: true };
  const t = a.radius + a.top;
  return { distance: -b + Math.sqrt(Math.max(0, b * b + (t - r) * (t + r))), ground: false };
}

/** Fraction of light that survives from height h to space (straight line, ignoring the ground). */
export function transmittance(a: Air, h: number, mu: number, steps = 48): V3 {
  const r = a.radius + h, t = a.radius + a.top, b = r * mu, d = -b + Math.sqrt(Math.max(0, b * b + (t - r) * (t + r)));
  let R = 0, M = 0, O = 0;
  for (let i = 0; i < steps; i++) {
    const s = (d * (i + 0.5)) / steps, q = density(a, Math.max(0, Math.sqrt(r * r + s * s + 2 * b * s) - a.radius));
    R += q.r; M += q.m; O += q.o;
  }
  const k = d / steps;
  return [0, 1, 2].map((c) => Math.exp(-k * (a.rayleigh[c] * R + a.mieExtinction[c] * M + a.ozone[c] * O))) as unknown as V3;
}

export interface AirTables {
  /** Transmittance to space: x = view cosine, y = height. */ transmit: Float32Array; tw: number; th: number;
  /** Light scattered more than once, per unit sunlight: x = Sun cosine, y = height. */ multi: Float32Array; mw: number; mh: number;
  /** Skylight on level ground per unit sunlight, by Sun cosine. */ sky: Float32Array;
}

const HORIZON = 0.35; // cosine range is squeezed around the horizon, where it matters
/** Cosine of the geometric horizon seen from height h. */
export const horizon = (a: Air, h: number) => -Math.sqrt(Math.max(0, h * (2 * a.radius + h))) / (a.radius + h);
export const muToX = (mu: number) => 0.5 + 0.5 * Math.sign(mu) * Math.abs(mu) ** HORIZON;
export const xToMu = (x: number) => Math.sign(x - 0.5) * Math.abs(2 * x - 1) ** (1 / HORIZON);

function sampler(t: Float32Array, w: number, h: number) {
  return (x: number, y: number): V3 => {
    const u = Math.min(w - 1, Math.max(0, x * w - 0.5)), v = Math.min(h - 1, Math.max(0, y * h - 0.5)), i = Math.min(w - 2, u | 0), j = Math.min(h - 2, v | 0), p = u - i, q = v - j;
    const at = (c: number) => { const o = (j * w + i) * 4 + c; return (t[o] * (1 - p) + t[o + 4] * p) * (1 - q) + (t[o + w * 4] * (1 - p) + t[o + w * 4 + 4] * p) * q; };
    return [at(0), at(1), at(2)];
  };
}

export function airTables(a: Air): AirTables {
  const tw = 256, th = 64, transmit = new Float32Array(tw * th * 4);
  for (let j = 0; j < th; j++) {
    const h = ((j + 0.5) / th) ** 2 * a.top;
    for (let i = 0; i < tw; i++) transmit.set([...transmittance(a, h, xToMu((i + 0.5) / tw)), 1], (j * tw + i) * 4);
  }
  const T = sampler(transmit, tw, th), row = (h: number) => Math.sqrt(Math.min(1, Math.max(0, h) / a.top));
  const sunAt = (h: number, mu: number): V3 => { // sunlight reaching a point, with the Sun's half-degree disc setting gradually
    const seen = Math.min(1, Math.max(0, (mu - horizon(a, h)) / a.sunWidth + 0.5)), t = T(muToX(mu), row(h));
    return [t[0] * seen, t[1] * seen, t[2] * seen];
  };
  const mw = 32, mh = 32, multi = new Float32Array(mw * mh * 4), sky = new Float32Array(64 * 4), DIR = 8, STEP = 16;

  /** Light gathered along one ray from (h, dir) with the Sun in the x-z plane. */
  const gather = (h: number, d: V3, muS: number, second: ((h: number, mu: number) => V3) | null) => {
    const { distance, ground } = reach(a, h, d[2]), r = a.radius + h, sS = Math.sqrt(1 - muS * muS), L = [0, 0, 0], F = [0, 0, 0], thr = [1, 1, 1], cos = d[0] * sS + d[2] * muS;
    const pr = (3 / (16 * Math.PI)) * (1 + cos * cos), pm = a.mieG.map((g) => ((3 / (8 * Math.PI)) * (1 - g * g) * (1 + cos * cos)) / ((2 + g * g) * (1 + g * g - 2 * g * cos) ** 1.5)), iso = 1 / (4 * Math.PI);
    let s0 = 0;
    for (let i = 0; i < STEP; i++) {
      const s1 = distance * ((i + 1) / STEP) ** 1.5, s = (s0 + s1) / 2, ds = s1 - s0; s0 = s1;
      const x = d[0] * s, z = r + d[2] * s, rr = Math.hypot(x, d[1] * s, z), hh = Math.max(0, rr - a.radius), mu = (x * sS + z * muS) / rr, q = density(a, hh), sun = sunAt(hh, mu), ms = second?.(hh, mu);
      for (let c = 0; c < 3; c++) {
        const R = a.rayleigh[c] * q.r, M = a.mie[c] * q.m, e = R + a.mieExtinction[c] * q.m + a.ozone[c] * q.o, step = Math.exp(-e * ds), part = e > 1e-9 ? (1 - step) / e : ds;
        L[c] += thr[c] * part * (second ? sun[c] * (R * pr + M * pm[c]) + (R + M) * (ms as V3)[c] : sun[c] * (R + M) * iso);
        F[c] += thr[c] * part * (R + M);
        thr[c] *= step;
      }
    }
    if (ground) {
      const x = d[0] * distance, z = r + d[2] * distance, mu = (x * sS + z * muS) / a.radius, sun = sunAt(0, mu);
      for (let c = 0; c < 3; c++) L[c] += (thr[c] * sun[c] * Math.max(0, mu) * a.ground) / Math.PI;
    }
    return { L, F };
  };
  const directions: V3[] = [];
  for (let i = 0; i < DIR; i++) for (let k = 0; k < DIR; k++) { const z = 1 - (2 * (i + 0.5)) / DIR, f = (2 * Math.PI * (k + 0.5)) / DIR, s = Math.sqrt(1 - z * z); directions.push([s * Math.cos(f), s * Math.sin(f), z]); }
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const h = Math.max(0.01, ((j + 0.5) / mh) ** 2 * a.top), mu = xToMu((i + 0.5) / mw), L = [0, 0, 0], F = [0, 0, 0];
    for (const d of directions) { const g = gather(h, d, mu, null); for (let c = 0; c < 3; c++) { L[c] += g.L[c] / directions.length; F[c] += g.F[c] / directions.length; } }
    for (let c = 0; c < 3; c++) multi[(j * mw + i) * 4 + c] = L[c] / (1 - Math.min(0.98, F[c]));
  }
  const M = sampler(multi, mw, mh), second = (h: number, mu: number) => M(muToX(mu), row(h));
  for (let i = 0; i < 64; i++) {
    const mu = xToMu((i + 0.5) / 64);
    for (const d of directions) if (d[2] > 0) { const g = gather(0.01, d, mu, second); for (let c = 0; c < 3; c++) sky[i * 4 + c] += (g.L[c] * d[2] * 4 * Math.PI) / directions.length; }
  }
  return { transmit, tw, th, multi, mw, mh, sky };
}
