import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Points, ShaderMaterial, Vector2, Vector3 } from 'three';
import type { StarCatalogue } from '../data/stars';
import type { V3 } from '../math/vec';
import { blackBody } from '../sim/colour';
import { MAG0_LUX, temperatureFromBV } from '../sim/photometry';

// A star is a point: its light lands in a spot of fixed size whatever the resolution, and only
// brightness changes. Bright stars look larger because more of the same spot clears the display floor.
const vertex = /* glsl */ `
  uniform vec3 uHi, uLo;
  uniform vec2 uPixel; // tangent of one pixel, drawing buffer height
  uniform float uExposure, uFade;
  attribute vec3 aColour;
  attribute float aLight;
  varying vec3 vLight;
  varying float vRadius;
  const float SIGMA = 0.62, FLOOR = 0.004, HALO = 0.0060; // halo peak relative to core
  void main() {
    #if MODE == 0 // catalogue star, parsecs, absolute magnitude
      vec3 d = (position - uHi) - uLo;
      float r2 = max(dot(d, d), 1e-20);
      float lux = ${MAG0_LUX} * 100.0 / r2 * exp2(-1.3287712 * aLight);
      vec3 dir = d / sqrt(r2);
    #elif MODE == 1 // no known distance: direction, apparent magnitude
      float lux = ${MAG0_LUX} * exp2(-1.3287712 * aLight);
      vec3 dir = position;
    #else // Solar System body too small to resolve: direction, lux
      float lux = aLight;
      vec3 dir = position;
    #endif
    lux *= uFade;
    vec3 v = (viewMatrix * vec4(dir, 0.0)).xyz;
    float c = -v.z;
    // Light per pixel divided by the pixel's solid angle gives luminance.
    float peak = c > 0.0 ? lux * uExposure / (uPixel.x * uPixel.x * c * c * c) / (6.2831853 * SIGMA * SIGMA) : 0.0;
    if (peak < FLOOR) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
    // A faint wider skirt, as any lens or eye adds, lets magnitude 0 outrank magnitude 3 once both cores are white.
    vRadius = min(max(SIGMA * sqrt(2.0 * log(peak / FLOOR)), 1.9 * sqrt(2.0 * max(0.0, log(peak * HALO / FLOOR)))) + 0.8, 16.0);
    vLight = aColour * min(peak, 6.0e4);
    gl_Position = projectionMatrix * vec4(v, 1.0);
    gl_Position.z = 0.5 * gl_Position.w; // depth is not tested; keep inside the clip volume
    gl_PointSize = 2.0 * vRadius;
  }`;
const fragment = /* glsl */ `
  varying vec3 vLight;
  varying float vRadius;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0 * vRadius;
    gl_FragColor = vec4(vLight * (exp(-dot(p, p) / (2.0 * 0.62 * 0.62)) + 0.0060 * exp(-dot(p, p) / (2.0 * 1.9 * 1.9))), 1.0);
  }`;

export interface PointUniforms { uExposure: { value: number }; uPixel: { value: Vector2 } }

function points(geometry: BufferGeometry, mode: number, shared: PointUniforms, extra = {}): Points {
  const p = new Points(geometry, new ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, defines: { MODE: mode },
    uniforms: { ...shared, uHi: { value: new Vector3() }, uLo: { value: new Vector3() }, uFade: { value: 1 }, ...extra },
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  }));
  p.frustumCulled = false;
  return p;
}

export class StarField {
  readonly near: Points;
  readonly backdrop: Points;
  private readonly hi = new Vector3();
  private readonly lo = new Vector3();

  constructor(c: StarCatalogue, shared: PointUniforms, taken: readonly number[] = [], /** 1 shows all, 0 none. */ fade = { value: 1 }, homely = { value: 1 }) {
    const colour = new Float32Array(c.total * 3), cache = new Map<number, V3>();
    for (let i = 0; i < c.total; i++) {
      // Stars without a measured colour are left white rather than guessed.
      const key = Number.isNaN(c.bv[i]) ? 6500 : Math.round(temperatureFromBV(Math.max(-0.4, c.bv[i])) / 50) * 50;
      let rgb = cache.get(key);
      if (!rgb) cache.set(key, (rgb = Number.isNaN(c.bv[i]) ? [1, 1, 1] : blackBody(key)));
      colour.set(rgb, i * 3);
    }
    const light = c.mag.slice(); for (const i of taken) light[i] = 99; // drawn as a real body instead
    const slice = (a: number, b: number) => new BufferGeometry()
      .setAttribute('position', new BufferAttribute(c.position.slice(a * 3, b * 3), 3))
      .setAttribute('aColour', new BufferAttribute(colour.slice(a * 3, b * 3), 3))
      .setAttribute('aLight', new BufferAttribute(light.slice(a, b), 1));
    this.near = points(slice(0, c.real), 0, shared, { uHi: { value: this.hi }, uLo: { value: this.lo }, uFade: fade });
    this.backdrop = points(slice(c.real, c.total), 1, shared, { uFade: homely }); // only right near the Sun
  }

  /** Ship position in parsecs. Split in two so nearby stars hold still while the ship moves a few km. */
  setObserver(p: V3): void {
    const h: V3 = [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];
    this.hi.set(...h);
    this.lo.set(p[0] - h[0], p[1] - h[1], p[2] - h[2]);
  }
}

/** Bodies that cover about a pixel or less, drawn exactly like stars. */
export class BodyPoints {
  readonly points: Points;
  private readonly geometry = new BufferGeometry();

  constructor(max: number, shared: PointUniforms) {
    for (const [n, k] of [['position', 3], ['aColour', 3], ['aLight', 1]] as const) {
      this.geometry.setAttribute(n, new BufferAttribute(new Float32Array(max * k), k).setUsage(DynamicDrawUsage));
    }
    this.points = points(this.geometry, 2, shared);
  }

  set(list: { dir: V3; lux: number; colour: V3 }[]): void {
    const { position, aColour, aLight } = this.geometry.attributes as Record<string, BufferAttribute>;
    list.forEach((b, i) => { position.setXYZ(i, ...b.dir); aColour.setXYZ(i, ...b.colour); aLight.setX(i, b.lux); });
    position.needsUpdate = aColour.needsUpdate = aLight.needsUpdate = true;
    this.geometry.setDrawRange(0, list.length);
  }
}
