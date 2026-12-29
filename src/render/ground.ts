import { BufferAttribute, CustomBlending, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, ShaderMaterial, SrcColorFactor, Vector2, Vector3, Vector4, ZeroFactor } from 'three';
import type { Light } from './surface';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';

/**
 * Ground closer than any map shows: small craters, dust and rocks. All of it is invented, but it belongs to its place:
 * everything follows from a spot's position on the body, so whoever comes back finds the same ground.
 */
export const LAYERS = 8;
/** What sets one world's ground apart: how many of the crater cells are filled, rocks against the Moon's, wind ripples, and how much light the sky sends into a shadow. */
export interface Soil { craters: number; rocks: number; ripples: number; sky: number; /** Cloud tops: billows this many times larger than ground detail, drawn out along the winds. */ clouds?: number }
export const MOON_SOIL: Soil = { craters: 1, rocks: 1, ripples: 0, sky: 0.05 };
/** Air wears small craters away and heaps up sand. */
export const MARS_SOIL: Soil = { craters: 0.4, rocks: 1.5, ripples: 1, sky: 0.3 };
/** The other worlds, by what is known of each: air and young ground leave few craters, ice few rocks. */
export const SOILS: Record<string, Soil> = {
  mars: MARS_SOIL,
  mercury: { craters: 1, rocks: 0.9, ripples: 0, sky: 0.05 },
  io: { craters: 0, rocks: 0.7, ripples: 0.5, sky: 0.08 }, // no impact crater has ever been found there; its plains have ridges like dunes
  europa: { craters: 0.06, rocks: 0.6, ripples: 0, sky: 0.12 },
  ganymede: { craters: 0.8, rocks: 0.6, ripples: 0, sky: 0.08 },
  callisto: { craters: 1, rocks: 0.6, ripples: 0, sky: 0.05 },
  pluto: { craters: 0.35, rocks: 0.4, ripples: 0.8, sky: 0.12 }, // dunes of methane ice (Telfer et al. 2018)
  titan: { craters: 0, rocks: 1.8, ripples: 0.5, sky: 0.8 }, // cobbles of water ice where Huygens came down
  earth: { craters: 0, rocks: 0.3, ripples: 0.3, sky: 0.35 },
  venus: { craters: 0, rocks: 2.2, ripples: 0, sky: 0.75 }, // slabs, as the Venera landers saw
  jupiter: { craters: 0, rocks: 0, ripples: 0, sky: 1, clouds: 90 }, saturn: { craters: 0, rocks: 0, ripples: 0, sky: 1, clouds: 110 },
  uranus: { craters: 0, rocks: 0, ripples: 0, sky: 1, clouds: 120 }, neptune: { craters: 0, rocks: 0, ripples: 0, sky: 1, clouds: 100 },
};
/** How far wind draws the billows out from west to east. */
const DRAWN = 2.6;
/** Length of the two sorts of ripple, metres, and the way the wind blew. */
const WAVES = [0.45, 7] as const, WIND = [Math.cos(0.7), Math.sin(0.7)] as const;
/** Crater cells of each layer, metres, and how far each layer's grid is turned so that no rows show. */
export const cellOf = (i: number): number => 1.3 * 2.3 ** i;
const turnOf = (i: number): number => 0.5 + i * 1.94;
/** Height above ground at which rocks are laid out, km. */
export const ROCKS_BELOW = 1.5;
const PATCH = Math.PI / 90;

/** A flat map laid on the body: middle, east and north, body axes. */
export interface Patch { up: V3; east: V3; north: V3; key: string }
/** The patch a place belongs to. One already in use is kept until well past its edge. */
export function patchAt(p: V3, now: Patch | null): Patch {
  const u = unit(p);
  if (now && dot(u, now.up) > Math.cos(PATCH * 1.2)) return now;
  const lat = Math.round(Math.asin(Math.max(-1, Math.min(1, u[2]))) / PATCH) * PATCH, step = PATCH / Math.max(0.03, Math.cos(lat)), lon = Math.round(Math.atan2(u[1], u[0]) / step) * step;
  const up: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)], east: V3 = [-Math.sin(lon), Math.cos(lon), 0];
  return { up, east, north: cross(up, east), key: `${Math.round(lat / PATCH)},${Math.round(lon / step)}` };
}

const hash = (x: number, y: number, k: number): number => {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(k | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Two sorts of rock: many small ones close by, few large ones further out. Metres; `half` is how many cells they reach. */
const SORTS = [{ cell: 4, half: 32, share: 0.32, least: 0.09, most: 0.7 }, { cell: 30, half: 26, share: 0.2, least: 0.5, most: 3 }] as const;
const MOST = SORTS.reduce((t, s) => t + Math.ceil((2 * s.half + 1) ** 2 * s.share * 1.7), 0);
export interface Rock { /** Place on the patch, metres east and north. */ e: number; n: number; size: number; seed: number; reach: number }
/** Every rock round a place on a patch. */
export function rocksRound(e: number, n: number, thick = 1): Rock[] {
  const out: Rock[] = [];
  SORTS.forEach((s, k) => {
    const x = Math.floor(e / s.cell), y = Math.floor(n / s.cell);
    for (let j = y - s.half; j <= y + s.half; j++) for (let i = x - s.half; i <= x + s.half; i++) {
      if (hash(i, j, k * 8) > s.share * thick || out.length >= MOST) continue;
      out.push({ e: (i + hash(i, j, k * 8 + 1)) * s.cell, n: (j + hash(i, j, k * 8 + 2)) * s.cell, size: Math.min(s.most, s.least * (1 - hash(i, j, k * 8 + 3)) ** -0.6), seed: hash(i, j, k * 8 + 4), reach: s.half * s.cell });
    }
  });
  return out;
}

/** GLSL for the ground itself. Fills in how the surface leans and how bright it is, and the shadow of the ship. */
export const GROUND_GLSL = /* glsl */ `
  uniform vec3 uEastM, uNorthM, uShip, uShipX, uShipY;
  uniform vec4 uGrid[${LAYERS}];
  uniform vec4 uGridTurn[${LAYERS}];
  uniform float uNear, uShipOn, uCraters, uRipples, uCloud;
  uniform vec2 uWave;
  uniform sampler2D uOutline;
  vec4 chance(ivec2 c, int k) {
    uvec4 v = uvec4(uint(c.x), uint(c.y), uint(k), 0x9e3779b9u);
    v = v * 1664525u + 1013904223u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    v ^= v >> 16u; v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    return vec4(v >> 8u) / 16777216.0;
  }
  /** Smooth noise: slope and height. */
  vec3 dust(vec2 p, ivec2 c, int k) {
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p), w = f * f * (3.0 - 2.0 * f), d = 6.0 * f * (1.0 - f); i += c;
    float a = chance(i, k).x, b = chance(i + ivec2(1, 0), k).x, e = chance(i + ivec2(0, 1), k).x, g = chance(i + 1, k).x, m = a - b - e + g;
    return vec3(d * (vec2(b - a, e - a) + m * w.yx), a + (b - a) * w.x + (e - a) * w.y + m * w.x * w.y);
  }
  /** at: metres from the eye, body axes. */
  void closeUp(vec3 at) {
    vec2 q = vec2(dot(at, uEastM), dot(at, uNorthM)), px = dFdx(q), py = dFdy(q);
    if (uNear > 0.0) {
      float foot = max(length(px), length(py)); vec2 lean = vec2(0.0); float tone = 0.0;
      float sand = 0.5;
      for (int i = 0; i < ${LAYERS}; i++) {
        vec4 t = uGridTurn[i]; float seen = 1.0 - smoothstep(0.05, 0.22, foot / t.z);
        if (seen <= 0.0) continue;
        // Cells are counted from the one below the eye, so that no digits are lost.
        vec2 p = vec2(t.x * q.x + t.y * q.y, t.x * q.y - t.y * q.x) / t.z + uGrid[i].zw, g = vec2(0.0); ivec2 base = ivec2(uGrid[i].xy);
        vec4 c = chance(ivec2(floor(p)) + base, i);
        float r = mix(0.07, 0.31, c.x * c.x); vec2 d = fract(p) - mix(vec2(1.6 * r), vec2(1.0 - 1.6 * r), c.yz); float x = length(d) / r;
        if (x < 1.6 && x > 1e-4 && fract(c.w * 37.0) < uCraters) {
          float k = mix(0.07, 0.62, c.w * c.w);
          g += d / (x * r) * k * (x * (1.0 - smoothstep(0.8, 1.04, x)) - 0.42 * smoothstep(0.94, 1.1, x) * (1.0 - smoothstep(1.1, 1.6, x)));
          tone += 0.12 * k * seen * smoothstep(1.6, 1.0, x);
        }
        if (uCloud > 0.0) { vec3 n = dust(p * 2.0, base * 2, i + 20); float soft = smoothstep(0.0, 5.0, float(i)); g += n.xy * 0.3 * soft; tone += (n.z - 0.5) * 0.1 * soft * seen; }
        else if (i % 3 == 0) { vec3 n = dust(p * 2.0, base * 2, i + 20); g += n.xy * 0.15; tone += (n.z - 0.5) * 0.12 * seen; if (i == 6) sand = n.z; } // the dearest part, so not in every layer
        lean += seen * vec2(t.x * g.x - t.y * g.y, t.y * g.x + t.x * g.y);
      }
      if (uRipples > 0.0) { // in drifts, not everywhere
        float drift = uRipples * smoothstep(0.45, 0.7, sand), along = dot(q, vec2(${WIND[0].toFixed(6)}, ${WIND[1].toFixed(6)})), bent = dot(q, vec2(${(-WIND[1]).toFixed(6)}, ${WIND[0].toFixed(6)}));
        vec2 l = vec2(${WAVES[0].toFixed(3)}, ${WAVES[1].toFixed(3)}), w = along / l + uWave + 0.35 * sin(bent / l * vec2(0.9, 0.7)), clear = drift * (1.0 - smoothstep(vec2(0.1), vec2(0.35), foot / l));
        lean += dot(cos(6.2831853 * w) * clear, vec2(0.16, 0.2)) * vec2(${WIND[0].toFixed(6)}, ${WIND[1].toFixed(6)}); tone += dot(sin(6.2831853 * w) * clear, vec2(0.05, 0.04));
      }
      gLean = -(lean.x * uEastM + lean.y * uNorthM) * uNear * max(1.0, uCloud); gTone = 1.0 + tone * uNear;
    }
    if (uShipOn > 0.5) {
      vec3 d = at - uShip; float far = -dot(d, uSun); vec2 s = 0.5 + vec2(dot(d, uShipX), dot(d, uShipY));
      // The Sun is not a point: edges blur by 1/107 of the way the shadow falls.
      if (far > 0.0 && all(greaterThan(s, vec2(0.0))) && all(lessThan(s, vec2(1.0)))) gShade = 1.0 - textureLod(uOutline, s, max(0.0, log2(far * 0.0093 * length(uShipX) * 512.0))).a;
    }
  }`;

const ROCK_VERTEX = /* glsl */ `
  uniform mat3 uAxes; uniform vec3 uOrigin, uSun, uShip; uniform float uShipLow;
  attribute vec3 aAt, aUp; attribute vec3 aRock; // size, seed, reach
  varying vec3 vRay, vP; varying float vHigh;
  void main() {
    vec3 at = aAt + uOrigin, side = normalize(cross(aUp, vec3(0.31, 0.2, 0.93))), front = cross(side, aUp);
    float a = aRock.y * 6.2832, size = aRock.x * (1.0 - smoothstep(0.75, 0.98, length(at - aUp * dot(at, aUp)) / aRock.z));
    vec3 off = at - uShip; size *= mix(1.0, smoothstep(3.5, 5.0, length(off - aUp * dot(off, aUp))), uShipLow); // none under a ship that stands
    // Each is dented in its own way, from one common ball.
    vec3 s = position * (1.0 + 0.3 * sin(dot(position, vec3(3.1, 1.7, 2.3)) * 1.6 + aRock.y * 40.0) + 0.16 * sin(dot(position, vec3(-2.2, 4.1, 1.3)) * 2.1 + aRock.y * 91.0));
    s *= vec3(1.0, 0.6 + 0.35 * fract(aRock.y * 17.0), 0.7 + 0.4 * fract(aRock.y * 29.0));
    vec3 p = side * (s.x * cos(a) - s.z * sin(a)) + front * (s.x * sin(a) + s.z * cos(a)) + aUp * (s.y + 0.22);
    #ifdef SHADOW
      float high = max(0.0, dot(p, aUp)), sun = dot(uSun, aUp);
      p = p - aUp * dot(p, aUp) + aUp * high; p -= uSun * high / max(sun, 0.07);
      p -= aUp * dot(p, aUp); if (sun < 0.02) size = 0.0;
    #endif
    vec3 e = at + p * size; vP = p * size; vHigh = dot(vP, aUp);
    #ifdef SHADOW
      e *= 0.997; // a hair nearer, so that it lies on the ground
    #endif
    vRay = e * 0.001;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (transpose(uAxes) * vRay), 1.0);
  }`;

/** The rocks round the ship and their shadows. */
export class Rocks {
  readonly meshes: Mesh[];
  /** Plain lumps for the shadows, rounder ones for the rocks. */
  private readonly shapes = [0, 1].map((detail) => new InstancedBufferGeometry().setAttribute('position', new IcosahedronGeometry(detail ? 0.5 : 0.52, detail).getAttribute('position') as BufferAttribute) as InstancedBufferGeometry);
  private readonly at = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly up = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly rock = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private origin: V3 = [0, 0, 0];
  private key = '';

  /** `shade` is GLSL that offers `vec3 stone(vec3 at, vec3 n, vec3 v)`. */
  constructor(private readonly u: Record<string, { value: unknown }>, shade: string, private readonly soil: Soil, also: Record<string, number>) {
    for (const g of this.shapes) { g.setAttribute('aAt', this.at).setAttribute('aUp', this.up).setAttribute('aRock', this.rock); g.instanceCount = 0; }
    Object.assign(u, { uOrigin: { value: new Vector3() }, uShipLow: { value: 0 } });
    const make = (shape: number, defines: Record<string, number>, fragmentShader: string, blend: object) => { const m = new Mesh(this.shapes[shape], new ShaderMaterial({ uniforms: u, defines: { ...also, ...defines }, vertexShader: ROCK_VERTEX, fragmentShader, transparent: true, ...blend })); m.frustumCulled = false; m.visible = false; return m; };
    this.meshes = [
      make(0, { SHADOW: 1 }, `${shade}\n void main() { if (hidden()) discard; meshDepth(); gl_FragColor = vec4(vec3(${soil.sky.toFixed(3)}), 1.0); }`, { blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, depthWrite: false, side: 2 }),
      make(1, {}, `${shade}\n varying vec3 vP; varying float vHigh; void main() { if (hidden() || vHigh < 0.0) discard; meshDepth(); vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), v = -normalize(vRay); if (dot(n, v) < 0.0) n = -n; gl_FragColor = vec4(min(stone(vRay, n, v) * uExposure, 6.0e4), 1.0); }`, { blending: NoBlending, side: 2 }),
    ];
  }

  /** The ground has changed: lay them out again. */
  moved(): void { this.key = ''; }

  /** `eye` is in body axes from the centre, km; `radius` gives the ground's distance from the centre in a direction, km. */
  update(eye: V3, height: number, patch: Patch, radius: (d: V3) => number): void {
    const on = height < ROCKS_BELOW; for (const m of this.meshes) m.visible = on;
    if (!on) return;
    const e = dot(eye, patch.east) * 1000, n = dot(eye, patch.north) * 1000, key = `${patch.key} ${Math.round(e / 16)} ${Math.round(n / 16)}`;
    if (key !== this.key) { this.key = key; this.lay(eye, e, n, patch, radius); }
    (this.u.uOrigin.value as Vector3).set(...mul(sub(this.origin, eye), 1000));
  }

  private lay(eye: V3, e: number, n: number, patch: Patch, radius: (d: V3) => number): void {
    this.origin = eye;
    const spot = (a: number, b: number): V3 => { // straight down onto the patch, then out to the ground there
      const flat = add(mul(patch.east, a / 1000), mul(patch.north, b / 1000)), l2 = dot(flat, flat), on = (r: number) => add(flat, mul(patch.up, Math.sqrt(r * r - l2)));
      return on(radius(unit(on(len(eye)))));
    };
    const all = rocksRound(e, n, this.soil.rocks);
    all.forEach((k, i) => {
      const p = spot(k.e, k.n), a = sub(spot(k.e + 5, k.n), p), b = sub(spot(k.e, k.n + 5), p);
      this.at.set(mul(sub(p, eye), 1000), i * 3); this.up.set(unit(cross(a, b)), i * 3); this.rock.set([k.size, k.seed, k.reach], i * 3);
    });
    for (const g of this.shapes) g.instanceCount = all.length; this.at.needsUpdate = this.up.needsUpdate = this.rock.needsUpdate = true;
  }
}

/** Uniforms for GROUND_GLSL. */
export const groundUniforms = (): Record<string, { value: unknown }> => ({
  uEastM: { value: new Vector3() }, uNorthM: { value: new Vector3() }, uNear: { value: 0 }, uGrid: { value: Array.from({ length: LAYERS }, () => new Vector4()) },
  uGridTurn: { value: Array.from({ length: LAYERS }, (_, i) => new Vector4(Math.cos(turnOf(i)), Math.sin(turnOf(i)), cellOf(i), 0)) },
  uShip: { value: new Vector3() }, uShipX: { value: new Vector3() }, uShipY: { value: new Vector3() }, uShipOn: { value: 0 }, uCraters: { value: 1 }, uRipples: { value: 0 }, uCloud: { value: 0 }, uWave: { value: new Vector2() }, uOutline: { value: null },
});
/** Where the eye stands in each layer's grid: whole cells, and the rest. */
export function gridAt(eye: V3, patch: Patch, i: number): [number, number, number, number] {
  const e = dot(eye, patch.east) * 1000, n = dot(eye, patch.north) * 1000, c = Math.cos(turnOf(i)), s = Math.sin(turnOf(i)), x = (c * e + s * n) / cellOf(i), y = (c * n - s * e) / cellOf(i);
  return [Math.floor(x), Math.floor(y), x - Math.floor(x), y - Math.floor(y)];
}

/** Everything close up on one world. `u` are the uniforms it shares with the world's own shaders. */
export class CloseGround {
  private readonly rocks: Rocks | null;
  private patch: Patch | null = null;
  /** Over clouds, how many metres count as one. */ private readonly scale: number;
  /** Tells whether a place is dry, on a world with seas: rocks do not lie on water. */
  dry: ((d: V3) => boolean) | null = null;
  constructor(private readonly u: Record<string, { value: unknown }>, shade: string, soil: Soil, defines: Record<string, number>) {
    Object.assign(u, groundUniforms()); u.uCraters.value = soil.craters; u.uRipples.value = soil.ripples; u.uCloud.value = soil.clouds ?? 0; this.scale = soil.clouds ?? 1;
    this.rocks = soil.rocks ? new Rocks(u, shade, soil, defines) : null;
  }
  get meshes(): Mesh[] { return this.rocks?.meshes ?? []; }
  moved(): void { this.rocks?.moved(); }
  hide(): void { this.u.uNear.value = 0; for (const m of this.meshes) m.visible = false; }

  /** `heightAt` gives the ground's height over `R` in a direction from the centre, body axes, km. */
  update(l: Light, R: number, heightAt: (d: V3) => number): void {
    this.hide();
    const { x, y, z } = l.axes, eye: V3 = [-dot(x, l.rel), -dot(y, l.rel), -dot(z, l.rel)], d = len(eye), height = d - R - heightAt(mul(eye, 1 / d)), k = this.scale;
    if (height > 9 * k) return;
    this.u.uNear.value = Math.min(1, (9 - height / k) / 5);
    const flat = (this.patch = patchAt(eye, this.patch)), p: Patch = k === 1 ? flat : { ...flat, east: mul(flat.east, 1 / k / DRAWN), north: mul(flat.north, 1 / k) }, e = dot(eye, p.east) * 1000, n = dot(eye, p.north) * 1000, part = (v: number) => v - Math.floor(v);
    (this.u.uEastM.value as Vector3).set(...p.east); (this.u.uNorthM.value as Vector3).set(...p.north);
    for (let i = 0; i < LAYERS; i++) (this.u.uGrid.value as Vector4[])[i].set(...gridAt(eye, p, i));
    (this.u.uWave.value as Vector2).set(...(WAVES.map((l) => part((e * WIND[0] + n * WIND[1]) / l)) as [number, number]));
    if (this.rocks && (!this.dry || this.dry(mul(eye, 1 / d)))) this.rocks.update(eye, height, p, (q) => R + heightAt(q));
  }
}
