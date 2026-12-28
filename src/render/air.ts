import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter } from 'three';
import { airTables, type Air } from '../sim/atmosphere';

export function table(data: Float32Array, w: number, h: number, linearFloat: boolean): DataTexture {
  const t = linearFloat ? new DataTexture(data, w, h, undefined, FloatType) : new DataTexture(Uint16Array.from(data, (v) => DataUtils.toHalfFloat(v)), w, h, undefined, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
export function airUniforms(a: Air, linearFloat: boolean): Record<string, { value: DataTexture }> {
  const t = airTables(a);
  return { uTransmit: { value: table(t.transmit, t.tw, t.th, linearFloat) }, uMulti: { value: table(t.multi, t.mw, t.mh, linearFloat) }, uSky: { value: table(t.sky, 64, 1, linearFloat) } };
}

const v3 = (a: readonly number[]) => `vec3(${a.map((v) => v.toExponential(6)).join(',')})`, f = (v: number) => v.toExponential(6);
/** One world's air, for any surface shader. */
export const airGlsl = (a: Air): string => /* glsl */ `
  uniform sampler2D uTransmit, uMulti, uSky;
  const float TOP = ${f(a.top)}, SUN_WIDE = ${f(a.sunWidth)};
  const vec3 RAY = ${v3(a.rayleigh)}, OZONE = ${v3(a.ozone)}, MIE = ${v3(a.mie)}, MIE_OUT = ${v3(a.mieExtinction)}, G = ${v3(a.mieG)};
  float muX(float mu) { return 0.5 + 0.5 * sign(mu) * pow(abs(mu), 0.35); }
  float row(float h) { return sqrt(clamp(h / TOP, 0.0, 1.0)); }
  float sunUp(float h, float mu) { return clamp((mu + sqrt(max(0.0, h * (2.0 * uR + h))) / (uR + h)) / SUN_WIDE + 0.5, 0.0, 1.0); }
  vec3 through(float h, float mu) { return texture2D(uTransmit, vec2(muX(mu), row(h))).rgb; }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/** Sunlight scattered by the air between the camera and the ground, or right through the limb. Needs STEPS. */
export const marchGlsl = (a: Air): string => /* glsl */ `
  void march(Hit h, vec3 d, float tc, float H, bool solid, out vec3 thr, out vec3 air) {
    // Samples crowd towards the densest air: the ground, or the lowest point of a grazing ray.
    float low = h.miss - uR, x0 = max(-H, -tc), x1 = solid ? h.t * length(vRay) - tc : H, u0 = sign(x0) * sqrt(abs(x0) / H), mS = dot(d, uSun), cS = dot(uCentre, uSun), cosv = mS;
    float pr = 3.0 / (16.0 * PI) * (1.0 + cosv * cosv);
    vec3 pm = 3.0 / (8.0 * PI) * (1.0 - G * G) * (1.0 + cosv * cosv) / ((2.0 + G * G) * pow(1.0 + G * G - 2.0 * G * cosv, vec3(1.5)));
    // Uneven sample places hide steps at the limb and near the shadow line. In full daylight there is nothing to hide and they would show as a weave.
    float calm = smoothstep(0.05, 0.3, dot(solid ? h.n : normalize(d * tc - uCentre), uSun)), jitter = 0.5 + (noise(gl_FragCoord.xy) - 0.5) * (1.0 - 0.95 * calm), last = x0;
    thr = vec3(1.0); air = vec3(0.0);
    bool eclipse = uShade[0].w > 0.0;
    for (int i = 0; i < STEPS; i++) {
      float f1 = float(i + 1) / float(STEPS), fm = (float(i) + jitter) / float(STEPS), x, next;
      if (solid) { float a = 1.0 - f1, b = 1.0 - fm; next = x1 - (x1 - x0) * a * a; x = x1 - (x1 - x0) * b * b; }
      else { float a = mix(u0, 1.0, f1), b = mix(u0, 1.0, fm); next = a * abs(a) * H; x = b * abs(b) * H; }
      float ds = next - last; last = next;
      float r = sqrt(h.miss * h.miss + x * x), hh = max(0.0, low + x * x / (r + h.miss)), s = x + tc;
      float mu = (s * mS - cS) / r, dr = exp(-hh / ${f(a.rayleighHeight)}), dm = exp(-hh / ${f(a.mieHeight)}) + ${f(a.mieTail[0])} * exp(-hh / ${f(a.mieTail[1])}), dz = max(0.0, 1.0 - abs(hh - ${f(a.ozoneCentre)}) / ${f(a.ozoneWidth)});
      vec3 sR = RAY * dr, ext = sR + MIE_OUT * dm + OZONE * dz, step_ = exp(-ext * ds);
      vec3 sun = through(hh, mu) * sunUp(hh, mu), ms = texture2D(uMulti, vec2(muX(mu), row(hh))).rgb;
      vec3 src = sun * (sR * pr + MIE * dm * pm) + (sR + MIE * dm) * ms;
      if (eclipse) src *= sunVisible(d * s - uCentre);
      air += thr * src * (1.0 - step_) / max(ext, vec3(1e-9));
      thr *= step_;
    }
  }`;

/** What the air lets through from behind it: turns the Sun red at the limb and dims stars. */
export const veilGlsl = (a: Air): string => /* glsl */ `${airGlsl(a)}
  void main() {
    Hit h = hit();
    float low = h.miss - uR, away = h.b / sqrt(h.a), d = length(uCentre) - uR;
    if (h.cover >= 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    if (low > TOP || (away < 0.0 && d > TOP)) discard;
    vec3 half_ = through(max(low, 0.0), 0.0), t = half_ * half_;
    if (d < TOP) t = away < 0.0 ? through(d, -away / length(uCentre)) : t / max(through(d, away / length(uCentre)), 1e-6);
    gl_FragColor = vec4(min(t, 1.0) * (1.0 - h.cover), 1.0);
  }`;
