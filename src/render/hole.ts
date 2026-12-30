import { CubeCamera, CubeTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoBlending, Object3D, type PerspectiveCamera, Scene, ShaderMaterial, Vector2, Vector3, WebGLCubeRenderTarget, type Mesh, type WebGLRenderer } from 'three';
import type { HoleBody } from '../data/deep';
import { cross, len, mul, unit, type V3 } from '../math/vec';
import { C_KM_S } from '../sim/units';
import { fullScreen } from './screen';

/** Within so many horizon radii the bending of the whole sky is drawn. Farther out it is less than a pixel anywhere but in the hole's own spot. */
export const BENDS = 3000;
/** From here on the sky round the ship is got ready. */
const READY = 5 * BENDS;
/** Time after which the made-up streaks of gas start afresh, in the time light takes to cross one horizon radius. */
const FLOW = 60;

export interface LensStar { dir: V3; /** Half its width, radians. */ size: number; /** Exposed light of its face. */ light: V3 }

/**
 * A black hole that does not spin. Every pixel follows its ray of light back through curved space (see sim/relativity.ts for the same steps in the open),
 * then looks up what it meets: the gas, a star near by, the sky, or nothing.
 */
export class Lens {
  readonly mesh: Mesh;
  private readonly cube: WebGLCubeRenderTarget;
  private readonly eyes: CubeCamera;
  private readonly scene = new Scene();
  private readonly u = {
    uSky: { value: null as CubeTexture | null }, uGain: { value: 1 }, uSize: { value: 1 }, uOut: { value: new Vector3() }, uD: { value: 10 }, uAxis: { value: new Vector3(0, 0, 1) }, uSide: { value: new Vector3(1, 0, 0) }, uGas: { value: new Vector2() }, uFlow: { value: new Vector3() },
    uStarDir: { value: [new Vector3(), new Vector3()] }, uStarSize: { value: [0, 0] }, uStarLight: { value: [new Vector3(), new Vector3()] },
  };
  /** The next side of the sky to draw, 6 when all are done. */ private side = 0;
  private whole = false;
  private of = ''; private open = 1; private when = 0;

  constructor(readonly size: number, steps: number) {
    this.cube = new WebGLCubeRenderTarget(size, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.eyes = new CubeCamera(0.1, 10, this.cube); this.u.uSky.value = this.cube.texture as CubeTexture; this.u.uSize.value = size;
    this.mesh = fullScreen(new ShaderMaterial({
      uniforms: this.u, defines: { STEPS: steps, H: (12 / steps).toFixed(5), FLOW: FLOW.toFixed(1) },
      vertexShader: /* glsl */ `varying vec3 vRay; void main() { vRay = transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0); gl_Position = vec4(position.xy, 0.5, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform samplerCube uSky; uniform float uGain, uSize, uD;
        uniform vec3 uOut, uAxis, uSide, uFlow, uStarDir[2], uStarLight[2]; uniform vec2 uGas; uniform float uStarSize[2]; // uOut: from the hole to the eye
        varying vec3 vRay;
        float spot(vec3 c) { return fract(sin(dot(c, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float lump(vec3 p) {
          vec3 c = floor(p), f = p - c; f = f * f * (3.0 - 2.0 * f);
          vec4 z = mix(vec4(spot(c), spot(c + vec3(1, 0, 0)), spot(c + vec3(0, 1, 0)), spot(c + vec3(1, 1, 0))), vec4(spot(c + vec3(0, 0, 1)), spot(c + vec3(1, 0, 1)), spot(c + vec3(0, 1, 1)), spot(c + vec3(1, 1, 1))), f.z);
          vec2 y = mix(z.xy, z.zw, f.y); return mix(y.x, y.y, f.x);
        }
        float streaks(float a, float r) { vec3 q = vec3(cos(a) * 1.6, sin(a) * 1.6, r * 1.5); return 0.6 * lump(q + 7.0) + 0.4 * lump(q * vec3(2.3, 2.3, 2.9) + 31.0); }
        float f(float u) { return u * (1.5 * u - 1.0); }
        void main() {
          vec3 d = normalize(vRay); float c = -dot(d, uOut); vec3 flat_ = d + uOut * c; float s = length(flat_); vec3 on = s > 1e-6 ? flat_ / s : normalize(cross(uOut, vec3(0.31, 0.5, 0.81)));
          float b = max(uD * s / sqrt(1.0 - 1.0 / uD), 1e-4), u = 1.0 / uD, v = sqrt(max(0.0, 1.0 / (b * b) - u * u * (1.0 - u))) * (c >= 0.0 ? 1.0 : -1.0), phi = 0.0, end = -1.0;
          // Where the ray's plane cuts the gas. It meets it there once every half turn.
          float A = dot(uOut, uAxis), B = dot(on, uAxis), next = mod(atan(-A, B), 3.14159265), spinning = b * dot(cross(uOut, on), uAxis);
          vec3 light = vec3(0.0); float through = 1.0;
          for (int i = 0; i < STEPS; i++) {
            float k1 = f(u), v2 = v + 0.5 * H * k1, k2 = f(u + 0.5 * H * v), v3 = v + 0.5 * H * k2, k3 = f(u + 0.5 * H * v2), v4 = v + H * k3, k4 = f(u + H * v3);
            float u1 = u + H / 6.0 * (v + 2.0 * v2 + 2.0 * v3 + v4), w1 = v + H / 6.0 * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
            if (uGas.x > 0.0 && next < phi + H) {
              float t = (next - phi) / H, g = 1.0 - t, x = g * g * (1.0 + 2.0 * t) * u + t * g * g * H * v + t * t * (3.0 - 2.0 * t) * u1 - t * t * g * H * w1, r = 1.0 / max(x, 1e-5);
              if (r > 1.0 && r < uGas.x) {
                // Gas on circular orbits; inside the last one that holds, it keeps that speed and falls in.
                float o = max(r, 3.0), turn = sqrt(0.5 / (o * o * o)), shift = sqrt(1.0 - 1.5 / o) / max(0.05, 1.0 + turn * spinning) / sqrt(1.0 - 1.0 / uD); if (r < 3.0) shift *= sqrt((1.0 - 1.0 / r) * 1.5);
                vec3 at = uOut * cos(next) + on * sin(next); float a = atan(dot(at, cross(uAxis, uSide)), dot(at, uSide)), own = sqrt(0.5 / (r * r * r));
                float n = mix(streaks(a - own * uFlow.x, r), streaks(a - own * uFlow.y + 2.0, r + 9.0), uFlow.z);
                float much = uGas.y * pow(o / 3.0, -1.9) * (1.0 - smoothstep(0.45 * uGas.x, uGas.x, r)) * smoothstep(1.0, 3.2, r) * (0.35 + 1.5 * n * n) * pow(shift, 3.5), h = much / (0.8 + much);
                light += through * much * vec3(1.0, 0.36 + 0.34 * h, 0.07 + 0.36 * h); through *= 1.0 - 0.75 * h;
              }
              next += 3.14159265;
            }
            if (u1 >= 1.0) break;
            if (u1 <= 0.0) { end = phi + H * u / (u - u1); break; }
            u = u1; v = w1; phi += H;
          }
          vec3 to = uOut * cos(end) + on * sin(end); float spread = length(fwidth(to));
          if (end >= 0.0) {
            vec3 sky = textureLod(uSky, to, clamp(log2(spread * uSize * 0.6), 0.0, 6.0)).rgb * uGain;
            for (int i = 0; i < 2; i++) if (uStarSize[i] > 0.0) { float a = length(cross(to, uStarDir[i])); if (dot(to, uStarDir[i]) > 0.0) sky += uStarLight[i] * (1.0 - smoothstep(-0.5, 0.5, (a - uStarSize[i]) / max(spread, 1e-5))); }
            light += through * sky;
          }
          gl_FragColor = vec4(min(light, 6.0e4), 1.0);
        }`,
      blending: NoBlending, depthTest: false, depthWrite: false,
    }));
    this.mesh.visible = false;
  }

  /** Whether the hole is near enough for its sky to be wanted, and to be drawn. */
  static near(h: HoleBody, d: number): { ready: boolean; bends: boolean } { const n = d / h.equatorialRadius; return { ready: n < READY, bends: n < BENDS && n > 1 }; }

  /** Draws the sky as seen from here, one side a picture, or what is left of it at once if it is wanted now. `sky` is everything far away. */
  gather(r: WebGLRenderer, sky: readonly Object3D[], h: HoleBody, open: number, time: number, now: boolean, exposures: { value: number }[], pixel: { value: Vector2 }): void {
    const stale = this.of !== h.id || Math.abs(Math.log(open / this.open)) > 0.35 || Math.abs(time - this.when) > 5 * 864e5;
    if (stale && this.side === 6) { this.side = 0; if (this.of !== h.id) this.whole = false; }
    if (this.of !== h.id) { this.of = h.id; this.side = 0; this.whole = false; }
    if (this.side === 6) return;
    if (this.side === 0) { this.when = time; if (!this.whole || now) this.pending = open; }
    const all = now && !this.whole, was = exposures.map((e) => e.value), { x, y } = pixel.value, target = r.getRenderTarget(), shown = sky.map((o) => o.visible), at = this.pending;
    if (this.eyes.coordinateSystem !== r.coordinateSystem) { this.eyes.coordinateSystem = r.coordinateSystem; this.eyes.updateCoordinateSystem(); this.eyes.updateMatrixWorld(true); }
    for (const e of exposures) e.value = at; pixel.value.set(2 / this.size, this.size); this.scene.children = [...sky]; // lent, not moved
    do {
      this.cube.texture.generateMipmaps = this.side === 5; r.setRenderTarget(this.cube, this.side); r.clear(); r.render(this.scene, this.eyes.children[this.side] as PerspectiveCamera); this.side++;
    } while (all && this.side < 6);
    this.scene.children = []; exposures.forEach((e, i) => { e.value = was[i]; }); pixel.value.set(x, y); sky.forEach((o, i) => { o.visible = shown[i]; }); r.setRenderTarget(target);
    if (this.side === 6) { this.whole = true; this.open = at; }
  }
  private pending = 1;

  /** `rel` runs from the eye to the hole, km. */
  update(h: HoleBody, rel: V3, open: number, time: number, stars: LensStar[]): void {
    const u = this.u, d = len(rel); u.uOut.value.set(...mul(rel, -1 / d)); u.uD.value = Math.max(1.02, d / h.equatorialRadius); u.uGain.value = open / this.open;
    if (h.gas) {
      const n = h.gas.axis; u.uAxis.value.set(...n); u.uSide.value.set(...unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]))); u.uGas.value.set(h.gas.out, h.gas.bright);
      const t = (time / 1000 / (h.equatorialRadius / C_KM_S) / FLOW) % 1, a = (t + 1) % 1, b = (a + 0.5) % 1; u.uFlow.value.set(a * FLOW, b * FLOW, Math.abs(2 * a - 1)); // each fades out as it is wound up too far
    } else u.uGas.value.set(0, 0);
    for (const i of [0, 1]) { const s = stars[i]; u.uStarSize.value[i] = s ? s.size : 0; if (s) { u.uStarDir.value[i].set(...s.dir); u.uStarLight.value[i].set(...s.light); } }
  }
}
