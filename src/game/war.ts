import { AdditiveBlending, Color, DynamicDrawUsage, Group, InstancedMesh, type BufferGeometry, Matrix4, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3, type Material } from 'three';
import { random } from '../ship/material';
import { AIR, clay, Clay, spin } from './clay';
import { BOMB, DOOR, FIELD, HOUSES, type Ground, type Kind, type Walker } from './ground';
import { portal, width } from './portal';
import { path, TAIL } from './sky';
import { Horde, type Intruder } from './horde';
import type { Saucer } from './saucer';
import { raider } from './scene';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const MOST = 70, LIGHTS = 240, PUFFS = 420;

/** The houses of the station: grown rather than built, with ribs, round doors and lit windows. */
function town(): BufferGeometry {
  const c = new Clay(), rnd = random(41), SHELL = [0xc9b48c, 0xb39a78, 0xa9a58f, 0xbd9168], RIB = 0x5d4a3a, DARK = 0x2a2422, LAMP = 0xffb45a, TEAL = 0x3fd6c4;
  HOUSES.forEach(([x, z, r], i) => {
    const at = (m: Matrix4) => spin(x, 0, z).multiply(m), skin = SHELL[i % 4], tall = i ? 0.75 + rnd() * 0.3 : 0.8, face = i ? Math.atan2(DOOR.x - x, DOOR.z - z) : 0;
    const wall: [number, number][] = []; for (let k = 0; k <= 14; k++) { const a = (k / 14) * Math.PI * 0.5; wall.push([Math.max(0.01, Math.cos(a) ** 0.8 * r), Math.sin(a) * r * tall]); } c.turned(wall, at(new Matrix4()), skin, 0, 48);
    c.turned([[r + 0.7, 0], [r + 0.6, 0.55], [r - 0.2, 0.9]], at(new Matrix4()), RIB, 0, 48);
    const ribs = Math.round(r * 1.1); for (let k = 0; k < ribs; k++) { const a = (k / ribs) * 6.283 + 0.3, n = 9; for (let j = 0; j < n; j++) { const e = ((j + 0.5) / n) * 1.45, q = Math.cos(e) ** 0.8 * r; c.pill(0.16 + r * 0.01, r * 0.17, at(spin(Math.sin(a) * q, Math.sin(e) * r * tall, Math.cos(a) * q, 0, a).multiply(spin(0, 0, 0, -(e ** 1.25) * 1.12))), RIB); } }
    for (const [row, high] of [[0, 0.3], [1, 0.6]] as const) { const n = Math.round(r * (row ? 0.9 : 1.4)); for (let k = 0; k < n; k++) { if (rnd() < 0.25) continue; const a = (k / n) * 6.283 + row, e = Math.asin(high), q = Math.cos(e) ** 0.8 * r + 0.02; c.ball(0.42 + r * 0.02, at(spin(Math.sin(a) * q, high * r * tall, Math.cos(a) * q, 0, a).multiply(spin(0, 0, 0, -e, 0, 0, 1, 0.8, 0.3))), LAMP, rnd() < 0.2 ? 0.25 : 1.1, 10); } }
    // A round porch with a lit door.
    const d = i ? 1 : 1.7, out = r - 0.4; c.tube(1.7 * d, 1.7 * d, 2.4, at(spin(Math.sin(face) * out, 1.2 * d, Math.cos(face) * out, Math.PI / 2, 0, -face)), RIB, 0, 24).tube(1.35 * d, 1.35 * d, 0.1, at(spin(Math.sin(face) * (out + 1.2), 1.2 * d, Math.cos(face) * (out + 1.2), Math.PI / 2, 0, -face)), i ? LAMP : TEAL, i ? 0.7 : 1.2, 24);
    c.tube(0.12, 0.7, r * 0.7, at(spin(0, r * tall + r * 0.3, 0)), RIB).ball(0.45, at(spin(0, r * tall + r * 0.67, 0)), i % 3 ? LAMP : TEAL, 1.6);
    if (i % 3 === 1) { const a = face + 2; c.tube(1.1, 1.5, r * 1.5, at(spin(Math.sin(a) * (r + 1), r * 0.75, Math.cos(a) * (r + 1))), SHELL[(i + 1) % 4]).ball(1.35, at(spin(Math.sin(a) * (r + 1), r * 1.5, Math.cos(a) * (r + 1))), skin); }
  });
  // Lamps along the street and round the landing field, low walls to hide behind, and pipes between the houses.
  for (let k = 0; k < 6; k++) for (const s of [1, -1]) c.tube(0.04, 0.07, 3.6, spin(10 * s, 1.8, 24 + k * 9), DARK, 0, 8).ball(0.18, spin(10 * s, 3.7, 24 + k * 9), TEAL, 1.7, 10);
  for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283; c.box(1.6, 0.14, 0.4, spin(FIELD.x + Math.sin(a) * 13, 0.07, FIELD.z + Math.cos(a) * 13, 0, a), k % 2 ? LAMP : DARK, k % 2 ? 1.3 : 0); }
  for (let k = 0; k < 12; k++) { const a = k * 2.4, d = 26 + rnd() * 30, x = Math.sin(a) * d, z = 12 + Math.cos(a) * d; if (HOUSES.some(([hx, hz, r]) => Math.hypot(x - hx, z - hz) < r + 3) || Math.abs(x) < 6) continue; c.box(1.5, 1.1, 1.3, spin(x, 0.55, z, 0, a), 0x6f7a72).box(1.2, 0.9, 1.1, spin(x + 1.5, 0.45, z + 0.5, 0, a + 0.4), 0x8a6a4a).box(1.55, 0.1, 1.35, spin(x, 0.8, z, 0, a), TEAL, 0.5); }
  const link = (a: number, b: number) => { const [x, z] = HOUSES[a], [p, q] = HOUSES[b], l = Math.hypot(p - x, q - z); c.tube(0.55, 0.55, l, spin((x + p) / 2, 0.75, (z + q) / 2, Math.PI / 2, 0, -Math.atan2(p - x, q - z)), 0x77685a, 0, 12); }; link(5, 6); link(3, 5); link(4, 6); link(9, 5);
  return c.done();
}

/** Parts of a body, each hung from its joint, for someone 1.75 m tall who faces -z. */
type Part = 'torso' | 'head' | 'upper' | 'fore' | 'thigh' | 'shin' | 'gun';
const HIP = 0.86, THIGH = 0.42, SHOULDER = 0.44, UPPER = 0.29;
const BODIES: Record<Kind, { size: number; parts: () => Partial<Record<Part, BufferGeometry>> }> = {
  // The people of the station: slight, with large heads, dark eyes and simple tunics.
  folk: { size: 1, parts: () => people(false) }, guard: { size: 1.08, parts: () => people(true) },
  foe: { size: 1.24, parts: () => {
    const HIDE = 0x7a2f2a, PLATE = 0x2c2f34, EDGE = 0x5a6068, HOT = 0xff3512;
    return {
      torso: new Clay().ball(0.2, spin(0, 0.02, 0, 0, 0, 0, 1.05, 0.8, 0.85), PLATE).pill(0.17, 0.2, spin(0, 0.22, 0, 0, 0, 0, 1.15, 1, 0.85), HIDE).ball(0.3, spin(0, 0.38, -0.01, 0.15, 0, 0, 1.15, 0.8, 0.8), PLATE).ball(0.17, spin(0.36, 0.5, 0, 0, 0, -0.4, 1.2, 0.8, 1.2), EDGE).ball(0.17, spin(-0.36, 0.5, 0, 0, 0, 0.4, 1.2, 0.8, 1.2), EDGE).ball(0.07, spin(0, 0.38, -0.25), HOT, 2).tube(0.02, 0.07, 0.3, spin(0.38, 0.68, 0, 0, 0, -0.3), PLATE).tube(0.02, 0.07, 0.3, spin(-0.38, 0.68, 0, 0, 0, 0.3), PLATE).box(0.34, 0.36, 0.16, spin(0, 0.36, 0.24), PLATE).box(0.05, 0.28, 0.02, spin(0, 0.36, 0.33), HOT, 1.5).done(),
      head: new Clay().ball(0.16, spin(0, 0.12, -0.03, 0.2, 0, 0, 0.9, 1.05, 1.15), PLATE).pill(0.045, 0.16, spin(0, 0.13, -0.18, 0, 0, Math.PI / 2, 1, 1, 0.6), HOT, 3).tube(0.01, 0.05, 0.3, spin(0.12, 0.27, 0.06, 0.7, 0, -0.35), EDGE).tube(0.01, 0.05, 0.3, spin(-0.12, 0.27, 0.06, 0.7, 0, 0.35), EDGE).ball(0.08, spin(0, 0.02, -0.15), HIDE).done(),
      upper: new Clay().pill(0.085, UPPER - 0.06, spin(0, -UPPER / 2, 0), HIDE).ball(0.1, spin(0, -0.06, 0), PLATE).done(), fore: new Clay().pill(0.09, 0.2, spin(0, -0.13, 0), PLATE).ball(0.075, spin(0, -0.3, 0), HIDE).done(),
      thigh: new Clay().pill(0.12, THIGH - 0.12, spin(0, -THIGH / 2, 0), HIDE).ball(0.13, spin(0, -THIGH * 0.45, -0.03, 0, 0, 0, 0.95, 1.4, 0.95), PLATE).done(), shin: new Clay().pill(0.09, 0.26, spin(0, -0.2, 0), PLATE).ball(0.08, spin(0, -0.03, -0.06), EDGE).box(0.17, 0.1, 0.32, spin(0, -0.39, -0.07), PLATE).done(),
      gun: new Clay().box(0.09, 0.15, 0.62, spin(0, 0, -0.18), PLATE).tube(0.035, 0.045, 0.45, spin(0, 0.02, -0.6, Math.PI / 2), EDGE, 0, 10).box(0.1, 0.04, 0.3, spin(0, 0.06, -0.2), HOT, 1.8).done(),
    };
  } },
};
function people(armed: boolean): Partial<Record<Part, BufferGeometry>> {
  const SKIN = 0x7fb39a, CLOTH = armed ? 0x3b6f96 : 0xffffff, EYE = 0x050608, BELT = 0x3a2f28, PLATE = 0xb9c4c8, LIT = 0x49e0ff, sleeve = armed ? CLOTH : 0xf0f0f0;
  const torso = new Clay().turned([[0.001, -0.1], [0.2, -0.16], [0.16, 0.08], [0.14, 0.2], [0.17, 0.36], [0.12, 0.47], [0.05, 0.5]], spin(0, 0, 0, 0, 0, 0, 1, 1, 0.75), CLOTH, 0, 20).tube(0.163, 0.17, 0.06, spin(0, 0.09, 0, 0, 0, 0, 1.02, 1, 0.8), BELT).pill(0.045, 0.1, spin(0, 0.52, 0), SKIN);
  const head = new Clay().ball(0.19, spin(0, 0.2, 0.02, 0, 0, 0, 0.95, 1.05, 1.08), SKIN, 0, 22).ball(0.1, spin(0, 0.06, -0.05, 0, 0, 0, 0.95, 0.9, 1), SKIN).ball(0.066, spin(0.085, 0.16, -0.135, 0.1, -0.45, -0.45, 0.85, 1.35, 0.6), EYE).ball(0.066, spin(-0.085, 0.16, -0.135, 0.1, 0.45, 0.45, 0.85, 1.35, 0.6), EYE).ball(0.013, spin(0.1, 0.2, -0.185), 0xffffff, 1.2, 8).ball(0.013, spin(-0.07, 0.2, -0.19), 0xffffff, 1.2, 8).ball(0.02, spin(0, 0.045, -0.145, 0, 0, 0, 1.6, 0.4, 0.6), 0x35564a);
  if (armed) { torso.ball(0.2, spin(0, 0.34, -0.01, 0, 0, 0, 1.05, 0.7, 0.85), PLATE).ball(0.1, spin(0.21, 0.44, 0), PLATE).ball(0.1, spin(-0.21, 0.44, 0), PLATE).box(0.12, 0.03, 0.02, spin(0, 0.36, -0.175), LIT, 2); head.ball(0.215, spin(0, 0.25, 0.045, -0.25, 0, 0, 0.97, 0.9, 1.05), PLATE, 0, 20).box(0.05, 0.03, 0.02, spin(0, 0.37, -0.15), LIT, 2); }
  const all: Partial<Record<Part, BufferGeometry>> = { torso: torso.done(), head: head.done(), upper: new Clay().pill(0.05, UPPER - 0.06, spin(0, -UPPER / 2, 0), sleeve).done(), fore: new Clay().pill(0.037, 0.2, spin(0, -0.12, 0), SKIN).ball(0.045, spin(0, -0.27, 0, 0, 0, 0, 0.7, 1.2, 1), SKIN).done(), thigh: new Clay().pill(0.075, THIGH - 0.1, spin(0, -THIGH / 2, 0), armed ? 0x2d4a62 : 0x8d8070).done(), shin: new Clay().pill(0.052, 0.3, spin(0, -0.2, 0), armed ? PLATE : SKIN).box(0.1, 0.07, 0.25, spin(0, -0.405, -0.06), BELT).done() };
  if (armed) all.gun = new Clay().box(0.06, 0.11, 0.5, spin(0, 0, -0.15), PLATE).tube(0.025, 0.03, 0.35, spin(0, 0.01, -0.52, Math.PI / 2), BELT, 0, 10).box(0.065, 0.03, 0.2, spin(0, 0.04, -0.2), LIT, 2).done();
  return all;
}

/** A defender's fighter of Titan's own: a slim body between swept wings, nose along +z like the raiders'. */
const defender = (): BufferGeometry => new Clay().ball(1, spin(0, 0, 0, 0, 0, 0, 1.3, 0.9, 6), 0xd8d2c0).ball(1, spin(0, 0.6, 1.6, 0, 0, 0, 0.75, 0.6, 1.8), 0x18343c).box(9, 0.22, 2.4, spin(4.4, 0, -1.8, 0, 0.45), 0x3c86a8).box(9, 0.22, 2.4, spin(-4.4, 0, -1.8, 0, -0.45), 0x3c86a8).box(0.2, 2.6, 1.8, spin(1.4, 1.2, -4, -0.4), 0x3c86a8).box(0.2, 2.6, 1.8, spin(-1.4, 1.2, -4, -0.4), 0x3c86a8).tube(0.6, 0.8, 2.4, spin(1.2, 0, -4.6, Math.PI / 2), 0x404448).tube(0.6, 0.8, 2.4, spin(-1.2, 0, -4.6, Math.PI / 2), 0x404448).ball(0.7, spin(1.2, 0, -5.9), 0x7fe9ff, 3).ball(0.7, spin(-1.2, 0, -5.9), 0x7fe9ff, 3).done();

/** A rocket, nose along +z. */
const rocket = (): BufferGeometry => new Clay().tube(0.07, 0.07, 0.9, spin(0, 0, 0, Math.PI / 2), 0xd8d2c0, 0, 10).tube(0.001, 0.07, 0.22, spin(0, 0, 0.56, Math.PI / 2), 0xd8401c, 0, 10).box(0.36, 0.02, 0.2, spin(0, 0, -0.38), 0x3a3f44).box(0.02, 0.36, 0.2, spin(0, 0, -0.38), 0x3a3f44).done();

/** Everything of the battle on the ground that is seen, apart from the hero. Metres, in the station's own axes. */
export class WarView {
  readonly group = new Group();
  private readonly cast = {} as Record<Kind, Partial<Record<Part, InstancedMesh>>>;
  private readonly foes: InstancedMesh; private readonly mates: InstancedMesh; private readonly discs: InstancedMesh; private readonly lights: InstancedMesh; private readonly smoke: InstancedMesh; private readonly beams: InstancedMesh; private readonly rockets: InstancedMesh; private readonly portals: InstancedMesh; private readonly marks: InstancedMesh;
  private clock = 0; private ready = false; private saucers = false; private horde: Horde | null = null; private pack: Horde | null = null;

  constructor() {
    const many = (g: BufferGeometry, m: Material, n: number) => { const x = new InstancedMesh(g, m, n); x.frustumCulled = false; x.count = 0; x.instanceMatrix.setUsage(DynamicDrawUsage); this.group.add(x); return x; };
    const skin = clay(); this.group.add(new Mesh(town(), clay(true)));
    for (const k of ['folk', 'guard', 'foe'] as const) { this.cast[k] = {}; for (const [part, g] of Object.entries(BODIES[k].parts()) as [Part, BufferGeometry][]) this.cast[k][part] = many(g, skin, MOST * 2); }
    this.foes = many(raider(), skin, 24); this.mates = many(defender(), skin, 14); this.rockets = many(rocket(), skin, 12); this.portals = many(new PlaneGeometry(2, 2), portal(AIR.uTime, 700), 8); this.portals.renderOrder = 2;
    const flat = 'varying vec2 vUv; varying float vFade; void main() { mat4 m = instanceMatrix; vFade = m[0].w; m[0].w = 0.0; vUv = position.xz; gl_Position = projectionMatrix * modelViewMatrix * m * vec4(position, 1.0); }';
    this.discs = many(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: flat, fragmentShader: 'varying vec2 vUv; varying float vFade; void main() { float d = length(vUv); gl_FragColor = vec4(0.05, 0.028, 0.01, vFade * (1.0 - smoothstep(0.45, 1.0, d))); }' }), MOST + HOUSES.length + 4); this.discs.renderOrder = -2;
    // Where a bomb will land: a red ring that closes in.
    this.marks = many(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({ ...{ transparent: true, depthWrite: false }, vertexShader: flat, fragmentShader: 'varying vec2 vUv; varying float vFade; void main() { float d = length(vUv), w = fwidth(d) * 1.5, rim = smoothstep(0.92 - w, 0.92, d) * (1.0 - smoothstep(1.0 - w, 1.0, d)), at = 1.0 - vFade, in_ = smoothstep(at - 0.07 - w, at - 0.07, d) * (1.0 - smoothstep(at, at + w, d)); gl_FragColor = vec4(1.0, 0.16, 0.05, max(max(rim, in_) * 0.95, (1.0 - step(1.0, d)) * 0.2)); }' }), 6); this.marks.renderOrder = -1;
    const facing = 'varying vec2 vUv; varying vec4 vHue; void main() { mat4 m = instanceMatrix; vHue = vec4(instanceColor, m[0].w); vUv = position.xy; vec4 c = modelViewMatrix * vec4(m[3].xyz, 1.0); c.xy += position.xy * length(m[0].xyz); gl_Position = projectionMatrix * c; }', plus = { transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true };
    // Light adds to what is behind it; smoke hides it. Both always face the eye.
    this.lights = many(new PlaneGeometry(2, 2), new ShaderMaterial({ ...plus, vertexShader: facing, fragmentShader: 'varying vec2 vUv; varying vec4 vHue; void main() { float d = min(1.0, length(vUv)); gl_FragColor = vec4((vHue.rgb * pow(1.0 - d, 2.0) + vec3(1.0, 0.95, 0.85) * pow(1.0 - d, 9.0)) * vHue.a, 0.0); }' }), LIGHTS); this.lights.renderOrder = 4;
    this.smoke = many(new PlaneGeometry(2, 2), new ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: facing, fragmentShader: 'varying vec2 vUv; varying vec4 vHue; void main() { float d = min(1.0, length(vUv)), a = atan(vUv.y, vUv.x); d += 0.09 * sin(a * 5.0 + vHue.a * 40.0) * d; gl_FragColor = vec4(vHue.rgb, vHue.a * pow(max(0.0, 1.0 - d), 1.3)); }' }), PUFFS); this.smoke.renderOrder = 3;
    this.beams = many(new PlaneGeometry(2, 1).translate(0, 0.5, 0), new ShaderMaterial({ ...plus, side: 2, vertexShader: 'varying vec2 vUv; varying vec3 vHue; void main() { vUv = position.xy; vHue = instanceColor; vec3 a = (modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz, b = (modelViewMatrix * vec4(instanceMatrix[3].xyz + instanceMatrix[1].xyz, 1.0)).xyz, p = mix(a, b, position.y); vec3 side = normalize(cross(normalize(b - a), normalize(p) + 1e-5)); p += side * position.x * max(length(instanceMatrix[0].xyz), -p.z * 0.0014); gl_Position = projectionMatrix * vec4(p, 1.0); }', fragmentShader: 'varying vec2 vUv; varying vec3 vHue; void main() { float r = abs(vUv.x), e = smoothstep(0.0, 0.1, 1.0 - vUv.y) * vUv.y; gl_FragColor = vec4((vHue * pow(1.0 - r, 1.6) * 1.4 + vec3(1.0, 0.95, 0.9) * (1.0 - smoothstep(0.05, 0.4, r))) * e * 1.5, 0.0); }' }), 260); this.beams.renderOrder = 5;
    this.group.visible = false;
  }

  /** The invaders fly this craft from now on. */
  wear(s: Saucer): void { this.foes.geometry.dispose(); this.foes.geometry = s.shape; this.foes.material = clay(false, s.skin); this.saucers = true; } // the old material still paints the rest

  /** The invaders on foot look like this from now on. */
  invade(who: Intruder): void { this.horde = new Horde(who, MOST); this.group.add(this.horde.mesh); }
  /** Their beasts look like this from now on. */
  unleash(what: Intruder): void { this.pack = new Horde(what, MOST); this.group.add(this.pack.mesh); }

  /** `eye` and `sun` are in the station's axes; `far` leaves out what is too small to see. */
  update(dt: number, g: Ground, eye: Vector3, sun: Vector3): void {
    this.clock += dt; this.group.visible = true; AIR.uEye.value.copy(eye); AIR.uSun.value.copy(sun); AIR.uTime.value = this.clock % 1000;
    const n: Record<string, number> = {}, m = new Matrix4(), hue = new Color(), q = new Quaternion(), one = v(1, 1, 1);
    const put = (x: InstancedMesh, key: string, at: Matrix4, colour?: Color) => { const i = n[key] ?? 0; if (i >= x.instanceMatrix.count) return; x.setMatrixAt(i, at); if (colour) x.setColorAt(i, colour); n[key] = i + 1; };
    const dark = (x: number, z: number, r: number, a: number) => { m.compose(v(x, 0.03, z), q.identity(), one.setScalar(r)); m.elements[3] = a; put(this.discs, 'discs', m); };
    const light = (x: number, y: number, z: number, r: number, a: number, c: number) => { m.compose(v(x, y, z), q.identity(), one.setScalar(r)); m.elements[3] = a; put(this.lights, 'lights', m, hue.setHex(c)); };
    const puff = (x: number, y: number, z: number, r: number, a: number, c: number) => { m.compose(v(x, y, z), q.identity(), one.setScalar(r)); m.elements[3] = a; put(this.smoke, 'smoke', m, hue.setHex(c)); };
    const beam = (from: Vector3, way: Vector3, wide: number, c: number) => { m.makeBasis(v(wide, 0, 0), way, v(0, 0, 1)).setPosition(from); put(this.beams, 'beams', m, hue.setHex(c)); };
    for (const [x, z, r] of HOUSES) dark(x, z, r * 1.45, 0.75);
    if (g.ship) dark(g.ship.x, g.ship.z, 6, 0.7); if (g.hero.out) dark(g.hero.x, g.hero.z, 0.6 + g.hero.y * 0.3, 0.75 / (1 + g.hero.y));

    this.horde?.start(dt); this.pack?.start(dt);
    for (const w of g.walkers) if (w.down < 50) {
      dark(w.x, w.z, (w.down ? 1 : 0.55 + w.y * 0.3) * (w.beast ? 2 : 1), Math.min(0.75, w.down ? (9 - w.down) * 0.4 : 0.75 / (1 + w.y)));
      if (Math.hypot(w.x - eye.x, w.z - eye.z) < (w.beast ? 1.7 : 1.4)) continue; // right in front of the lens it would hide everything
      const crowd = w.beast ? this.pack : w.kind === 'foe' ? this.horde : null; if (crowd) crowd.add(w); else this.figure(w, (kind, part, at, tint) => put(this.cast[kind][part]!, kind + part, at, tint));
    }
    for (const s of g.shots) { const l = Math.hypot(s.vx, s.vy, s.vz), long = Math.min(s.age * l + 0.1, s.foe ? 2.2 : 5) / l, way = v(s.vx, s.vy, s.vz).multiplyScalar(long); beam(v(s.x, s.y, s.z).sub(way), way, s.foe ? 0.11 : 0.05, s.foe ? 0xff3a10 : s.mine ? 0xffb040 : 0x40c8ff); if (s.foe) light(s.x, s.y, s.z, 0.45, 1, 0xff4a18); }
    if (g.hero.out && g.hero.shot < 0.06) { const o = g.muzzle(); light(o.x, o.y, o.z, 0.45, 1.2, 0xffa040); }
    for (const b of g.blasts) this.boom(b.x, b.y, b.z, b.age, b.size, light, puff);
    // Houses that are burning: the smoke leans in the wind.
    for (const [i, k] of [[3, 0], [7, 1], [10, 2], [4, 3]] as const) { const [x, z, r] = HOUSES[i]; for (let j = 0; j < 16; j++) { const t = (this.clock * 0.09 + j / 16 + k * 0.3) % 1, y = r * 0.7 + t * 46, w = Math.sin(j * 5.1 + this.clock * 0.4) * (0.6 + t * 4); puff(x + w + t * t * 24, y, z + w * 0.6, 1.4 + t * 9, 0.5 * Math.min(1, t * 9) * (1 - t), 0x1a120c); } for (let j = 0; j < 4; j++) { const f = 0.6 + 0.4 * Math.sin(this.clock * (9 + j * 2) + j * 2 + k); light(x + Math.sin(j * 2.1) * 1.4, r * 0.72 + j * 0.7 * f, z + Math.cos(j * 2.1) * 1.4, 2.6 * f, 0.75, 0xff6a1a); } }

    // Portals, with the light they throw on the ground.
    for (const p of g.portals) if (p.age > 0) { const w = width(p.age, p.shut), a = Math.atan2(-p.x, -p.z); m.compose(v(p.x, p.y, p.z), q.setFromAxisAngle(v(0, 1, 0), a), one.set(3.5, 4.3, 1)); m.elements[3] = w; m.elements[7] = Math.abs(p.x * 0.37) % 1; m.elements[11] = p.hurt; put(this.portals, 'portals', m); light(p.x, 0.4, p.z, 7 * w, 0.4, 0x2dff7a); if (p.age < 1) light(p.x, p.y, p.z, 9 * p.age, 1.4 * (1 - p.age), 0x9dffc4); if (p.shut > 0) light(p.x, p.y, p.z, 8 * p.shut, 1.2 * Math.max(0, 1 - p.shut), 0x9dffc4); }
    for (const b of g.bombs) { const t = Math.min(1, b.age / BOMB.falls), y = 1 + 150 * (1 - t); m.compose(v(b.x, 0.12, b.z), q.identity(), one.setScalar(BOMB.reach)); m.elements[3] = Math.max(0.01, t); put(this.marks, 'marks', m); beam(v(b.x, y + 14, b.z), v(0, -14, 0), 0.35, 0xff4a18); light(b.x, y, b.z, 1.8, 1.3, 0xff6a2a); }
    // The craft that bring soldiers, and the fighters overhead.
    const craft = (x: InstancedMesh, key: string, at: Vector3, way: Vector3, roll: number, size: number) => { const f = way.clone().normalize(), side = v(1e-3, 1, 0).cross(f).normalize(), up = f.clone().cross(side); m.makeBasis(side, up, f); q.setFromRotationMatrix(m).multiply(new Quaternion().setFromAxisAngle(v(0, 0, 1), roll)); if (x === this.foes && this.saucers) q.multiply(new Quaternion().setFromAxisAngle(v(0, 1, 0), this.clock * 0.7)); m.compose(at, q, one.setScalar(size)); put(x, key, m, hue.setHex(0xffffff)); };
    for (const d of g.drops) { craft(this.mates, 'mates', v(d.x, d.y, d.z), v(-d.x, 0, -d.z), Math.sin(this.clock * 1.7) * 0.05, 1.1); dark(d.x, d.z, 9, 0.6 * Math.max(0, 1 - d.y / 70)); if (d.y < 25) for (let j = 0; j < 8; j++) { const t = (this.clock * 0.9 + j / 8) % 1, a = j * 0.785; puff(d.x + Math.sin(a) * (2 + t * 11), 0.5 + t * 2, d.z + Math.cos(a) * (2 + t * 11), 1 + t * 3, 0.35 * (1 - t), 0x7a5228); } }
    for (const o of g.sky.duels) {
      const at = (t: number) => { const p = path(o.seed, t); return v(p.x, p.y, p.z); }, way = (t: number) => at(t + 0.1).sub(at(t)), turnAt = (t: number) => { const a = at(t).sub(at(t - 0.3)), b = at(t + 0.3).sub(at(t)); return Math.max(-1.2, Math.min(1.2, (a.x * b.z - a.z * b.x) * -0.05)); };
      const lead = at(o.t), chase = at(o.t - TAIL), [front, back] = o.prey ? [this.foes, this.mates] : [this.mates, this.foes], [f, b] = o.prey ? ['foes', 'mates'] : ['mates', 'foes'];
      if (o.gone < 0 || o.lost === 'back') craft(front, f, lead, way(o.t), turnAt(o.t), 0.75); if (o.gone < 0 || o.lost === 'front') craft(back, b, chase, way(o.t - TAIL), turnAt(o.t - TAIL), 0.75);
      if (o.gone < 0 && (o.t * 0.5 + o.seed) % 1 < 0.55) for (let j = 0; j < 4; j++) { const k = (o.t * 2.6 + j / 4) % 1, to = lead.clone().sub(chase).multiplyScalar(1.5), p = chase.clone().addScaledVector(to, k); beam(p, to.normalize().multiplyScalar(6), 0.16, o.prey ? 0x59d4ff : 0xff3a10); }
    }
    // Craft going down: they tumble, burn and trail smoke.
    for (const w of g.sky.wrecks) {
      const spun = w.age * 2.2 + w.size * 9; craft(w.foe ? this.foes : this.mates, w.foe ? 'foes' : 'mates', v(w.x, w.y, w.z), v(Math.sin(spun), -0.5, Math.cos(spun)), w.age * 1.7, w.size);
      for (let j = 0; j < 9; j++) { const k = w.age - j * 0.13; if (k <= 0) break; const b = j * 0.13; puff(w.x - w.vx * b, w.y - w.vy * b - 2.5 * b * b, w.z - w.vz * b, 2 + j * 0.6, 0.55 * (1 - j / 9), 0x120c08); }
      light(w.x, w.y, w.z, 5 + Math.sin(this.clock * 23 + w.x), 0.9, 0xff7a20);
    }
    for (const r of g.rockets) { const p = v(r.x, r.y, r.z), d = v(r.dx, r.dy, r.dz); craft(this.rockets, 'rockets', p, d, r.age * 5, 1.3); p.addScaledVector(d, -0.9); light(p.x, p.y, p.z, 1.5 + Math.random() * 0.4, 1.5, 0xffa040); }
    for (const s of g.smoke) puff(s.x, s.y + s.age * 0.4, s.z, 0.5 + s.age * 1.2, 0.75 * (1 - s.age / 1.5), 0xf4ead8);

    this.horde?.end(); this.pack?.end();
    const done = (x: InstancedMesh, key: string) => { x.count = n[key] ?? 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; };
    for (const [k, all] of Object.entries(this.cast)) for (const [part, x] of Object.entries(all)) done(x!, k + part);
    done(this.foes, 'foes'); done(this.mates, 'mates'); done(this.rockets, 'rockets'); done(this.portals, 'portals'); done(this.marks, 'marks'); done(this.discs, 'discs'); done(this.lights, 'lights'); done(this.smoke, 'smoke'); done(this.beams, 'beams'); this.ready = true;
  }
  get drawn(): boolean { return this.ready; }

  private boom(x: number, y: number, z: number, age: number, size: number, light: (x: number, y: number, z: number, r: number, a: number, c: number) => void, puff: typeof light): void {
    if (size < 1) { light(x, y, z, size * 0.8, Math.max(0, 1 - (age - 0.9) * 7), 0xffa050); return; }
    const t = Math.min(1, age / 1.6), k = 1 - Math.exp(-age * 5); light(x, y, z, size * (0.4 + k), 1.7 * Math.exp(-age * 6), 0xffd090);
    for (let j = 0; j < 7; j++) { const a = j * 2.4, d = size * 0.45 * k, px = x + Math.sin(a) * d, py = y + Math.abs(Math.cos(a * 1.7)) * d * 1.2 + t * size * 0.25, pz = z + Math.cos(a) * d; puff(px, py, pz, size * (0.2 + 0.4 * k), 0.55 * Math.min(1, age * 5) * (1 - t), 0x20150d); light(px, py, pz, size * (0.2 + 0.3 * k), 0.9 * Math.exp(-age * 3.2), 0xff6a1a); }
  }

  private figure(w: Walker, put: (kind: Kind, part: Part, at: Matrix4, tint: Color) => void): void {
    const s = BODIES[w.kind].size, armed = w.kind !== 'folk', run = Math.min(1, w.pace / (armed ? 3 : 4)), p = (w.went * Math.PI) / (1.5 * s), swing = Math.sin(p) * run, falling = w.y > 0.02 && !w.down, fall = Math.min(1, w.down * 1.6) ** 2, panic = !armed && w.own > 0.55 ? run : 0;
    const tint = new Color(w.squad !== undefined ? 0xffc878 : armed ? 0xffffff : [0xd9a441, 0xb5533c, 0x6f8f5a, 0x8a6fae, 0xc9c2ae][Math.floor(w.own * 4.99)]), flash = new Color(1, 1, 1); if (w.hurt > 0) { tint.lerp(new Color(3, 1.6, 1), w.hurt * 0.8); flash.lerp(new Color(3, 1.6, 1), w.hurt * 0.8); }
    const root = spin(w.x, w.y + fall * 0.16, w.z, 0, w.yaw, 0, s).multiply(spin(0, 0, 0, (w.own > 0.5 ? 1 : -1) * fall * 1.5)), hips = root.clone().multiply(spin(0, HIP - run * 0.06 + Math.abs(Math.cos(p)) * 0.07 * run, 0, -0.06 - run * (armed ? 0.16 : 0.24), swing * 0.12, 0));
    put(w.kind, 'torso', hips, tint); put(w.kind, 'head', hips.clone().multiply(spin(0, armed && w.kind === 'foe' ? 0.6 : 0.53, 0, run * 0.2, panic * Math.sin(p * 0.5) * 0.5 - swing * 0.1, 0)), flash);
    for (const o of [1, -1]) {
      const k = swing * o, bend = Math.max(0, Math.cos(p) * o) * run, leg = root.clone().multiply(spin(0.1 * o, HIP - run * 0.06 + Math.abs(Math.cos(p)) * 0.07 * run, 0, falling ? 0.5 + 0.2 * o : k * 0.85 + run * 0.14 + bend * 0.25, 0, 0.03 * o));
      put(w.kind, 'thigh', leg, flash); put(w.kind, 'shin', leg.multiply(spin(0, -THIGH, 0, falling ? -0.8 : -0.08 - run * 0.2 - bend * 1.25)), flash);
      const wild = Math.sin(p * 1.3 + o) * 0.4, arm = hips.clone().multiply(armed ? spin((w.kind === 'foe' ? 0.34 : 0.2) * o, SHOULDER, 0, o > 0 ? 0.55 : 1.0, 0, o > 0 ? 0.12 : 0.5) : spin(0.19 * o, SHOULDER, 0, -k * 0.95 * (1 - panic) + panic * (2.5 + wild) + fall * 1.2, 0, (0.12 + panic * 0.35) * o));
      put(w.kind, 'upper', arm, tint); put(w.kind, 'fore', arm.multiply(spin(0, -UPPER, 0, armed ? (o > 0 ? 1.15 : 0.75) : 0.25 + run * 1.15 * (1 - panic) + panic * 0.4)), flash);
    }
    if (armed && fall < 0.6) put(w.kind, 'gun', hips.clone().multiply(spin(0.1, SHOULDER - 0.16, -0.3, 0.06 + run * 0.16, 0, 0)), flash);
  }
  hide(): void { this.group.visible = false; }
}
