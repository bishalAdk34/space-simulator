import { AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Scene, ShaderMaterial, SphereGeometry, Vector3, type PerspectiveCamera } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fullScreen } from '../render/screen';
import { random } from '../ship/material';
import { portal, width } from './portal';
import { FAR, girth, type Raid } from './raid';
import { type Saucer, SKIN } from './saucer';

const NOISE = /* glsl */ `
  float dice(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
    return mix(mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y), mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + e.yyy), f.x), f.y), f.z); }`;
const MAX_ROCKS = 60, STREAKS = 700, MAX_ALIENS = 10, MAX_SHOTS = 96, MAX_ORBS = 160;

/** A tumbling lump of rock: a few big dents, craters of all sizes, and broken edges. */
function boulder(seed: number): BufferGeometry {
  const rnd = random(seed), dir = () => { const z = rnd() * 2 - 1, a = rnd() * 6.283, s = Math.sqrt(1 - z * z); return new Vector3(Math.cos(a) * s, Math.sin(a) * s, z); };
  const g0 = new IcosahedronGeometry(1, 14); g0.deleteAttribute('uv'); g0.deleteAttribute('normal');
  const g = mergeVertices(g0, 1e-4), p = g.attributes.position as BufferAttribute, v = new Vector3(), stretch = new Vector3(1, 0.72 + rnd() * 0.2, 0.62 + rnd() * 0.25);
  const waves = Array.from({ length: 16 }, (_, i) => ({ d: dir(), f: 1.2 + i * 0.42, s: rnd() * 6.283, a: 0.13 / (1 + i * 0.42) ** 1.7 })), cuts = Array.from({ length: 6 }, () => ({ d: dir(), h: 0.72 + rnd() * 0.2 })), pits = Array.from({ length: 26 }, () => ({ d: dir(), r: 0.07 + 0.36 * rnd() ** 3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let r = 1;
    for (const w of waves) r += w.a * Math.sin(v.dot(w.d) * w.f * 3 + w.s);
    for (const c of cuts) { const k = v.dot(c.d); if (k > 0.05) r = Math.min(r, (c.h / k) * 0.35 + r * 0.65); }
    for (const c of pits) { const a = Math.acos(Math.min(1, v.dot(c.d))) / c.r; if (a < 1) r -= c.r * 0.26 * (1 - a * a); else if (a < 1.35) r += c.r * 0.07 * (1 - (a - 1) / 0.35); }
    v.multiplyScalar(r).multiply(stretch); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

export const paint = (g: BufferGeometry, colour: number, glow: number): BufferGeometry => {
  const n = g.attributes.position.count, c = new Color(colour), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, glow], i * 4);
  g.deleteAttribute('uv'); return (g.index ? g.toNonIndexed() : g).setAttribute('aPaint', new BufferAttribute(a.length === (g.index ? g.index.count : n) * 4 ? a : new Float32Array((g.index ? g.index.count : n) * 4).map((_, i) => [c.r, c.g, c.b, glow][i % 4]), 4));
};
/** The raiders' craft when the model is missing: a dark shell with two arms reaching forward past a slit of light. Faces +z, towards the player. */
export function raider(): BufferGeometry {
  const at = (g: BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ry).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), rx)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), rz)), new Vector3(sx, sy, sz)));
  // A horn: a tapering, flattened tube along a curve.
  const horn = (pts: [number, number, number][], thick: number[], flat: number) => {
    const path = new CatmullRomCurve3(pts.map((q) => new Vector3(...q))), N = 28, M = 12, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, c = path.getPoint(t), d = path.getTangent(t), out = new Vector3(0, 1, 0).cross(d).normalize(), k = t * (thick.length - 1), a = Math.min(thick.length - 2, Math.floor(k)), w = thick[a] + (thick[a + 1] - thick[a]) * (k - a);
      for (let m = 0; m < M; m++) { const g = (m / M) * 2 * Math.PI, q = c.clone().addScaledVector(out, Math.cos(g) * w).add(new Vector3(0, Math.sin(g) * w * flat, 0)); pos.push(q.x, q.y, q.z); }
    }
    for (let i = 0; i < N; i++) for (let m = 0; m < M; m++) { const a = i * M + m, b = i * M + (m + 1) % M; idx.push(a, b, a + M, b, b + M, a + M); }
    const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const DARK = 0x3a3d3c, BLACK = 0x1d1f1f, RED = 0xff2a08;
  const parts = [paint(at(new SphereGeometry(1, 36, 20), 0, 0, -1, 0, 0, 0, 3.6, 1.7, 5.6), DARK, 0), paint(at(new SphereGeometry(1, 24, 14), 0, 1.1, -2.2, 0, 0, 0, 1.7, 1.2, 3.2), BLACK, 0), paint(at(new SphereGeometry(1, 28, 12), 0, 0.15, 3.35, 0, 0, 0, 2.2, 0.34, 1.0), RED, 4), paint(at(new SphereGeometry(1, 20, 10), 0, -0.9, 2.2, 0, 0, 0, 1.5, 0.8, 1.9), BLACK, 0)];
  for (const s of [1, -1]) {
    parts.push(paint(horn([[2.0 * s, 0.1, -2.5], [6.2 * s, 0.9, -3.2], [10 * s, 0.4, 0.5], [9.6 * s, -0.8, 6], [6.4 * s, -1.3, 10.5]], [1.7, 1.5, 1.25, 0.8, 0.06], 0.6), DARK, 0)); // reaching round and forward
    parts.push(paint(horn([[1.4 * s, 0.9, -2.5], [2.9 * s, 3.4, -4.6], [3.5 * s, 5.6, -8]], [0.9, 0.55, 0.05], 0.9), BLACK, 0)); // back fins
    parts.push(paint(horn([[7.6 * s, 1.35, -2.4], [10.3 * s, 1.0, 0.6], [10.1 * s, 0.05, 4.6]], [0.1, 0.24, 0.08], 0.8), RED, 3)); // seams of light
    parts.push(paint(at(new CylinderGeometry(0.75, 0.95, 2.4, 14), s * 1.7, 0, -6.2, Math.PI / 2), BLACK, 0), paint(at(new SphereGeometry(0.66, 12, 8), s * 1.7, 0, -7.3), 0xffb070, 4));
  }
  return mergeGeometries(parts)!;
}

const LIT = /* glsl */ `
  uniform vec3 uSun; varying vec3 vN, vP; varying float vFar;
  // Sunlight from where the Sun really is, and the glow of the drive from behind the viewer, so that nothing is a black hole.
  vec3 lit(vec3 colour, vec3 n) { vec3 v = normalize(-vP); return colour * (vec3(1.0, 0.97, 0.92) * 1.9 * max(dot(n, uSun), 0.0) + vec3(0.62, 0.70, 0.80) * (0.10 + 0.38 * max(dot(n, v), 0.0))) + vec3(0.32, 0.38, 0.46) * pow(1.0 - max(dot(n, v), 0.0), 4.0) * 0.28; }`;
const FACE = 'vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); mat3 m = mat3(instanceMatrix); vN = normalize(normalMatrix * (m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]))))); vP = p.xyz; vFar = -p.z; gl_Position = projectionMatrix * p;';

/** Everything met on the way, and the look of travelling itself. Positions are metres in the ship's axes. */
export class RaidView {
  readonly scene = new Scene();
  visible = false;
  /** The first frame draws it all with nothing in it, so that the graphics card is ready before the first trip. */
  private fresh = true;
  private readonly world = new Group();
  private readonly u = { uSun: { value: new Vector3(0, 1, 0) }, uTime: { value: 0 }, uFlow: { value: 0 }, uPower: { value: 0 }, uFlash: { value: 0 }, uShift: { value: new Vector3() }, uTurn: { value: new Matrix4() }, uProj: { value: [1, 1] } };
  private readonly rocks: InstancedMesh[];
  /** The small fighters: always the craft made in code, so that they are told apart. */ private readonly darts: InstancedMesh;
  private readonly aliens: InstancedMesh; private saucers = false;
  private readonly gates: InstancedMesh;
  private readonly bolts: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly rings: InstancedMesh;
  private readonly orbs: InstancedMesh;
  private readonly shots: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor() {
    const u = this.u;
    const stone = new ShaderMaterial({ uniforms: u, vertexShader: `varying vec3 vN, vP, vO; varying float vFar, vTone, vHot; void main() { mat4 at = instanceMatrix; vHot = at[0].w; at[0].w = 0.0; vO = position; vTone = fract(length(at[0].xyz) * 7.31); ${FACE.replaceAll('instanceMatrix', 'at')} }`,
      fragmentShader: `${NOISE}${LIT} varying vec3 vO; varying float vTone, vHot;
        void main() {
          float near = 1.0 - smoothstep(60.0, 420.0, vFar), a = lump(vO * 5.0), b = lump(vO * 14.0), c = near > 0.0 ? lump(vO * 46.0) : 0.5;
          vec3 n = normalize(vN), g = vec3(dFdx(b * 0.5 + c * 0.35), dFdy(b * 0.5 + c * 0.35), 0.0);
          n = normalize(n - g * 0.8 * near);
          vec3 colour = mix(vec3(0.105, 0.092, 0.080), vec3(0.20, 0.155, 0.115), vTone) * (0.55 + 0.5 * a + 0.35 * b + 0.3 * (c - 0.5));
          if (vHot > 0.0) { gl_FragColor = vec4(lit(vec3(0.07, 0.075, 0.075) * (0.6 + 0.8 * a), n) + vec3(1.0, 0.27, 0.05) * 2.6 * vHot * vHot * smoothstep(0.55, 1.05, b * 0.45 + a * 0.35 + vHot * 0.45), 1.0); return; } // torn metal, still glowing
          gl_FragColor = vec4(lit(colour, n) * (1.0 - smoothstep(${(FAR * 0.75).toFixed(1)}, ${FAR.toFixed(1)}, vFar)), 1.0);
        }` });
    this.rocks = [11, 23, 37, 51].map((s) => new InstancedMesh(boulder(s), stone, MAX_ROCKS * 2));
    const shell = new ShaderMaterial({ side: 2, uniforms: u, vertexShader: `attribute vec4 aPaint; varying vec4 vPaint; varying vec3 vN, vP; varying float vFar; void main() { vPaint = aPaint; ${FACE} }`,
      fragmentShader: `${LIT} varying vec4 vPaint; uniform float uTime; void main() { vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 v = normalize(-vP); float shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 40.0); gl_FragColor = vec4(vPaint.a > 0.5 ? vPaint.rgb * vPaint.a * (0.85 + 0.15 * sin(uTime * 9.0)) : lit(vPaint.rgb * 1.6, n) + shine * 0.7, 1.0); }` });
    this.aliens = new InstancedMesh(raider(), shell, MAX_ALIENS); this.darts = new InstancedMesh(raider(), shell.clone(), MAX_ALIENS); (this.darts.material as ShaderMaterial).uniforms = u;
    this.gates = new InstancedMesh(new PlaneGeometry(2, 2), portal(u.uTime), 4); this.gates.renderOrder = 1;
    const ring = new ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; varying float vKind; void main() { vKind = instanceMatrix[0].w; vUv = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0); c.xy += position.xy * length(instanceMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
      fragmentShader: 'varying vec2 vUv; varying float vKind; void main() { vec2 a = abs(vUv); float e = max(a.x, a.y), w = fwidth(e) * 3.0; float line = smoothstep(1.0, 1.0 - w * 0.5, e) * smoothstep(1.0 - w * 1.6, 1.0 - w, e) * step(0.62, min(a.x, a.y)); if (vKind > 1.5) line = max(step(a.x, 0.09) * step(0.45, a.y), step(a.y, 0.09) * step(0.45, a.x)); gl_FragColor = vec4((vKind > 0.5 ? vec3(0.95, 0.88, 0.70) : vec3(1.0, 0.13, 0.04)) * line, line); }' });
    this.rings = new InstancedMesh(new PlaneGeometry(2, 2), ring, MAX_ROCKS + 8); this.rings.renderOrder = 5;
    const facing = ring.vertexShader;
    this.orbs = new InstancedMesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: facing.replace('void main() {', 'varying float vSeed; void main() { vSeed = instanceMatrix[1].w;'), fragmentShader: `${NOISE} varying vec2 vUv; varying float vKind, vSeed;
        void main() {
          float d = length(vUv); if (d > 1.0) discard;
          if (vKind <= 0.0) { gl_FragColor = vec4(vec3(1.0, 0.20, 0.04) * 1.5 * pow(1.0 - d, 2.2) + vec3(1.0, 0.82, 0.6) * 2.5 * (1.0 - smoothstep(0.12, 0.3, d)), 1.0); return; }
          if (vKind >= 2.0) {
            // A raider blowing up: a flash, a boiling fireball, a tilted ring of gas and a spray of sparks.
            float t = vKind - 2.0, R = 0.6 * (1.0 - exp(-t * 8.0)) + 0.06, c = cos(vSeed), s = sin(vSeed); vec2 w = mat2(c, s, -s, c) * vUv;
            vec3 q = vec3(w, sqrt(max(R * R - d * d, 0.0))) / R; float n = lump(q * 2.6 + vec3(vSeed, 0.0, -t * 2.0)) * 0.5 + lump(q * 6.0 + vec3(0.0, vSeed, -t * 4.0)) * 0.32 + lump(q * 14.0 - t * 6.0) * 0.18;
            float body = 1.0 - smoothstep(0.45, 1.0, d / R + (n - 0.5) * 0.9), heat = clamp(body * (1.5 - n * 1.3) * (1.0 - t * 0.75), 0.0, 1.0);
            vec3 fire = (vec3(0.9, 0.10, 0.02) * smoothstep(0.05, 0.4, heat) + vec3(1.3, 0.62, 0.12) * smoothstep(0.3, 0.75, heat) + vec3(1.0, 1.0, 0.8) * smoothstep(0.65, 1.0, heat)) * 1.8 * pow(1.0 - t, 1.5);
            float far = length(vec2(w.x, w.y * 2.6)), edge = (far - 0.96 * (1.0 - exp(-t * 4.5))) / (0.012 + 0.03 * t);
            vec3 ring = vec3(1.0, 0.72, 0.45) * exp(-edge * edge) * 1.6 * pow(1.0 - t, 3.0);
            float a = (atan(w.y, w.x) / 6.28319 + 0.5) * 46.0, id = floor(a), k = dice(vec3(id, vSeed, 1.7)), head = (0.35 + 0.62 * k) * (1.0 - exp(-t * 3.2)), tail = head * (0.72 + 0.2 * t);
            float across = abs(fract(a) - 0.5) * d * 0.1366, spark = (1.0 - smoothstep(0.001, 0.006, across)) * smoothstep(tail, head, d) * step(d, head) * step(0.3, dice(vec3(id, 3.1, vSeed)));
            vec3 light = fire + ring + vec3(1.0, 0.66, 0.28) * spark * 3.0 * (1.0 - t) + vec3(1.0, 0.92, 0.78) * pow(1.0 - d, 3.0) * 9.0 * exp(-t * 16.0) + vec3(1.0, 0.35, 0.08) * pow(1.0 - d, 2.0) * 0.5 * exp(-t * 4.0);
            gl_FragColor = vec4(light * (1.0 - smoothstep(0.94, 1.0, d)), 1.0); return;
          }
          // A burst: white at first, then an uneven ball that thins and reddens from the middle.
          float t = vKind, n = lump(vec3(vUv * 3.5, t * 3.0)) * 0.6 + lump(vec3(vUv * 9.0, t * 5.0 + 4.0)) * 0.4, ball = clamp(1.15 - d - n * 0.7, 0.0, 1.0) * (1.0 - smoothstep(0.35, 1.0, t)), core = pow(1.0 - d, 3.0) * exp(-t * 9.0);
          gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.18), vec3(0.75, 0.13, 0.03), smoothstep(0.05, 0.6, t + n * 0.2)) * ball * ball * 7.0 * exp(-t * 2.0) + vec3(1.0, 0.9, 0.75) * core * 6.0, 1.0);
        }` }), MAX_ORBS);

    // Bits of dust, drawn out by speed, and the raiders' shots: long soft lines that always show their broad side.
    const line = (n: number, data: Float32Array, body: string, frag: string, more = '') => {
      const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
      g.setAttribute('aAt', new InstancedBufferAttribute(data, 4).setUsage(DynamicDrawUsage)); g.instanceCount = n;
      const m = new Mesh(g, new ShaderMaterial({ uniforms: u, side: 2, transparent: true, depthWrite: false, blending: AdditiveBlending, vertexShader: `${more} attribute vec4 aAt; uniform float uFlow, uPower; uniform vec3 uShift; varying vec2 vUv; varying float vLight; void main() { vUv = vec2(position.x, position.y); vec3 head, tail; float width; ${body}
        vec4 a = modelViewMatrix * vec4(head, 1.0), b = modelViewMatrix * vec4(tail, 1.0); vec3 along = normalize(b.xyz - a.xyz), p = mix(a.xyz, b.xyz, position.y); vec3 side = normalize(cross(along, normalize(p) + 1e-5)); width = max(width, -p.z * 0.0011); gl_Position = projectionMatrix * vec4(p + side * width * position.x, 1.0); }`, fragmentShader: frag }));
      m.frustumCulled = false; return m;
    };
    const rnd = random(77), dust = new Float32Array(STREAKS * 4); for (let i = 0; i < STREAKS; i++) { const a = rnd() * 6.283, r = 7 + 130 * rnd() ** 1.3; dust.set([Math.cos(a) * r, Math.sin(a) * r, rnd() * 900, rnd()], i * 4); }
    const streaks = line(STREAKS, dust, `
        float z = mod(aAt.z + uFlow * (1.6 + aAt.w), 900.0) - 860.0, l = (5.0 + 26.0 * aAt.w) * uPower;
        vec2 c = aAt.xy + uShift.xy; float r = length(c); if (r < 6.0) c *= 6.0 / max(r, 0.1);
        head = vec3(c, z); tail = vec3(c, z - l - 0.01); width = 0.045; vLight = uPower * (0.25 + 0.75 * aAt.w) * smoothstep(-860.0, -520.0, z) * (1.0 - smoothstep(0.0, 40.0, z));`,
      'varying vec2 vUv; varying float vLight; void main() { gl_FragColor = vec4(vec3(0.78, 0.86, 1.0) * vLight * 1.5 * (1.0 - vUv.x * vUv.x) * (1.0 - vUv.y), 1.0); }');
    this.bolts = line(0, new Float32Array(MAX_SHOTS * 4), 'head = aAt.xyz; tail = aAt.xyz - vec3(0.0, 0.0, 13.0); width = 0.8; vLight = 1.0;',
      'varying vec2 vUv; void main() { float r = abs(vUv.x), e = smoothstep(0.0, 0.12, vUv.y) * (1.0 - vUv.y); gl_FragColor = vec4((vec3(1.0, 0.24, 0.05) * 1.6 * pow(1.0 - r, 2.0) + vec3(1.0, 0.8, 0.55) * 3.0 * (1.0 - smoothstep(0.05, 0.3, r))) * e * 1.6, 1.0); }');

    // The glow of the drive: light gathers ahead and thin veils stream past.
    const glow = fullScreen(new ShaderMaterial({ uniforms: u, /* counted as solid so that it goes behind everything else */ transparent: false, depthTest: false, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'uniform vec2 uProj; uniform mat4 uTurn; varying vec3 vRay; void main() { vRay = mat3(uTurn) * vec3(position.x / uProj.x, position.y / uProj.y, -1.0); gl_Position = vec4(position.xy, 0.5, 1.0); }',
      fragmentShader: `${NOISE} uniform float uPower, uFlow, uFlash, uTime; varying vec3 vRay;
        void main() {
          vec3 r = normalize(vRay); float ahead = -r.z, side = length(r.xy); vec2 q = r.xy / max(side, 1e-3);
          // Distance down an endless tube, so the veils come from far ahead and sweep past the sides.
          float down = ahead / max(side, 0.06), far = smoothstep(0.03, 0.3, side), t = uFlow * 0.012;
          float veil = lump(vec3(q * 2.6, down * 0.7 + t)) * 0.8 + 0.1 + 0.1 * sin(q.x * 7.0 + down * 2.0 + t * 5.0) * sin(q.y * 9.0 - t * 3.0); veil = mix(0.5, veil, far); veil *= veil;
          vec3 c = vec3(0.005, 0.009, 0.019) + vec3(0.055, 0.092, 0.165) * veil * veil * 1.5 * (0.4 + 0.6 * smoothstep(-0.3, 1.0, ahead)) + vec3(0.55, 0.66, 0.80) * (0.38 * pow(max(ahead, 0.0), 260.0) + 0.055 * pow(max(ahead, 0.0), 14.0));
          gl_FragColor = vec4(c * uPower + vec3(1.0, 0.34, 0.08) * uFlash * uFlash * 0.3, 1.0);
        }` }));
    glow.renderOrder = -10;
    // Glowing rounds: a white-hot point with a thin wake along its true path, never reaching back past the gun, that cools from yellow to red. No two are quite alike.
    this.shots = line(0, new Float32Array(MAX_SHOTS * 4), `float own = fract(aGo.x * 7.13 + aGo.y * 3.71), far = max(0.0, -aAt.z), l = min(length(aGo) * min(aAt.w, 0.045 + 0.02 * own), 5.0 + far * 0.3);
        head = aAt.xyz; tail = aAt.xyz - normalize(aGo) * (l + 0.05); width = 0.13 + 0.0034 * far; /* far shots stay wide enough to follow */ vLight = (0.75 + 0.5 * own) * (1.0 - smoothstep(0.7, 1.9, aAt.w)); vAge = aAt.w;`,
      `varying vec2 vUv; varying float vLight, vAge; void main() {
        float t = vUv.y, slim = mix(1.0, 0.25, t), r = abs(vUv.x) / slim, nose = smoothstep(0.0, 0.05, t), fade = pow(1.0 - t, 1.8);
        float core = exp(-r * r * 26.0), halo = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, abs(vUv.x))), hot = 1.0 - smoothstep(0.0, 0.9, vAge + t * 0.5);
        vec3 glow = mix(vec3(1.0, 0.20, 0.03), vec3(1.0, 0.55, 0.16), hot), heart = mix(vec3(1.0, 0.62, 0.25), vec3(1.0, 0.96, 0.86), hot);
        gl_FragColor = vec4((glow * halo * 1.1 + heart * core * 5.0) * nose * fade * vLight, 1.0); }`, 'attribute vec3 aGo; varying float vAge;');
    this.shots.geometry.setAttribute('aGo', new InstancedBufferAttribute(new Float32Array(MAX_SHOTS * 3), 3).setUsage(DynamicDrawUsage));
    this.world.add(this.gates, this.shots, ...this.rocks, this.aliens, this.darts, this.rings, this.orbs, streaks, this.bolts); this.scene.add(glow, this.world);
    for (const m of [...this.rocks, this.aliens, this.darts, this.gates, this.rings, this.orbs]) { m.frustumCulled = false; m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; }
  }

  /** Raiders fly this craft from now on. */
  wear(s: Saucer): void {
    this.aliens.geometry.dispose(); (this.aliens.material as ShaderMaterial).dispose(); this.aliens.geometry = s.shape; this.saucers = true; this.fresh = true;
    this.aliens.material = new ShaderMaterial({ uniforms: { ...this.u, uSkin: { value: s.skin } }, vertexShader: `varying vec2 vSkin; varying vec3 vN, vP; varying float vFar; void main() { vSkin = uv; ${FACE} }`,
      fragmentShader: `${SKIN}${LIT} uniform float uTime; void main() { vec3 n = normalize(vN), v = normalize(-vP), c = texture2D(uSkin, vSkin).rgb; float glow = glowing(c), shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 40.0); gl_FragColor = vec4(mix(lit(c * 0.8, n) + shine * 0.25, c * 1.25 * (0.85 + 0.15 * sin(uTime * 9.0)), glow), 1.0); }` });
  }

  update(r: Raid, cam: PerspectiveCamera, lean: Quaternion | null, sun: Vector3, time: number): void {
    const u = this.u, m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), back = lean ? lean.clone().invert() : new Quaternion();
    this.visible = r.power > 0.002 || r.flash > 0 || r.rocks.length + r.aliens.length + r.shots.length + r.bursts.length + r.gates.length > 0 || this.fresh; this.fresh = false; if (!this.visible) return;
    this.world.quaternion.copy(back);
    const eye = cam.quaternion.clone().premultiply(back.clone().invert()); // the camera as seen from the untilted world
    u.uTurn.value.makeRotationFromQuaternion(eye); u.uProj.value = [cam.projectionMatrix.elements[0], cam.projectionMatrix.elements[5]];
    u.uSun.value.copy(sun).applyQuaternion(eye.clone().invert()); u.uTime.value = time % 1000; u.uFlow.value = r.flow % 90000; u.uPower.value = r.power; u.uFlash.value = r.flash; u.uShift.value.set(-r.x, -r.y, 0);
    const n = [0, 0, 0, 0]; let k = 0;
    for (const o of r.rocks) {
      const i = o.shape; if (n[i] >= MAX_ROCKS || k >= MAX_ROCKS) continue;
      p.set(o.x - r.x, o.y - r.y, o.z); q.setFromAxisAngle(s.set(o.ax, o.ay, 0.6).normalize(), o.turn); this.rocks[i].setMatrixAt(n[i]++, m.compose(p, q, s.setScalar(o.size)));
      if (o.threat) this.rings.setMatrixAt(k++, m.compose(p, q.identity(), s.setScalar(o.size * 1.35)));
    }
    for (const o of r.bits) { if (n[o.shape] >= MAX_ROCKS * 2) continue; p.set(o.x - r.x, o.y - r.y, o.z); q.setFromAxisAngle(s.set(1, 0.4, 0.2).normalize(), o.turn); const w = o.size * Math.min(1, (2 - o.age) * 2); /* wreckage burns away before it gets here */ m.compose(p, q, o.wreck ? s.set(w * 1.1, w * 0.3, w * 0.6) : s.setScalar(o.size)); if (o.wreck) m.elements[3] = Math.max(0.01, 1 - o.age / 1.8); this.rocks[o.shape].setMatrixAt(n[o.shape]++, m); }
    const mark = (x: number, y: number, z: number, size: number, kind: number) => { m.compose(p.set(x - r.x, y - r.y, z), q.identity(), s.setScalar(size)); m.elements[3] = kind; this.rings.setMatrixAt(k++, m); };
    // The gunsight: a cross dead ahead, and corners on whatever the guns have picked.
    if ((r.power > 0.5 || r.aliens.some((o) => o.post)) && r.armed) { mark(r.x, r.y, -115, 2.6, 2); if (r.lock) mark(r.lock.x, r.lock.y, r.lock.z, 'size' in r.lock ? r.lock.size * 1.75 : 11 * girth(r.lock), 1); }
    for (const o of r.aliens) if (o.dive === 'in' && o.z < -10) mark(o.x, o.y, o.z, 13, 0); // it comes straight at the ship
    this.rocks.forEach((x, i) => { x.count = n[i]; x.instanceMatrix.needsUpdate = true; }); this.rings.count = k; this.rings.instanceMatrix.needsUpdate = true;
    r.gates.slice(0, 4).forEach((g, i) => { p.set(g.x - r.x, g.y - r.y, g.z); m.lookAt(s.set(0, 0, 0), p, new Vector3(0, 1, 0)); q.setFromRotationMatrix(m); m.compose(p, q, s.setScalar(g.size)); m.elements[3] = width(g.age, g.shut); m.elements[7] = Math.abs(g.x * 0.013) % 1; m.elements[11] = 0; this.gates.setMatrixAt(i, m); }); this.gates.count = Math.min(4, r.gates.length); this.gates.instanceMatrix.needsUpdate = true;
    // A saucer turns about itself, tipped to show its dome.
    const tip = new Quaternion().setFromAxisAngle(s.set(1, 0, 0), 0.32), whirl = new Quaternion();
    let a = 0, f = 0; for (const o of r.aliens) if (o.age > 0 && o.kind === 'dart' && f < MAX_ALIENS) { q.setFromAxisAngle(s.set(0, 0, 1), o.roll); if (o.leaving || o.dive === 'back') q.multiply(whirl.setFromAxisAngle(s.set(0, 1, 0), Math.PI)); this.darts.setMatrixAt(f++, m.compose(p.set(o.x - r.x, o.y - r.y, o.z), q, s.setScalar(girth(o)))); }
    this.darts.count = f; this.darts.instanceMatrix.needsUpdate = true;
    for (const o of r.aliens) if (o.age > 0 && o.kind !== 'dart' && a < MAX_ALIENS) { q.setFromAxisAngle(s.set(0, 0, 1), o.roll); if (o.leaving) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.min(Math.PI, (o.age - 12) * 1.6))); if (this.saucers) q.multiply(tip).multiply(whirl.setFromAxisAngle(s.set(0, 1, 0), time * (o.big ? 0.25 : 0.9) + o.seat)); this.aliens.setMatrixAt(a++, m.compose(p.set(o.x - r.x, o.y - r.y, o.z), q, s.setScalar(girth(o)))); }
    this.aliens.count = a; this.aliens.instanceMatrix.needsUpdate = true;
    const b = this.bolts.geometry, at = b.attributes.aAt as InstancedBufferAttribute, c = Math.min(MAX_SHOTS, r.bolts.length); for (let i = 0; i < c; i++) at.setXYZW(i, r.bolts[i].x - r.x, r.bolts[i].y - r.y, r.bolts[i].z, 0);
    for (let i = 0; i < c; i++) this.orbs.setMatrixAt(i, m.compose(p.set(r.bolts[i].x - r.x, r.bolts[i].y - r.y, r.bolts[i].z), q.identity(), s.setScalar(1.9)));
    let e = c; for (const o of r.bursts) { if (e >= MAX_ORBS) break; if (o.age < 0) continue; if (o.blast) { m.compose(p.set(o.x - r.x, o.y - r.y, o.z), q.identity(), s.setScalar(o.size)); m.elements[3] = 2 + o.age; m.elements[7] = (Math.abs(o.x * 7.3 + o.y * 3.1) % 6) + 0.1; this.orbs.setMatrixAt(e++, m); continue; } m.compose(p.set(o.x - r.x, o.y - r.y, o.z), q.identity(), s.setScalar(o.size * (0.55 + 0.6 * Math.sqrt(o.age)))); m.elements[3] = Math.max(0.001, o.age); this.orbs.setMatrixAt(e++, m); }
    const h = this.shots.geometry, sh = h.attributes.aAt as InstancedBufferAttribute, w = Math.min(MAX_SHOTS, r.shots.length); for (let i = 0; i < w; i++) { const o = r.shots[i]; sh.setXYZW(i, o.x - r.x, o.y - r.y, o.z, o.age); (h.attributes.aGo as InstancedBufferAttribute).setXYZ(i, o.vx, o.vy, o.vz); }
    h.instanceCount = w; sh.needsUpdate = h.attributes.aGo.needsUpdate = true;
    this.orbs.count = e; this.orbs.instanceMatrix.needsUpdate = true;
    b.instanceCount = c; at.needsUpdate = true;
  }
}
