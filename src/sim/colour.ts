import type { V3 } from '../math/vec';

// Analytic fit to the CIE 1931 observer (Wyman, Sloan & Shirley 2013, JCGT 2-2).
const g = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2);
const X = (l: number) => 0.362 * g(l, 442, 0.0624, 0.0374) + 1.056 * g(l, 599.8, 0.0264, 0.0323) - 0.065 * g(l, 501.1, 0.049, 0.0382);
const Y = (l: number) => 0.821 * g(l, 568.8, 0.0213, 0.0247) + 0.286 * g(l, 530.9, 0.0613, 0.0322);
const Z = (l: number) => 1.217 * g(l, 437, 0.0845, 0.0278) + 0.681 * g(l, 459, 0.0385, 0.0725);

/** Linear sRGB colour of a black body, scaled to luminance 1. */
export function blackBody(kelvin: number): V3 {
  let x = 0, y = 0, z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const p = 1 / ((l / 1000) ** 5 * (Math.exp(14387.77 / ((l / 1000) * kelvin)) - 1));
    x += p * X(l); y += p * Y(l); z += p * Z(l);
  }
  x /= y; z /= y;
  const c = [3.2406 * x - 1.5372 - 0.4986 * z, -0.9689 * x + 1.8758 + 0.0415 * z, 0.0557 * x - 0.204 + 1.057 * z].map((v) => Math.max(0, v));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [c[0] / l, c[1] / l, c[2] / l];
}
