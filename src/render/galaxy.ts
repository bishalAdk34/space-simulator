import { CustomBlending, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, OneFactor, OrthographicCamera, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { MILKY_ARMS, type GalaxyBody } from '../data/deep';
import { dot, type V3 } from '../math/vec';
import { blackBody } from '../sim/colour';
import { luxFromMag } from '../sim/photometry';
import { PC_KM } from '../sim/units';
import { fullScreen } from './screen';

const KPC = PC_KM * 1000, RAD = Math.PI / 180;
/** Half the width of the map of a disc, in lengths over which its light thins. */
const WIDE = 5.6;

/** Seen from straight above: old stars, young stars, glowing hydrogen and dust. Made once, so that drawing the galaxy only has to look it up. */
const MAP = /* glsl */ `
  uniform float uL, uH, uCount, uPitch, uStrength, uRagged, uTurn;
  uniform vec3 uRing; uniform vec2 uBar; uniform vec4 uArm[7]; uniform vec2 uArmLook[7];
  varying vec2 vUv;
  float spot(vec2 c) { vec3 p = fract(vec3(c.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec2 p) { vec2 c = floor(p), f = p - c; f = f * f * (3.0 - 2.0 * f); return mix(mix(spot(c), spot(c + vec2(1, 0)), f.x), mix(spot(c + vec2(0, 1)), spot(c + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s / 0.97; }
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) * uL, q = p / uH; float R = length(p), r = R / uH, b = atan(p.y, p.x) * uTurn, lr = log(max(r, 0.02));
    float wob = (fbm(q * 1.7 + 3.0) - 0.5) * uRagged, arm = 0.0, lane = 0.0;
    if (uCount < 0.5) {
      for (int i = 0; i < 7; i++) for (int k = -1; k <= 1; k++) {
        float d = b - uArm[i].x + 6.2831853 * float(k); if (abs(d) > 5.2) continue;
        float s = clamp(d, -1.7, 1.7), at = uArm[i].y * exp(-s * (s < 0.0 ? uArm[i].z : uArm[i].w) - (d - s) * 0.1763), wide = uArmLook[i].x * 1.35 * pow(at / uArm[i].y, 0.7);
        float off = R - at + wob * 1.3, much = uArmLook[i].y * (1.0 - smoothstep(3.6, 5.2, abs(d)));
        arm = max(arm, much * exp(-0.5 * off * off / (wide * wide))); off += wide * 1.1; lane = max(lane, much * exp(-0.5 * off * off / (wide * wide * 0.3)));
      }
    } else {
      float f = uCount * (b + lr / uPitch) + wob * 5.0;
      arm = exp(-2.4 * (1.0 - cos(f))); lane = exp(-6.0 * (1.0 - cos(f + 0.6)));
      float open = smoothstep(0.15, 0.7, r); arm *= open; lane *= open;
    }
    // Everything is drawn out along the turn, as the inside always runs ahead.
    float a = lr / 0.42 * -uTurn, c = cos(a), n = sin(a); vec2 sheared = mat2(c, n, -n, c) * q;
    float clump = fbm(q * 9.0 + 5.0), feather = mix(fbm(sheared * 5.0 + 11.0), clump, 0.5), fine = fbm(sheared * 13.0 + 2.0);
    float knot = smoothstep(0.66, 0.86, noise(q * 26.0 + 17.0)) * smoothstep(0.4, 0.7, clump);
    float ring = uRing.z * exp(-0.5 * pow((R - uRing.x + wob * uRing.y * 1.5) / max(uRing.y, 0.01), 2.0));
    float disc = exp(-r) * (1.0 - smoothstep(4.2, 5.5, r + (feather - 0.5) * 1.2)), core = 1.0 - exp(-r * r * 3.0), k = uStrength;
    float old = disc * (1.0 + k * 0.7 * (arm - 0.3));
    if (uBar.x > 0.0) { vec2 e = mat2(cos(uBar.y), sin(uBar.y), -sin(uBar.y), cos(uBar.y)) * p; old += 0.55 * exp(-pow(abs(e.x) / uBar.x, 4.0)) * exp(-pow(e.y / (uBar.x * 0.16), 2.0)); }
    float lit = mix(1.0, 0.18 + 2.6 * arm, k), young = core * (disc * lit * (0.25 + 1.6 * feather * feather + 2.2 * knot * (0.3 + arm)) + 0.16 * ring * (0.5 + feather + knot * 2.0));
    float hydrogen = core * knot * 1.8 * (disc * (0.15 + 2.0 * arm * k) + 0.12 * ring) * smoothstep(0.45, 0.65, noise(q * 11.0 + 40.0));
    float strands = smoothstep(0.32, 0.75, 0.55 * fine + 0.45 * clump);
    float dust = (exp(-r * 0.7) * (1.0 - smoothstep(3.6, 5.2, r)) * (0.3 + 1.6 * lane * k) + 0.75 * ring) * (0.25 + 1.9 * strands) * (1.0 - exp(-r * r * 9.0));
    gl_FragColor = vec4(old, young, hydrogen, dust);
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uEye, uOld, uYoung, uHydrogen, uRoundTint;
  uniform float uExposure, uFade, uL, uThick, uDust, uDisc, uRound, uCore, uEnd, uSteep, uFlat, uOut;
  uniform vec2 uBar;
  varying vec3 vRay;
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  void main() {
    vec3 d = normalize(vRay); float near = -dot(uEye, d), miss = dot(uEye, uEye) - near * near, half_ = uOut * uOut - miss;
    if (half_ <= 0.0) discard;
    half_ = sqrt(half_); float t0 = max(0.0, near - half_), t1 = near + half_; if (t1 <= 0.0) discard;
    vec3 light = vec3(0.0), through = vec3(1.0); float jitter = grain(gl_FragCoord.xy);
    float cross_ = abs(d.z) > 1e-6 ? -uEye.z / d.z : 1e9; // where the ray passes through the middle of the disc
    if (uDisc > 0.0) {
      float slab = uThick * 4.0, a = t0, b = t1; bool within = abs(uEye.z) < slab && t0 == 0.0;
      if (abs(d.z) > 1e-6) { float h = slab / abs(d.z); a = max(a, cross_ - h); b = min(b, cross_ + h); } else if (abs(uEye.z) > slab) b = a;
      if (b > a) {
        float last = 0.0;
        for (int i = 0; i < STEPS; i++) {
          float x = (float(i) + 1.0) / float(STEPS), m = (float(i) + jitter) / float(STEPS); if (within) { x *= x; m *= m; } // finer close by
          float ds = (b - a) * (x - last); last = x; vec3 p = uEye + d * (a + (b - a) * m);
          vec4 k = textureLod(uMap, p.xy / uL * 0.5 + 0.5, LOD); if (abs(p.x) > uL || abs(p.y) > uL) k = vec4(0.0);
          float z = abs(p.z), e = exp(-2.0 * z / uThick), old = 2.0 * e / ((1.0 + e) * (1.0 + e)) / uThick, thin = uThick * 0.33, young = exp(-z / thin) / (2.0 * thin);
          vec3 glow = uDisc * (uOld * k.r * old + (uYoung * k.g + uHydrogen * k.b) * young), stop = vec3(0.72, 1.0, 1.35) * (uDust * k.a * young * ds), pass = exp(-stop);
          light += through * glow * ds * (1.0 - 0.5 * stop); through *= pass;
        }
      }
    }
    if (uRound > 0.0) {
      // The round part, in a space stretched so that it is a ball. Steps crowd where the ray passes closest to the middle.
      float c = cos(uBar.y), s = sin(uBar.y), n = uBar.x > 0.0 ? 1.7 : 1.0;
      vec3 e = vec3(c * uEye.x + s * uEye.y, (c * uEye.y - s * uEye.x) * n, uEye.z / uFlat), g = vec3(c * d.x + s * d.y, (c * d.y - s * d.x) * n, d.z / uFlat);
      float gg = dot(g, g), at = -dot(e, g) / gg, low = max(0.0, dot(e, e) - at * at * gg), w = sqrt((uCore * uCore + low) / gg);
      float from = atan((t0 - at) / w), to = atan((t1 - at) / w), step_ = (to - from) / float(ROUND);
      for (int i = 0; i < ROUND; i++) {
        float h = from + (float(i) + 0.5) * step_, q = w * tan(h), r2 = low + q * q * gg, cs = cos(h);
        vec3 l = uRoundTint * (uRound * pow(1.0 + r2 / (uCore * uCore), -uSteep) * exp(-r2 / (uEnd * uEnd)) * w / (cs * cs) * step_);
        light += at + q < cross_ || cross_ < 0.0 ? l : l * through; // what lies behind the disc shines through its dust
      }
    }
    gl_FragColor = vec4(min(light * uExposure * uFade, 6.0e4), 1.0);
  }`;

const VERTEX = /* glsl */ `
  uniform mat3 uAxes;
  varying vec3 vRay;
  void main() { vRay = uAxes * (transpose(mat3(viewMatrix)) * vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0)); gl_Position = vec4(position.xy, 0.5, 1.0); }`;

/** Light of the round part of brightness 1 at its middle, all directions together, in kpc^3. */
export function roundVolume(core: number, end: number, steep: number, flat: number, bar: boolean): number {
  let s = 0; const n = 4000, top = Math.log(end * 4 / core + 1);
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n) * top, r = core * Math.expm1(x), dr = (core * Math.exp(x) * top) / n; s += 4 * Math.PI * r * r * (1 + (r / core) ** 2) ** -steep * Math.exp(-((r / end) ** 2)) * dr; }
  return (s * flat) / (bar ? 1.7 : 1);
}

/** A galaxy as a cloud of light with depth: it can be looked at from any side, and from inside. Brightness is in cd/m^2, from its measured total light. */
export class GalaxyView {
  readonly mesh: Mesh;
  private readonly u: Record<string, { value: unknown }>;
  /** Radius of all that is drawn, kpc. */ readonly out: number;
  constructor(r: WebGLRenderer, readonly body: GalaxyBody, size: number, steps: number, exposure: { value: number }) {
    const s = body.shape, { x, y, z } = body.axes, L = s.disc * WIDE, whole = (luxFromMag(s.absMag) * (10 * PC_KM * 1000) ** 2) / (KPC * 1000) ** 2; // candela for each kpc^2, in m^2
    const flat = s.round < 1; this.out = Math.max(flat ? L * 1.05 : 0, s.end * 1.9);
    const warm = blackBody(4500), cool = blackBody(10500), pink: V3 = [2.2, 0.55, 1.1];
    this.u = {
      uAxes: { value: new Matrix3().set(...x, ...y, ...z) }, uEye: { value: new Vector3() }, uExposure: exposure, uFade: { value: 1 }, uMap: { value: null }, uL: { value: L }, uOut: { value: this.out }, uThick: { value: s.thick }, uDust: { value: s.dust },
      uDisc: { value: flat ? (whole * (1 - s.round)) / (2 * Math.PI * s.disc ** 2) : 0 }, uOld: { value: new Vector3(...warm).multiplyScalar(1 - s.young) }, uYoung: { value: new Vector3(...cool).multiplyScalar(s.young * 1.5) }, uHydrogen: { value: new Vector3(...pink).multiplyScalar(s.young * 3) },
      uRound: { value: (whole * s.round) / roundVolume(s.core, s.end, s.steep, s.flat, !!s.bar) }, uRoundTint: { value: new Vector3(...blackBody(4200)) }, uCore: { value: s.core }, uEnd: { value: s.end }, uSteep: { value: s.steep }, uFlat: { value: s.flat }, uBar: { value: new Vector2(...(s.bar ?? [0, 0])) },
    };
    if (flat) this.u.uMap.value = this.chart(r, size, L);
    this.mesh = fullScreen(new ShaderMaterial({
      uniforms: this.u, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { STEPS: steps, ROUND: Math.max(8, steps >> 1), LOD: '0.0' },
      transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, depthTest: false, depthWrite: false,
    }));
    this.mesh.visible = false;
  }
  private chart(r: WebGLRenderer, size: number, L: number) {
    const s = this.body.shape, a = s.arms, t = new WebGLRenderTarget(size, size, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4 }), scene = new Scene();
    const m = fullScreen(new ShaderMaterial({
      uniforms: {
        uL: { value: L }, uH: { value: s.disc }, uCount: { value: a.count }, uPitch: { value: Math.tan(a.pitch * RAD) }, uStrength: { value: a.strength }, uRagged: { value: a.ragged }, uTurn: { value: s.turn }, uRing: { value: new Vector3(...(s.ring ?? [0, 0, 0])) }, uBar: { value: new Vector2(...(s.bar ?? [0, 0])) },
        uArm: { value: MILKY_ARMS.map(([at, R, p, q]) => new Vector4(at * RAD, R, Math.tan(p * RAD), Math.tan(q * RAD))) }, uArmLook: { value: MILKY_ARMS.map(([, , , , w, k]) => new Vector2(w, k)) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.5, 1.0); }', fragmentShader: MAP, depthTest: false, depthWrite: false,
    }));
    scene.add(m); r.setRenderTarget(t); r.clear(); r.render(scene, new OrthographicCamera()); r.setRenderTarget(null); m.geometry.dispose(); (m.material as ShaderMaterial).dispose();
    return t.texture;
  }
  /** `eye` runs from the galaxy's middle to the camera, km, J2000. */
  place(eye: V3, fade: number): void {
    const { x, y, z } = this.body.axes, k = 1 / KPC;
    (this.u.uEye.value as Vector3).set(dot(eye, x) * k, dot(eye, y) * k, dot(eye, z) * k); this.u.uFade.value = fade;
  }
}
