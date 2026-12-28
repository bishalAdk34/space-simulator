import { ShaderMaterial, type Mesh, type Texture, type Vector2 } from 'three';
import { fullScreen } from './screen';

/** Exposed light to what a screen shows. The cabin applies this itself, so that its edges are smoothed as they will be seen. */
export const DISPLAY = /* glsl */ `
  vec3 shoulder(vec3 c) { // linear to 0.6, then rolls off to 1; keeps hue, so a bright orange star stays orange
    float m = max(c.r, max(c.g, c.b));
    if (m <= 0.6) return c;
    float s = 1.0 - 0.4 * exp(-(m - 0.6) / 0.4);
    return mix(c / m, vec3(1.0), clamp(log2(m) / 12.0, 0.0, 0.5)) * s;
  }
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  vec3 display(vec3 c) { c = shoulder(c); return mix(c * 12.92, 1.055 * pow(max(c, 0.0031308), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`;

/** Smooths jagged edges of the cabin by blurring along them (after FXAA, T. Lottes 2009). Much cheaper than drawing with more samples. */
const SMOOTH = /* glsl */ `
  float weigh(vec4 c) { return dot(c.rgb, vec3(0.299, 0.587, 0.114)) + 0.5 * c.a; }
  vec4 cabin(vec2 p) {
    vec2 d = 1.0 / uSize;
    vec4 m = textureLod(uCabin, p, 0.0);
    float a = weigh(textureLod(uCabin, p + vec2(-d.x, d.y), 0.0)), b = weigh(textureLod(uCabin, p + d, 0.0)), c = weigh(textureLod(uCabin, p - d, 0.0)), e = weigh(textureLod(uCabin, p + vec2(d.x, -d.y), 0.0)), k = weigh(m);
    float lo = min(k, min(min(a, b), min(c, e))), hi = max(k, max(max(a, b), max(c, e)));
    if (hi - lo < max(0.035, hi * 0.13)) return m;
    vec2 t = vec2(c + e - a - b, a + c - b - e);
    t = clamp(t / (min(abs(t.x), abs(t.y)) + max((a + b + c + e) * 0.03, 0.008)), -8.0, 8.0) * d;
    vec4 near = 0.5 * (textureLod(uCabin, p - t / 6.0, 0.0) + textureLod(uCabin, p + t / 6.0, 0.0));
    vec4 wide = 0.5 * near + 0.25 * (textureLod(uCabin, p - t * 0.5, 0.0) + textureLod(uCabin, p + t * 0.5, 0.0));
    float w = weigh(wide);
    return w < lo || w > hi ? near : wide;
  }`;

/** Exposed scene light to display: straight-line response with a soft shoulder, sRGB, and dither. */
export function develop(scene: Texture, cabin: { value: Texture | null }, size: { value: Vector2 }, smooth: boolean): Mesh {
  return fullScreen(new ShaderMaterial({
    uniforms: { uScene: { value: scene }, uCabin: cabin, uSize: size },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.5, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uScene, uCabin;
      uniform vec2 uSize;
      varying vec2 vUv;
      ${DISPLAY}
      ${smooth ? SMOOTH : ''}
      void main() {
        vec4 over = ${smooth ? 'cabin(vUv)' : 'texture2D(uCabin, vUv)'}; // the cabin, already weighted by how much of the pixel it covers
        vec3 c = display(texture2D(uScene, vUv).rgb) * (1.0 - over.a) + over.rgb;
        gl_FragColor = vec4(c + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  }));
}
