import { CustomBlending, Matrix3, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector3, Vector4, type Blending, type BlendingDstFactor, type BlendingSrcFactor, type Mesh, type Texture } from 'three';
import type { BodyData } from '../data/bodies';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import type { Axes } from '../sim/ephemeris';
import { AIRS } from '../sim/atmosphere';
import { SHADOW_GLSL } from '../sim/shadow';
import type { CloseGround } from './ground';
import { EQUIRECT, fullScreen } from './screen';
import { Terrain, type Heights } from './terrain';

/** Radius of what is seen as the surface. The Moon's elevations use a sphere; on Venus it is the cloud tops, 65 km up; others an ellipsoid. */
export const datum = (b: BodyData): { equator: number; pole: number } =>
  b.id === 'venus' ? { equator: AIRS.venus.radius, pole: AIRS.venus.radius } : b.id === 'moon' ? { equator: b.meanRadius, pole: b.meanRadius } : { equator: b.equatorialRadius, pole: b.polarRadius };

/**
 * A planet is solved per pixel as a true ellipsoid, not built from triangles, so its edge is round at
 * any distance. The body is squashed into a sphere first; `c` (distance squared minus radius squared)
 * is computed in float64 because it is where float32 would lose the last kilometre.
 */
export function globeFrame(rel: V3, axes: Axes, b: BodyData): { centre: V3; c: number; altitude: number } {
  const { equator, pole } = datum(b), s = equator / pole;
  const centre: V3 = [dot(axes.x, rel), dot(axes.y, rel), dot(axes.z, rel) * s], d = len(centre);
  return { centre, c: (d - equator) * (d + equator), altitude: d - equator };
}

export interface Light {
  /** Camera to body centre, km. */ rel: V3; axes: Axes;
  /** Body to Sun, km. */ toSun: V3; sunRadius: number; /** Sunlight at the body, lux. */ lux: number;
  /** Bodies that may block the Sun: centre relative to this body, radius. */ shade: { at: V3; radius: number }[];
  /** Light from a neighbour (earthshine, moonlight): direction from the body and lux. */ fill: { dir: V3; lux: number };
  projection: { elements: number[] }; far: number;
}

export interface Shared { uExposure: { value: number }; /** The cabin as drawn this frame; space behind solid parts of it is skipped. */ uMask: { value: Texture | null }; uMaskSize: { value: Vector2 } }
export type Depth = 'reversed' | 'log' | 'normal';

const VERTEX = /* glsl */ `
  uniform mat3 uAxes;
  uniform float uSquash;
  varying vec3 vRay;
  void main() {
    vec3 v = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
    vRay = uAxes * (transpose(mat3(viewMatrix)) * v) * vec3(1.0, 1.0, uSquash);
    gl_Position = vec4(position.xy, 0.5, 1.0);
  }`;

/** Shared by every surface shader. hit() finds the ground under a pixel. */
export const SURFACE_GLSL = /* glsl */ `
  uniform vec3 uCentre, uSun, uFill;
  uniform vec2 uProj;
  uniform sampler2D uMask;
  uniform vec2 uMaskSize;
  uniform float uExposure, uC, uR, uSquash, uLux, uFillLux, uLogFar, uHills, uLow;
  varying vec3 vRay; // body axes, squashed; length chosen so that depth along the view axis is 1
  const float PI = 3.14159265;
  ${EQUIRECT}
  ${SHADOW_GLSL}
  /** True well inside a solid part of the cabin. The margin keeps texture gradients right along its edge. */
  bool hidden() {
    vec2 p = gl_FragCoord.xy / uMaskSize, d = 3.0 / uMaskSize;
    return min(min(textureLod(uMask, p + d, 0.0).a, textureLod(uMask, p - d, 0.0).a), min(textureLod(uMask, p + vec2(d.x, -d.y), 0.0).a, textureLod(uMask, p + vec2(-d.x, d.y), 0.0).a)) > 0.999;
  }
  struct Hit { float a, b, miss, edge, cover, root, t, high; bool solid; vec3 p, n; };
  #ifdef HILLS
    varying vec3 vP; varying float vHigh; // on the unit sphere; km above it
  #endif
  Hit hit() {
    Hit h;
    h.a = dot(vRay, vRay); h.b = dot(vRay, uCentre);
    h.miss = length(cross(vRay, uCentre)) / sqrt(h.a);
    #ifdef HILLS // the ground is known already: vRay leads to it
      h.edge = h.cover = h.t = 1.0; h.root = 0.0; h.solid = true; h.high = max(vHigh, 0.0);
      h.p = normalize(vP); h.n = normalize(h.p * vec3(1.0, 1.0, uSquash));
      return h;
    #endif
    h.edge = uR - h.miss;                                   // km inside the limb
    h.cover = h.b <= 0.0 ? 0.0 : clamp(h.edge / fwidth(h.miss) + 0.5, 0.0, 1.0);
    h.root = sqrt(max(h.edge * (uR + h.miss) * h.a, 0.0));
    h.t = uC / (h.b + h.root);                              // view depth in km; no cancellation
    h.p = (h.t * vRay - uCentre) / uR;                      // on the unit sphere
    h.n = normalize(h.p * vec3(1.0, 1.0, uSquash));
    h.solid = h.edge > 0.0 && h.b > 0.0; h.high = 0.0;
    if (uHills > 0.5) { // hills are drawn over this, so only sky is wanted here
      if (h.b > 0.0 && h.miss < uR - uLow) discard;
      h.edge = -1.0; h.cover = 0.0; h.solid = false;
    }
    return h;
  }
  vec2 mapUv(vec3 p) { return vec2(atan(p.y, p.x) / (2.0 * PI) + 0.5, 0.5 + asin(clamp(p.z / length(p), -1.0, 1.0)) / PI); }
  /** Screen derivatives of a map position, without the jump where longitude wraps. */
  void mapGrad(vec2 uv, out vec2 dx, out vec2 dy) {
    float a = fract(uv.x), b = fract(uv.x + 0.5) - 0.5;
    vec2 da = vec2(dFdx(a), dFdy(a)), db = vec2(dFdx(b), dFdy(b)), du = dot(da, da) < dot(db, db) ? da : db;
    dx = vec2(du.x, dFdx(uv.y)); dy = vec2(du.y, dFdy(uv.y));
  }
  void writeDepth(float t) {
    #if DEPTH == 1
      gl_FragDepth = log2(1.0 + t) * uLogFar;
    #else
      float z = (uProj.y - t * uProj.x) / t;
      gl_FragDepth = clamp(DEPTH == 0 ? z : z * 0.5 + 0.5, 0.0, 1.0);
    #endif
  }
  /** For ground made of triangles: the same depth as above, where the card's own would not match it. */
  void meshDepth() {
    #if DEPTH == 1
      writeDepth(1.0 / gl_FragCoord.w);
    #endif
  }`;

export interface Blend { blending: Blending; blendSrc?: BlendingSrcFactor; blendDst?: BlendingDstFactor; depthWrite?: boolean }
export const OVER: Blend = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, depthWrite: true };

/** Uniforms and meshes for one body. Subclasses add their own shader. */
export class Surface {
  readonly meshes: Mesh[] = [];
  readonly u: Record<string, { value: unknown }>;
  altitude = 0;
  private readonly axes = new Matrix3();
  private readonly centre = new Vector3();
  private readonly sun = new Vector3();
  private readonly fill = new Vector3();
  private readonly sunPos = new Vector4();
  private readonly shade = [new Vector4(), new Vector4()];
  protected local: V3 = [0, 0, 1];

  constructor(readonly body: BodyData, shared: Shared, protected readonly depth: Depth) {
    const { equator, pole } = datum(body);
    this.u = {
      uExposure: shared.uExposure, uMask: shared.uMask, uMaskSize: shared.uMaskSize, uAxes: { value: this.axes }, uCentre: { value: this.centre }, uSun: { value: this.sun }, uFill: { value: this.fill },
      uC: { value: 0 }, uR: { value: equator }, uSquash: { value: equator / pole }, uLux: { value: 0 }, uFillLux: { value: 0 }, uLogFar: { value: 1 }, uHills: { value: 0 }, uLow: { value: 0 },
      uProj: { value: [0, 0] }, uSunPos: { value: this.sunPos }, uShade: { value: this.shade },
    };
  }

  /** Tells the shaders which kind of depth is in use. */
  protected get mode(): { DEPTH: number } { return { DEPTH: { reversed: 0, log: 1, normal: 2 }[this.depth] }; }
  protected pass(fragment: string, blend: Blend, defines: Record<string, number> = {}): Mesh {
    const { depthWrite = false, ...b } = blend;
    const m = fullScreen(new ShaderMaterial({
      uniforms: this.u, vertexShader: VERTEX, fragmentShader: `${SURFACE_GLSL}\n${fragment}`,
      defines: { ...this.mode, ...defines }, transparent: true, ...b, depthTest: false, depthWrite,
    }));
    this.meshes.push(m);
    return m;
  }

  /** Direction from the centre to the ship, body axes. The camera may stand elsewhere. */
  foot: V3 = [0, 0, 1];
  /** What is drawn only from close by, on worlds one can land on. */
  close: CloseGround | null = null;
  /** Height of the ground in a direction from the centre, body axes, km from the datum's equator. A flattened world lies lower towards its poles. */
  heightAt([x, y, z]: V3): number {
    const { equator, pole } = datum(this.body), q = (z * equator) / pole, r = Math.hypot(x, y, q);
    return (equator + (this.heights?.at(Math.atan2(y, x) / (2 * Math.PI) + 0.5, 0.5 + Math.asin(Math.max(-1, Math.min(1, q / r))) / Math.PI) ?? 0)) / r - equator;
  }
  /** The same without hills: where heights, and the air, count from. */
  get level(): number { const { equator, pole } = datum(this.body), [x, y, z] = this.foot; return equator / Math.hypot(x, y, (z * equator) / pole) - equator; }
  /** Measured hills, once loaded. */
  heights: Heights | null = null;
  protected terrain: Terrain | null = null;
  /** The shader that colours this world's ground, to be used again on its hills. */
  protected skin: { fragment: string; defines: Record<string, number> } | null = null;
  setHeights(h: Heights): void {
    if (!this.skin) return;
    this.heights = h; this.terrain = new Terrain(this.u, h, `${SURFACE_GLSL}\n${this.skin.fragment}`, { ...this.mode, ...this.skin.defines }); this.close?.moved();
    this.meshes.splice(this.meshes.length - (this.close?.meshes.length ?? 0), 0, this.terrain.mesh); // under the rocks
  }
  /** Lays the hills out round the camera. Tells whether they are drawn. */
  protected hills(): boolean { return this.terrain?.update(this.local, this.below, this.altitude, datum(this.body).equator) ?? false; }
  /** Height of the ground below the ship, km. */
  get ground(): number { return this.heightAt(this.foot); }
  /** Which way the ground below the ship faces, body axes, over about the length of a ship. */
  get faces(): V3 {
    const R = datum(this.body).equator, f = this.foot, on = (d: V3): V3 => mul(unit(d), R + this.heightAt(unit(d))), east = unit(Math.abs(f[2]) > 0.99999 ? [1, 0, 0] : cross([0, 0, 1], f)), north = cross(f, east), s = 0.005 / R, at = (e: number, n: number) => on(add(f, add(mul(east, e), mul(north, n))));
    return unit(cross(sub(at(s, 0), at(-s, 0)), sub(at(0, s), at(0, -s))));
  }

  /** Map position (u, v) under the camera. */
  get below(): [number, number] {
    const [x, y, z] = this.local;
    return [Math.atan2(y, x) / (2 * Math.PI) + 0.5, 0.5 + Math.asin(z) / Math.PI];
  }

  /** Swaps a map and frees the old one. */
  protected swap(name: string, t: Texture): void { (this.u[name].value as Texture).dispose(); this.u[name].value = t; }

  set visible(v: boolean) { for (const m of this.meshes) m.visible = v; }
  set order(n: number) { this.meshes.forEach((m, i) => { m.renderOrder = n + i * 0.1; }); }

  update(l: Light): void {
    const f = globeFrame(l.rel, l.axes, this.body), { x, y, z } = l.axes, turn = (v: V3): V3 => [dot(x, v), dot(y, v), dot(z, v)], d = len(f.centre);
    this.altitude = f.altitude;
    this.local = [-f.centre[0] / d, -f.centre[1] / d, -f.centre[2] / d];
    this.axes.set(...x, ...y, ...z);
    this.centre.set(...f.centre);
    const s = turn(l.toSun), sl = len(s);
    this.sun.set(s[0] / sl, s[1] / sl, s[2] / sl);
    this.sunPos.set(...s, l.sunRadius);
    this.fill.set(...turn(l.fill.dir));
    this.shade.forEach((v, i) => { const o = l.shade[i]; if (o) v.set(...turn(o.at), o.radius); else v.set(0, 0, 0, 0); });
    this.u.uC.value = f.c;
    this.u.uLux.value = l.lux;
    this.u.uFillLux.value = l.fill.lux;
    this.u.uLogFar.value = 1 / Math.log2(l.far + 1);
    this.u.uProj.value = [l.projection.elements[10], l.projection.elements[14]];
  }
}
