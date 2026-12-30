import { AddEquation, CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, type IUniform } from 'three';

/** Seconds a portal takes to open before anything can come through, and to fall shut. */
export const OPENS = 2, SHUTS = 0.9;
/** How wide open it is, 0 to 1. `shut` is the seconds since it began to close, or -1. */
export const width = (age: number, shut: number): number => { const k = Math.max(0, Math.min(1, age / OPENS)), a = 1 - (1 - k) ** 3 * Math.cos(k * 9); return Math.max(0, a * (shut < 0 ? 1 : Math.max(0, 1 - shut / SHUTS) ** 0.6)); };

/** A hole torn in the air: a whirl that falls away inside a ring of cold fire. For a plane from -1 to 1; the ring is at three quarters of that.
 * Each instance hides three numbers in its matrix: how wide open it is, a seed, and how badly it is damaged. */
export function portal(uTime: IUniform<number>, haze = 0): ShaderMaterial {
  return new ShaderMaterial({ uniforms: { uTime }, transparent: true, depthWrite: false, side: DoubleSide, premultipliedAlpha: true,
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vHow; varying float vFar;
      void main() { mat4 m = instanceMatrix; vHow = vec3(m[0].w, m[1].w, m[2].w); m[0].w = m[1].w = m[2].w = 0.0; vUv = position.xy; vec4 p = modelViewMatrix * m * vec4(position, 1.0); vFar = length(p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */ `uniform float uTime; varying vec2 vUv; varying vec3 vHow; varying float vFar;
      float dice(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y), mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + e.yyy), f.x), f.y), f.z); }
      void main() {
        float open = vHow.x, seed = vHow.y * 10.0, hurt = vHow.z, d = length(vUv), a = atan(vUv.y, vUv.x), t = uTime;
        if (open <= 0.001 || d > 1.0) discard;
        vec2 way = vUv / max(d, 1e-3); float rag = lump(vec3(way * 2.2 + seed, t * 1.3)) - 0.5 + (lump(vec3(way * 6.0, t * 3.0 + seed)) - 0.5) * 0.5;
        float edge = 0.75 * open * (1.0 + rag * (0.10 + 0.22 * hurt)), k = d / max(edge, 1e-3), inside = 1.0 - smoothstep(0.93, 1.0, k);
        // The further in, the faster it turns: arms of light that wind down a well.
        float turn = a + t * 1.1 + 1.5 / (k + 0.22); vec3 q = vec3(cos(turn), sin(turn), 0.0) * 1.7; q.z = log(k + 0.05) * 1.6 + t * 0.9 + seed;
        float arms = lump(q) * 0.62 + lump(q * 2.7) * 0.38, glow = pow(smoothstep(0.38, 0.85, arms), 1.6) * smoothstep(0.0, 0.5, k), eye = exp(-k * k * 26.0);
        vec3 COLD = mix(vec3(0.10, 1.0, 0.42), vec3(1.0, 0.36, 0.08), hurt * (0.5 + 0.5 * sin(t * 31.0 + a * 3.0))), well = vec3(0.004, 0.022, 0.018) + COLD * glow * (0.35 + 0.65 * k) + vec3(0.75, 1.0, 0.85) * eye * 0.9;
        float off = d - edge, ring = exp(-off * off / 0.0011), halo = exp(-max(0.0, off) * 11.0) * (1.0 - smoothstep(0.82, 1.0, d)) * (1.0 - inside);
        float spark = pow(lump(vec3(way * 9.0, t * 6.0)), 6.0) * exp(-abs(off) * 14.0) * 3.0;
        vec3 light = COLD * (ring * 1.5 + halo * 0.55 * open + spark) + vec3(0.85, 1.0, 0.9) * ring * ring * 0.9;
        float see = ${haze ? `exp(-vFar / ${haze.toFixed(1)})` : '1.0'}; gl_FragColor = vec4((well * inside + light * (1.0 - smoothstep(0.9, 1.0, d))) * see, inside * see);
      }`, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
}
