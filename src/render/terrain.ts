import { BufferAttribute, BufferGeometry, DataTexture, Mesh, NearestFilter, NoBlending, RedIntegerFormat, ShaderMaterial, ShortType, Vector3, Vector4 } from 'three';
import { cross, unit, type V3 } from '../math/vec';

/** How a world's file of heights is laid out: rows from the north, columns from longitude 180 west, 16 bits each. */
export interface HeightFile { url: string; width: number; height: number; /** Length of one step, km. */ unit: number; /** Added to every height in the file. */ offset?: number }

/** Measured heights of a whole world, kept on the CPU too so that the ship stands on the very ground that is drawn. */
export class Heights {
  /** Lowest and highest place, km. */ readonly low: number; readonly high: number;
  constructor(readonly data: Int16Array, readonly width: number, readonly height: number, readonly unit: number, low: number, high: number) { this.low = low * unit; this.high = high * unit; }

  static async load(f: HeightFile): Promise<Heights> {
    const r = await fetch(f.url);
    if (!r.ok) throw new Error(`Missing ${f.url}. Run: npm run assets`);
    const bytes = await r.arrayBuffer(), n = f.width * f.height;
    if (bytes.byteLength !== n * 2) throw new Error(`${f.url} is missing or damaged. Run: npm run assets`);
    const raw = f.offset ? new Uint16Array(bytes) : new Int16Array(bytes), data = new Int16Array(bytes), add = f.offset ?? 0;
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < n; ) { // in small parts so that no frame is held up
      for (const end = Math.min(n, i + (1 << 20)); i < end; i++) { const v = (data[i] = raw[i] + add); if (v < low) low = v; if (v > high) high = v; }
      await new Promise((ok) => setTimeout(ok, 0));
    }
    return new Heights(data, f.width, f.height, f.unit, low, high);
  }

  /** Height at map position u, v (v = 0 at the south pole), km. */
  at(u: number, v: number): number {
    const { width: w, height: h, data } = this, x = (((u % 1) + 1) % 1) * w - 0.5, y = Math.min(h - 1.001, Math.max(0, (1 - v) * h - 0.5)), i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j;
    const a = (i + w) % w, b = (i + 1) % w;
    return ((data[j * w + a] * (1 - p) + data[j * w + b] * p) * (1 - q) + (data[(j + 1) * w + a] * (1 - p) + data[(j + 1) * w + b] * p) * q) * this.unit;
  }
}

const RINGS = 220, SPOKES = 640;
/** Height up to which hills are drawn, and from which they are pressed flat towards it, km. */
const TOP = 450, FADE = 250;

/** Rings of ground around the point below the camera, close together near it, reaching past the horizon. */
let rings: BufferGeometry | null = null;
function ground(): BufferGeometry {
  if (rings) return rings;
  const p = new Float32Array((RINGS + 1) * SPOKES * 3), index = new Uint32Array(RINGS * SPOKES * 6);
  let q = 0;
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s < SPOKES; s++) {
    const o = (r * SPOKES + s) * 3, a = (2 * Math.PI * (s + (r & 1) * 0.5)) / SPOKES;
    p[o] = Math.cos(a); p[o + 1] = Math.sin(a); p[o + 2] = (Math.exp((5 * r) / RINGS) - 1) / (Math.exp(5) - 1);
    if (r < RINGS) { const n = (s + 1) % SPOKES, A = r * SPOKES + s, B = r * SPOKES + n, C = A + SPOKES, D = B + SPOKES; index.set([A, C, B, B, C, D], q); q += 6; }
  }
  return (rings = new BufferGeometry().setAttribute('position', new BufferAttribute(p, 3)).setIndex(new BufferAttribute(index, 1)));
}

/** Reads one point of the height map, going round where longitude wraps. */
const POINT = /* glsl */ `
  uniform highp isampler2D uHeight; uniform float uUnit;
  float point(ivec2 i) { ivec2 s = textureSize(uHeight, 0); return float(texelFetch(uHeight, ivec2(((i.x % s.x) + s.x) % s.x, clamp(i.y, 0, s.y - 1)), 0).r) * uUnit; }`;
/** Which way hills face at a place on the unit sphere, for worlds without a map of slopes. Slopes are blended, or edges would show between the points of the map. */
export const HILLSIDE = /* glsl */ `${POINT}
  uniform float uRelief;
  vec3 hillside(vec3 p, vec3 n, vec2 uv) {
    vec2 s = vec2(textureSize(uHeight, 0)), q = vec2(uv.x, 1.0 - uv.y) * s - 0.5, f = fract(q); ivec2 i = ivec2(floor(q));
    float a = point(i), b = point(i + ivec2(1, 0)), c = point(i + ivec2(0, 1)), d = point(i + 1);
    vec2 sa = vec2(b - point(i + ivec2(-1, 0)), point(i + ivec2(0, -1)) - c), sb = vec2(point(i + ivec2(2, 0)) - a, point(i + ivec2(1, -1)) - d);
    vec2 sc = vec2(d - point(i + ivec2(-1, 1)), a - point(i + ivec2(0, 2))), sd = vec2(point(i + ivec2(2, 1)) - c, b - point(i + ivec2(1, 2)));
    vec2 up = mix(mix(sa, sb, f.x), mix(sc, sd, f.x), f.y) * uRelief / (2.0 * PI * uR * vec2(2.0 * max(length(p.xy), 0.02) / s.x, 1.0 / s.y));
    vec3 east = normalize(vec3(-p.y, p.x, 1e-9)), north = cross(p, east);
    return normalize(n - up.x * east - up.y * north);
  }`;

const VERTEX = /* glsl */ `${POINT}
  uniform mat3 uAxes;
  uniform vec3 uUp, uEast, uNorth;
  uniform float uAlt, uSpan, uRelief, uR, uSquash;
  varying vec3 vP, vRay; varying float vHigh;
  uniform vec4 uTexel; // map point under the eye: whole, and the rest
  /** Blended here because the card's own blending works in steps of 1/256: metres of height on a slope, enough to bury a landed ship. */
  float ground(vec2 from) {
    ivec2 size = textureSize(uHeight, 0); vec2 p = uTexel.zw + from; ivec2 i = ivec2(floor(p)) + ivec2(uTexel.xy); vec2 f = fract(p);
    if (i.y < 0) { i.y = 0; f.y = 0.0; } if (i.y > size.y - 2) { i.y = size.y - 2; f.y = 1.0; }
    return mix(mix(point(i), point(i + ivec2(1, 0)), f.x), mix(point(i + ivec2(0, 1)), point(i + 1), f.x), f.y);
  }
  void main() {
    float a = position.z * uSpan, s = sin(a), half_ = sin(0.5 * a);
    vec3 side = uEast * position.x + uNorth * position.y;
    vP = uUp * cos(a) + side * s;
    // Turned from the point under the eye, not found from scratch: the card's atan and asin are only good to tens of metres here.
    float flat0 = length(uUp.xy), flat1 = length(vP.xy), lon = atan(s * (uUp.x * side.y - uUp.y * side.x), dot(uUp.xy, vP.xy));
    float lat = atan((vP.z * flat0 - uUp.z * flat1), flat0 * flat1 + uUp.z * vP.z);
    vec2 uv = vec2(lon * float(textureSize(uHeight, 0).x) / 6.28318531, -lat * float(textureSize(uHeight, 0).y) / 3.14159265);
    float h = vHigh = ground(uv) * uRelief;
    // Offsets from the camera, built from small numbers so that nothing is lost to rounding.
    vRay = uUp * (h - uAlt - (uR + h) * 2.0 * half_ * half_) + side * (uR + h) * s;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (transpose(uAxes) * (vRay * vec3(1.0, 1.0, 1.0 / uSquash))), 1.0);
  }`;

/** The ground round the ship with its measured hills, wherever the ship is. Like all surfaces it is worked out where a flattened world is a sphere. */
export class Terrain {
  readonly mesh: Mesh;
  constructor(private readonly u: Record<string, { value: unknown }>, readonly heights: Heights, fragmentShader: string, defines: Record<string, number>) {
    const t = new DataTexture(heights.data, heights.width, heights.height, RedIntegerFormat, ShortType);
    t.internalFormat = 'R16I'; t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true;
    Object.assign(u, { uHeight: { value: t }, uUnit: { value: heights.unit }, uTexel: { value: new Vector4() }, uUp: { value: new Vector3() }, uEast: { value: new Vector3() }, uNorth: { value: new Vector3() }, uAlt: { value: 1 }, uSpan: { value: 1 }, uRelief: { value: 1 } });
    this.mesh = new Mesh(ground(), new ShaderMaterial({ uniforms: u, defines: { HILLS: 1, ...defines }, vertexShader: VERTEX, fragmentShader, side: 2, transparent: true, blending: NoBlending })); // solid, but drawn in turn with the other worlds: after the stars, not before
    this.mesh.frustumCulled = false;
  }

  /** `up` is where the camera is, `below` the map position under it. Tells whether the hills are drawn. */
  update(up: V3, [u, v]: [number, number], altitude: number, R: number): boolean {
    const { width: w, height: h, low, high } = this.heights, on = altitude < TOP; this.mesh.visible = on; this.u.uHills.value = on ? 1 : 0;
    if (!on) return false;
    const east = unit(cross([0, 0, 1], up)), north = cross(up, east) as V3, set = (k: string, a: V3) => (this.u[k].value as Vector3).set(...a), x = u * w - 0.5, y = (1 - v) * h - 0.5;
    (this.u.uTexel.value as Vector4).set(Math.floor(x), Math.floor(y), x - Math.floor(x), y - Math.floor(y));
    set('uUp', up); set('uEast', east); set('uNorth', north);
    this.u.uAlt.value = altitude; this.u.uLow.value = 0.01 - Math.min(0, low);
    const deep = R + Math.min(0, low); // down to the horizon, then as far as the tallest peak can still show
    this.u.uSpan.value = Math.acos(deep / Math.max(deep + 0.5, R + altitude)) + Math.acos(deep / (R + high));
    this.u.uRelief.value = 1 - Math.min(1, Math.max(0, (altitude - FADE) / (TOP - FADE)));
    return true;
  }
}
