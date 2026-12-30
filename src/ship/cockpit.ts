import { BufferAttribute, BufferGeometry, CustomBlending, FrontSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, OneFactor, PlaneGeometry, ShaderChunk, ShaderMaterial, Vector3, ZeroFactor, type Texture } from 'three';
import { Parts, place, row, type Finish, type P3 } from './build';
import { H, LAMPS, W } from './displays';
import { canvasTexture, paint, random, scratches, shown } from './material';

export type Action = 'assist' | 'cruise' | 'auto' | 'target-' | 'target+' | 'time-' | 'time+' | 'light' | 'sound';
export interface Control { action: Action; at: Vector3; lever: Mesh; toggle: boolean }
/** Seconds from a command to the pilot's finger on the switch, when the switch is seen to move. */
export const TOUCH = 0.2;

const FRAME: Finish = { colour: 0x77766b, rough: 0.62, wear: 0.85 }, DASH: Finish = { colour: 0x3a3b38, rough: 0.7, wear: 0.75 }, HULL: Finish = { colour: 0x6a6d66, rough: 0.75, wear: 0.4 }, PAD: Finish = { colour: 0x141413, rough: 0.95, wear: 0 }, BLACK: Finish = { colour: 0x181817, rough: 0.5, wear: 0.7 };
const STEEL: Finish = { colour: 0x8d8a83, metal: 1, rough: 0.42, wear: 0.5 }, RAIL: Finish = { colour: 0x9a7a2c, rough: 0.5, wear: 0.95 }, HOSE: Finish = { colour: 0x232321, rough: 0.85, wear: 0.1 };

/** Instrument panel: x right, y up the panel, z out towards the pilot. */
export const PANEL = place(0, -0.36, -0.74, -0.49);
export const SCREENS: P3[] = [[-0.245, 0.045, 0.0055], [0, 0.045, 0.0055], [0.245, 0.045, 0.0055]];
const on = (u: number, v: number, h = 0) => PANEL.clone().multiply(new Matrix4().makeTranslation(u, v, h));
const point = (u: number, v: number, h = 0): P3 => new Vector3(u, v, h).applyMatrix4(PANEL).toArray() as P3;

const LAYOUT: [Action, string, boolean][] = [['assist', 'ASSIST', true], ['cruise', 'CRUISE', true], ['auto', 'AUTO', true], ['target-', 'TARGET ‹', false], ['target+', 'TARGET ›', false], ['time-', 'TIME –', false], ['time+', 'TIME +', false], ['light', 'LAMP', true], ['sound', 'SOUND', true]];

/** Flat printed or lit labels, all cut from one picture. */
class Labels {
  private readonly c = new OffscreenCanvas(1024, 512);
  private readonly k = this.c.getContext('2d')!;
  private readonly pos: number[] = []; private readonly uv: number[] = []; private readonly nor: number[] = []; private readonly index: number[] = [];
  private x = 4; private y = 4;
  add(s: string, m: Matrix4, height: number): void {
    const k = this.k; k.font = '600 26px "Segoe UI", system-ui, sans-serif'; k.textBaseline = 'top'; k.fillStyle = '#fff';
    const w = Math.ceil(k.measureText(s).width) + 4;
    if (this.x + w > 1020) { this.x = 4; this.y += 38; }
    k.fillText(s, this.x + 2, this.y + 2);
    const u0 = this.x / 1024, u1 = (this.x + w) / 1024, v1 = 1 - this.y / 512, v0 = 1 - (this.y + 34) / 512, hw = (height * w) / 34 / 2, hh = height / 2, b = this.pos.length / 3, n = new Vector3(0, 0, 1).transformDirection(m);
    for (const [px, py, u, v] of [[-hw, -hh, u0, v0], [hw, -hh, u1, v0], [hw, hh, u1, v1], [-hw, hh, u0, v1]]) { const p = new Vector3(px, py, 0.0008).applyMatrix4(m); this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); }
    this.index.push(b, b + 1, b + 2, b, b + 2, b + 3);
    this.x += w + 6;
  }
  mesh(): Mesh<BufferGeometry, MeshStandardMaterial> {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.index);
    const t = canvasTexture(this.c);
    return new Mesh(g, shown(new MeshStandardMaterial({ color: 0x77736a, map: t, emissive: 0xe6a23c, emissiveMap: t, transparent: true, depthWrite: false, roughness: 0.8 })));
  }
}

function card(): Texture {
  const c = new OffscreenCanvas(384, 540), k = c.getContext('2d')!, r = random(4);
  k.fillStyle = '#cfc7ae'; k.fillRect(0, 0, 384, 540);
  for (let i = 0; i < 60; i++) { k.fillStyle = `rgba(90,70,35,${0.02 + 0.05 * r()})`; k.beginPath(); k.ellipse(r() * 384, r() * 540, 8 + 60 * r(), 6 + 40 * r(), r() * 3, 0, 7); k.fill(); }
  k.strokeStyle = 'rgba(60,50,30,.35)'; k.lineWidth = 1.5; k.beginPath(); k.moveTo(0, 268); k.lineTo(384, 272); k.stroke();
  k.fillStyle = '#26231c'; k.font = '700 30px "Segoe UI", system-ui, sans-serif'; k.fillText('FLIGHT CARD', 24, 50); k.fillRect(24, 64, 336, 3);
  k.font = '500 25px "Segoe UI", system-ui, sans-serif';
  [['W S', 'ahead, back'], ['A D R F', 'sideways'], ['Q E', 'roll'], ['arrows', 'turn'], ['Tab', 'destination'], ['G', 'go there'], ['C', 'cruise drive'], ['B', 'boost'], ['Z', 'assist'], ['V', 'cameras'], ['H', 'all controls']].forEach(([a, b], i) => { k.fillText(a, 24, 110 + i * 40); k.fillText(b, 160, 110 + i * 40); });
  return canvasTexture(c);
}

export class Cockpit {
  readonly group = new Group();
  readonly controls: Control[] = [];
  readonly panes: Mesh[] = [];
  readonly screens: { canvas: OffscreenCanvas; texture: Texture; material: MeshStandardMaterial }[] = [];
  readonly lamps: { canvas: OffscreenCanvas; texture: Texture; material: MeshStandardMaterial }[] = [];
  readonly labels: Mesh<BufferGeometry, MeshStandardMaterial>;
  readonly glass = { uMap: { value: scratches() }, uSun: { value: new Vector3(0, 1, 0) }, uLight: { value: new Vector3() }, uGlow: { value: new Vector3() }, uWind: { value: new Vector3(0, 0, -1) }, uTime: { value: 0 } };
  readonly stick = new Group();
  readonly throttle = new Group();
  /** Under the pilot's feet, left and right. */
  readonly pedals = { L: new Group(), R: new Group() };
  /** Told where a switch is when it is about to be used. */
  touch: (at: Vector3) => void = () => {};
  private clock = 0;

  constructor() {
    const p = new Parts(), L = new Labels(), material = paint();
    const BL: P3 = [-0.62, -0.22, -0.8], TL: P3 = [-0.44, 0.325, -0.66], SB: P3 = [-0.8, -0.22, 0], ST: P3 = [-0.66, 0.37, 0], flip = (a: P3): P3 => [-a[0], a[1], a[2]];
    const mid = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], shift = (a: P3, x: number, y: number, z: number): P3 => [a[0] + x, a[1] + y, a[2] + z];

    // Hull: closed all round, so sunlight only enters through the windows.
    const sheets: [P3, P3, P3, P3][] = [
      [[-0.44, 0.345, -0.68], [0.44, 0.345, -0.68], [0.5, 0.64, -0.2], [-0.5, 0.64, -0.2]], [[-0.5, 0.64, -0.2], [0.5, 0.64, -0.2], [0.5, 0.66, 0.9], [-0.5, 0.66, 0.9]],
      [[-0.84, -1.1, 0.9], [0.84, -1.1, 0.9], [0.84, 0.66, 0.9], [-0.84, 0.66, 0.9]], [[-0.84, -1.1, -1], [0.84, -1.1, -1], [0.84, -1.1, 0.9], [-0.84, -1.1, 0.9]], [[-0.66, -1.1, -0.86], [0.66, -1.1, -0.86], [0.66, -0.22, -0.84], [-0.66, -0.22, -0.84]],
    ];
    for (const s of [1, -1]) {
      const f = (a: P3): P3 => (s > 0 ? a : flip(a));
      sheets.push([f([-0.64, -0.22, -0.83]), f([-0.82, -0.22, 0]), f([-0.82, -1.1, 0]), f([-0.64, -1.1, -0.86])], [f([-0.82, -0.22, 0]), f([-0.82, -0.22, 0.9]), f([-0.82, -1.1, 0.9]), f([-0.82, -1.1, 0])],
        [f([-0.82, -0.22, 0]), f([-0.82, -0.22, 0.9]), f([-0.68, 0.39, 0.9]), f([-0.68, 0.39, 0])], [f([-0.68, 0.39, 0]), f([-0.68, 0.39, 0.9]), f([-0.5, 0.66, 0.9]), f([-0.5, 0.65, 0])], [f([-0.46, 0.345, -0.68]), f([-0.68, 0.39, 0]), f([-0.5, 0.65, 0]), f([-0.5, 0.64, -0.2])]);
    }
    for (const s of sheets) p.sheet(s, HULL);

    // Window frame, with a bolted inner strip and a gasket against the glass.
    const bar = (a: P3, b: P3, w: number, h: number, up: P3, n: number) => {
      p.beam(a, b, w, h, FRAME, up, 0.006);
      const A = new Vector3(...a), B = new Vector3(...b), m = A.clone().add(B).multiplyScalar(0.5), z = B.clone().sub(A).normalize(), u = new Vector3(...up), x = u.clone().cross(z).normalize(), y = z.clone().cross(x);
      const face = m.dot(y) < 0 ? y : y.clone().negate(), top = face.clone().multiplyScalar(h / 2), o = (v: Vector3): P3 => v.toArray() as P3; // the side that faces the pilot
      p.beam(o(A.clone().add(top)), o(B.clone().add(top)), w * 0.46, 0.006, { ...FRAME, colour: 0x5f5e57 }, up, 0.002);
      p.bolts(row(o(A.clone().lerp(B, 0.05).add(top).addScaledVector(face, 0.003)), o(A.clone().lerp(B, 0.95).add(top).addScaledVector(face, 0.003)), n), o(face), 0.0048);
    };
    for (const s of [1, -1]) {
      const f = (a: P3): P3 => (s > 0 ? a : flip(a));
      const facing = (a: P3, b: P3): P3 => { const m = mid(a, b, 0.5), l = Math.hypot(...m); return [m[0] / l, m[1] / l, m[2] / l]; };
      bar(f(BL), f(TL), 0.052, 0.045, facing(f(BL), f(TL)), 9); bar(f(SB), f(ST), 0.07, 0.05, facing(f(SB), f(ST)), 9);
      bar(f(TL), f(ST), 0.05, 0.045, facing(f(TL), f(ST)), 10); bar(f(BL), f(SB), 0.06, 0.05, facing(f(BL), f(SB)), 12);
      // Grab rail on stand-offs beside each front pillar.
      const a = shift(f(mid(BL, TL, 0.2)), 0.052 * -s, 0, 0.06), b = shift(f(mid(BL, TL, 0.8)), 0.05 * -s, 0, 0.06);
      p.pipe([shift(a, 0.02 * s, -0.01, -0.045), a, mid(a, b, 0.5), b, shift(b, 0.02 * s, 0.01, -0.045)], 0.0085, RAIL, 10, 6);
      // Hoses and a cable run down to the side console.
      p.pipe([f([-0.7, 0.3, -0.28]), f([-0.755, 0.05, -0.12]), f([-0.77, -0.15, -0.1]), f([-0.7, -0.3, -0.16])], 0.014, HOSE, 8, 8);
      p.pipe([f([-0.68, 0.32, -0.24]), f([-0.74, 0.08, -0.07]), f([-0.76, -0.14, -0.06]), f([-0.68, -0.3, -0.1])], 0.007, { ...HOSE, colour: 0x6d6a60 }, 6, 8);
      // Side console.
      p.box(0.34, 0.12, 0.72, place(-0.635 * s, -0.375, -0.33), DASH, 0.01).box(0.2, 0.008, 0.26, place(-0.6 * s, -0.311, -0.46), BLACK, 0.002);
      p.bolts([[-0.51, -0.307, -0.35], [-0.69, -0.307, -0.35], [-0.51, -0.307, -0.57], [-0.69, -0.307, -0.57]].map((q) => f(q as P3)), [0, 1, 0]);
      for (let i = 0; i < 3; i++) p.cylinder(0.014, 0.018, place((-0.66 + i * 0.06) * s, -0.298, -0.52), BLACK, 20, 0.003).cylinder(0.02, 0.003, place((-0.66 + i * 0.06) * s, -0.306, -0.52), STEEL, 20);
      // Wing of the main panel, turned towards the pilot.
      const wing = place(-0.585 * s, -0.33, -0.665, -0.42, 0.62 * s);
      p.box(0.17, 0.25, 0.02, wing, DASH, 0.005);
      const w = (u: number, v: number, h: number) => wing.clone().multiply(new Matrix4().makeTranslation(u, v, h));
      p.bolts([[-0.074, 0.112], [0.074, 0.112], [-0.074, -0.112], [0.074, -0.112]].map(([u, v]) => new Vector3(u, v, 0.01).applyMatrix4(wing).toArray() as P3), new Vector3(0, 0, 1).transformDirection(wing).toArray() as P3);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) p.cylinder(0.0062, 0.016, w(-0.054 + c * 0.036, 0.075 - r * 0.05, 0.016).multiply(place(0, 0, 0, Math.PI / 2)), BLACK, 12, 0.001).cylinder(0.009, 0.003, w(-0.054 + c * 0.036, 0.075 - r * 0.05, 0.0115).multiply(place(0, 0, 0, Math.PI / 2)), STEEL, 6);
      (s > 0 ? [['FANS', 'PUMP A', 'PUMP B', 'SCRUB'], ['BUS A', 'BUS B', 'CELL 1', 'CELL 2'], ['HTR 1', 'HTR 2', 'VENT', 'DRAIN']] : [['TANK 1', 'TANK 2', 'FEED', 'PURGE'], ['JET A', 'JET B', 'JET C', 'JET D'], ['GYRO', 'STAR', 'RADAR', 'RADIO']]).forEach((names, r) => names.forEach((n, c) => L.add(n, w(-0.054 + c * 0.036, 0.095 - r * 0.05, 0.0105), 0.0072)));
    }
    bar(TL, flip(TL), 0.05, 0.05, [0, 0.44, -0.9], 15); bar(BL, flip(BL), 0.05, 0.04, [0, -0.26, -0.96], 15);

    // Overhead panel with breakers.
    const roof = place(0, 0.474, -0.43, 1.02), up = (u: number, v: number, h: number) => roof.clone().multiply(new Matrix4().makeTranslation(u, v, h));
    p.box(0.66, 0.24, 0.02, roof, DASH, 0.005);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) p.cylinder(0.0065, 0.018, up(-0.29 + c * 0.0446, 0.07 - r * 0.065, 0.017).multiply(place(0, 0, 0, Math.PI / 2)), BLACK, 12, 0.001).cylinder(0.0095, 0.003, up(-0.29 + c * 0.0446, 0.07 - r * 0.065, 0.0115).multiply(place(0, 0, 0, Math.PI / 2)), STEEL, 6);
    ['MAIN BUS', 'JETS', 'CABIN AIR', 'GUIDANCE', 'RADIO', 'HEATERS', 'SPARE'].forEach((n, i) => L.add(n, up(-0.268 + i * 0.0892, 0.098, 0.0105), 0.0095));
    p.bolts([-0.32, -0.107, 0.107, 0.32].flatMap((u) => [0.112, -0.112].map((v) => new Vector3(u, v, 0.01).applyMatrix4(roof).toArray() as P3)), new Vector3(0, 0, 1).transformDirection(roof).toArray() as P3);
    p.box(0.1, 0.03, 0.028, place(0, 0.306, -0.6), BLACK, 0.006); // cabin lamp

    // Main panel, with a padded hood that keeps the Sun off the screens.
    p.box(1.02, 0.31, 0.024, on(0, 0, -0.012), DASH, 0.004);
    p.box(1.2, 0.034, 0.12, place(0, -0.2, -0.775, 0.06), PAD, 0.014); p.pipe([[-0.6, -0.196, -0.712], [-0.3, -0.198, -0.708], [0, -0.198, -0.707], [0.3, -0.198, -0.708], [0.6, -0.196, -0.712]], 0.0165, PAD, 12, 6);
    p.bolts([-0.495, -0.368, -0.1225, 0.1225, 0.368, 0.495].flatMap((u) => [point(u, 0.125), point(u, -0.04), point(u, -0.14)]), new Vector3(0, 0, 1).transformDirection(PANEL).toArray() as P3, 0.0042);
    for (const [u, v] of SCREENS) {
      const w = 0.221, h = 0.167, t = 0.011;
      p.box(w + t, t, 0.016, on(u, v + h / 2, 0.007), BLACK, 0.003).box(w + t, t, 0.016, on(u, v - h / 2, 0.007), BLACK, 0.003).box(t, h, 0.016, on(u - w / 2, v, 0.007), BLACK, 0.003).box(t, h, 0.016, on(u + w / 2, v, 0.007), BLACK, 0.003);
      for (const a of [-1, 1]) for (const b of [-1, 1]) p.cylinder(0.0032, 0.003, on(u + (a * w) / 2, v + (b * h) / 2, 0.016).multiply(place(0, 0, 0, Math.PI / 2)), STEEL, 10);
    }
    // Raised plates, guards beside the drive switches, and filler strips to the side panels.
    p.box(0.762, 0.2, 0.004, on(0, 0.045, 0.001), { ...DASH, colour: 0x3e3f3c, wear: 0.7 }, 0.0015).box(0.9, 0.062, 0.005, on(0, -0.082, 0.0005), { ...DASH, colour: 0x45463f, wear: 0.95 }, 0.002);
    for (const u of [-0.288, -0.192]) for (const d of [-0.021, 0.021]) p.pipe([point(u + d, -0.11, 0), point(u + d, -0.108, 0.026), point(u + d, -0.079, 0.026), point(u + d, -0.077, 0)], 0.0024, STEEL, 8, 4);
    for (const s of [-1, 1]) p.beam(point(s * 0.518, -0.15, -0.012), point(s * 0.518, 0.13, -0.012), 0.03, 0.02, FRAME, [0, 0.45, 0.88], 0.004);
    // Signs of use, as in real cabins: velcro patches for loose things, tape over switches nobody should touch, and a cable run tied along the ledge.
    const velcro = { colour: 0x4c5458, rough: 1, wear: 0.15 }, tape = { colour: 0xa59b7f, rough: 0.8, wear: 0.35 };
    for (const [x, w] of [[-0.46, 0.05], [-0.2, 0.032], [0.08, 0.05], [0.3, 0.032], [0.5, 0.05]]) p.box(w, 0.003, 0.03, place(x, -0.1815, -0.79, 0.06, 0.05 * Math.sin(x * 40)), velcro, 0.001);
    for (const [u, v, w] of [[-0.245, 0.143, 0.05], [0.01, 0.143, 0.036], [0.25, 0.143, 0.05]]) p.box(w, 0.016, 0.003, on(u, v, 0.001), velcro, 0.001);
    for (const [u, v, w] of [[-0.24, -0.028, 0.09], [0.2, -0.028, 0.05]]) p.box(w, 0.016, 0.0012, up(u, v, 0.0105).multiply(new Matrix4().makeRotationZ(0.03 * Math.sign(u))), tape, 0.0004);
    p.box(0.045, 0.014, 0.0012, on(-0.34, -0.133, 0.0004).multiply(new Matrix4().makeRotationZ(-0.04)), tape, 0.0004).box(0.03, 0.014, 0.0012, on(0.42, -0.133, 0.0004).multiply(new Matrix4().makeRotationZ(0.06)), tape, 0.0004);
    for (const s of [-1, 1]) {
      const run = (dy: number, r: number, colour: number) => p.pipe([[0.55 * s, -0.186 + dy, -0.76], [0.64 * s, -0.182 + dy, -0.6], [0.695 * s, -0.188 + dy, -0.36], [0.74 * s, -0.183 + dy, -0.12], [0.775 * s, -0.186 + dy, 0.1], [0.79 * s, -0.19 + dy, 0.45], [0.8 * s, -0.2 + dy, 0.92]], r, { ...HOSE, colour }, 6, 6);
      run(0, 0.0055, 0x2c2d2b); run(0.0085, 0.0035, 0x7a7566); run(0.014, 0.003, 0x3a3c3a);
      for (const [x, z] of [[0.64, -0.6], [0.695, -0.36], [0.74, -0.12]]) p.box(0.02, 0.026, 0.009, place(x * s, -0.18, z, 0, -0.22 * s), velcro, 0.003);
    }
    // Rotary knobs beside the warning lamps.
    for (const s of [-1, 1]) for (const v of [-0.012]) for (const du of [-0.026, 0.026]) p.turned([[0.013, 0], [0.013, 0.004], [0.0095, 0.006], [0.0085, 0.02], [0, 0.0205]], on(s * 0.432 + du, v, 0).multiply(place(0, 0, 0, Math.PI / 2)), BLACK, 18).box(0.0022, 0.0165, 0.004, on(s * 0.432 + du, v, 0.02), STEEL, 0.0005);
    L.add('PANEL', on(-0.458, 0.012, 0), 0.0085); L.add('FLOOD', on(-0.406, 0.012, 0), 0.0085); L.add('FAN', on(0.406, 0.012, 0), 0.0085); L.add('TEMP', on(0.458, 0.012, 0), 0.0085);

    // Seat edge, stick and thrust lever.
    p.box(0.46, 0.12, 0.5, place(0, -0.78, 0.05), { colour: 0x3b3a34, rough: 0.95, wear: 0.1 }, 0.04).box(0.44, 0.7, 0.12, place(0, -0.4, 0.38, 0.12), { colour: 0x3b3a34, rough: 0.95, wear: 0.1 }, 0.04);
    const grip = new Parts(); grip.turned([[0, 0], [0.012, 0], [0.012, 0.1], [0.021, 0.11], [0.019, 0.15], [0.023, 0.19], [0.02, 0.215], [0, 0.222]], place(0, 0, 0), BLACK, 18).cylinder(0.006, 0.008, place(0.006, 0.222, 0), { colour: 0x7a2a1c, rough: 0.5 }, 12, 0.001).turned([[0.045, 0], [0.034, 0.02], [0.018, 0.03]], place(0, -0.002, 0), HOSE, 20);
    this.stick.add(new Mesh(grip.geometry(), material)); this.stick.position.set(0.335, -0.395, -0.42);
    const lev = new Parts(); lev.box(0.012, 0.09, 0.012, place(0, 0.045, 0), STEEL, 0.002).cylinder(0.018, 0.05, place(0, 0.1, 0, 0, 0, Math.PI / 2), BLACK, 18, 0.004);
    this.throttle.add(new Mesh(lev.geometry(), material)); this.throttle.position.set(-0.36, -0.34, -0.42);
    // Both stand on arms from the side consoles, where the pilot's hands fall and can be seen.
    for (const s of [-1, 1]) { p.box(0.17, 0.035, 0.1, place(0.395 * s, -0.415, -0.42), DASH, 0.008); p.bolts([[0.44, -0.396, -0.385], [0.44, -0.396, -0.455]].map(([x, y, z]) => [x * s, y, z] as P3), [0, 1, 0]); }
    p.box(0.07, 0.062, 0.13, place(-0.36, -0.372, -0.42), BLACK, 0.012).box(0.014, 0.003, 0.1, place(-0.36, -0.34, -0.42), STEEL, 0.001);
    for (const [side, s] of [['L', -1], ['R', 1]] as const) {
      const foot = new Parts().box(0.1, 0.012, 0.25, place(0, 0, -0.02, 0.14), STEEL, 0.003).box(0.1, 0.03, 0.012, place(0, 0.004, 0.1, 0.14), BLACK, 0.003); for (let i = 0; i < 5; i++) foot.box(0.085, 0.004, 0.012, place(0, 0.0075 + (0.05 - i * 0.04) * -0.14, 0.03 - i * 0.04, 0.14), BLACK, 0.001);
      this.pedals[side].add(new Mesh(foot.geometry(), material)); this.pedals[side].position.set(0.13 * s, -1.0, -0.5); p.box(0.03, 0.03, 0.5, place(0.13 * s, -1.05, -0.52), FRAME, 0.004); this.group.add(this.pedals[side]);
    }

    // Working switches: levers for things that stay on, buttons for things that step.
    const lever = new Parts().turned([[0.0032, 0], [0.0042, 0.018], [0.0052, 0.024], [0.0036, 0.029], [0, 0.03]], place(0, 0, 0, Math.PI / 2), STEEL, 14).geometry(), button = new Parts().cylinder(0.0085, 0.01, place(0, 0, 0.004, Math.PI / 2), { colour: 0x55524a, rough: 0.6, wear: 0.9 }, 20, 0.0015).geometry();
    LAYOUT.forEach(([action, name, toggle], i) => {
      const u = -0.384 + i * 0.096, v = -0.092;
      if (toggle) p.cylinder(0.0088, 0.004, on(u, v, 0.002).multiply(place(0, 0, 0, Math.PI / 2)), STEEL, 6).cylinder(0.0055, 0.008, on(u, v, 0.004).multiply(place(0, 0, 0, Math.PI / 2)), STEEL, 14);
      else p.turned([[0.0125, 0], [0.0125, 0.005], [0.0095, 0.006], [0.0095, 0]], on(u, v, 0).multiply(place(0, 0, 0, Math.PI / 2)), BLACK, 20);
      const m = new Mesh(toggle ? lever : button, material); m.applyMatrix4(on(u, v, toggle ? 0.008 : 0.003)); m.castShadow = m.receiveShadow = true;
      this.group.add(m); this.controls.push({ action, at: new Vector3(...point(u, v, 0.012)), lever: m, toggle });
      m.userData.rest = m.quaternion.clone(); m.userData.home = m.position.clone(); m.userData.at = 0;
      L.add(name, on(u, v + 0.0262, 0.003), 0.0098);
    });

    const body = new Mesh(p.geometry(), material); body.castShadow = body.receiveShadow = true;
    // Its depth alone first, so that each pixel of the costly paint is worked out once.
    const depth = new Mesh(body.geometry, new MeshBasicMaterial({ colorWrite: false })); depth.renderOrder = -10; this.group.add(depth);
    this.group.add(body, this.stick, this.throttle);
    this.labels = L.mesh(); this.labels.receiveShadow = true; this.group.add(this.labels);

    const screen = (w: number, h: number, m: Matrix4, cw: number, ch: number) => {
      const canvas = new OffscreenCanvas(cw, ch), texture = canvasTexture(canvas), mat = new MeshStandardMaterial({ color: 0x050505, roughness: 0.1, emissive: 0xffffff, emissiveMap: texture, side: FrontSide });
      // The glow lights stand in for the screens themselves, so the screens must not mirror them.
      mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 )', '( 0 > 1 )')); };
      shown(mat);
      const mesh = new Mesh(new PlaneGeometry(w, h), mat); mesh.applyMatrix4(m); mesh.receiveShadow = true; this.group.add(mesh);
      return { canvas, texture, material: mat };
    };
    for (const [u, v, h] of SCREENS) this.screens.push(screen(0.21, 0.21 * (H / W), on(u, v, h), W, H));
    for (const s of [-1, 1]) { p.box(0, 0, 0, on(0, 0), DASH); this.lamps.push(screen(0.092, 0.092, on(s * 0.432, 0.08, 0.0015), 256, 256)); }
    const paper = new Mesh(new PlaneGeometry(0.105, 0.148), shown(new MeshStandardMaterial({ map: card(), roughness: 0.95 })));
    paper.applyMatrix4(place(-0.555, -0.1, -0.69, 0.06, 0.62, 0.05)); paper.castShadow = paper.receiveShadow = true; this.group.add(paper);

    // Glass.
    const panes: [P3, P3, P3, P3][] = [[BL, flip(BL), flip(TL), TL], [SB, BL, TL, ST], [flip(BL), flip(SB), flip(ST), flip(TL)]];
    for (const q of panes) {
      const v = q.map((a) => new Vector3(...a)), x = v[1].clone().sub(v[0]).normalize(), n = x.clone().cross(v[3].clone().sub(v[0])).normalize(), y = n.clone().cross(x), g = new BufferGeometry(), out = n.dot(v[0]) < 0 ? n.clone().negate() : n;
      g.setAttribute('position', new BufferAttribute(new Float32Array(v.flatMap((a) => a.toArray())), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(v.flatMap((a) => [a.clone().sub(v[0]).dot(x) * 2, a.clone().sub(v[0]).dot(y) * 2])), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new Mesh(g, new ShaderMaterial({
        uniforms: { ...this.glass, uX: { value: x }, uY: { value: y }, uN: { value: out } },
        vertexShader: 'varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        // A scratch scatters sunlight only across its own length, so those lying at right angles to the direction of the Sun light up: together they look like rings round it.
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform vec3 uSun, uLight, uGlow, uWind, uX, uY, uN; uniform float uTime; varying vec3 vP; varying vec2 vUv;
          float dice(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float lump(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
            return mix(mix(mix(dice(i), dice(i + e.yxx), f.x), mix(dice(i + e.xyx), dice(i + e.yyx), f.x), f.y), mix(mix(dice(i + e.xxy), dice(i + e.yxy), f.x), mix(dice(i + e.xyy), dice(i + e.yyy), f.x), f.y), f.z); }
          void main() {
            vec3 r = normalize(vP), g = uSun - r * dot(uSun, r);
            float off = degrees(acos(clamp(dot(uSun, r), -1.0, 1.0)));
            vec2 a = normalize(vec2(dot(g, uX), dot(g, uY)) + 1e-6);
            vec4 t = texture2D(uMap, vUv);
            vec2 d = (t.rg - 0.5) * 2.0; // direction, doubled angle
            float across = 0.5 - 0.5 * dot(d, vec2(a.x * a.x - a.y * a.y, 2.0 * a.x * a.y));
            float glint = t.b * smoothstep(0.90, 1.0, across) / (1.0 + off * off / 90.0), haze = (0.05 + 0.22 * texture2D(uMap, vUv * 0.37 + 0.2).a) * (0.10 / pow(1.0 + off * off / 60.0, 1.6) + 0.00015);
            float lit = smoothstep(0.02, 0.2, dot(uSun, uN)); // only from outside;
            // Air made to glow by the ship's own speed, streaming back over the glass from where the ship is going.
            // It flows over the glass away from the point ahead, in uneven streaks that are lost near that point.
            vec3 fire = vec3(0.0);
            if (uGlow.x > 0.0) {
              float front = dot(r, uWind); vec3 side = r - uWind * front; float away = length(side); vec3 q = side / max(away, 1e-3); float run = acos(clamp(front, -1.0, 1.0));
              vec3 flow = uWind * uTime; float bend = lump(r * 3.0 - flow * 1.5) - 0.5; q += bend * 0.35;
              float broad = lump(r * 2.6 - flow * 2.0 + bend), wisp = lump(q * away * 6.0 + uWind * (run * 4.0 - uTime * 6.0)), thin = lump(q * away * 20.0 + uWind * (run * 6.0 - uTime * 10.0));
              float streak = mix(0.5, broad * 0.55 + wisp * 0.33 + thin * 0.12, smoothstep(0.0, 0.5, away));
              fire = 0.45 * uGlow * (0.08 + 0.92 * pow(0.5 + 0.5 * front, 6.0)) * (0.15 + 3.4 * streak * streak);
            }
            gl_FragColor = vec4(uLight * lit * (glint * 0.035 + haze * 0.05) + fire, 0.0);
          }`,
        side: 2, transparent: true, depthWrite: false, depthTest: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      }));
      this.panes.push(m);
    }
    void LAMPS;
  }

  /** Moves stick, lever and switches towards where they should be. */
  animate(dt: number, push: readonly number[], turn: readonly number[], lever: number, state: Record<Action, boolean>): void {
    this.clock += dt; const k = 1 - Math.exp(-dt * 14), s = this.stick.rotation, t = this.throttle.rotation;
    s.x += (-turn[0] * -0.28 - s.x) * k; s.z += (turn[2] * 0.28 - s.z) * k; s.y += (turn[1] * 0.2 - s.y) * k;
    t.x += (0.5 - lever * 1 - Math.max(0, push[2]) * 0.05 - t.x) * k;
    t.z += (-push[0] * 0.16 - t.z) * k;
    for (const [side, w] of [['L', 1], ['R', -1]] as const) { const f = this.pedals[side].position; f.z += (-0.5 - turn[1] * 0.045 * w - f.z) * k; }
    for (const c of this.controls) {
      // A command first sends the pilot's hand; the switch moves when the finger is on it.
      const u = c.lever.userData, now = state[c.action]; if (u.asked === undefined) u.asked = u.shown = now;
      if (now !== u.asked) { u.asked = now; if (now || c.toggle) { u.due = this.clock + TOUCH; this.touch(c.at); } }
      if (this.clock >= (u.due ?? 0)) u.shown = c.toggle ? now : this.clock < (u.due ?? 0) + 0.12 && u.due !== undefined;
      const want = c.toggle ? (u.shown ? 1 : -1) : u.shown ? 1 : 0; u.at += (want - u.at) * (1 - Math.exp(-dt * 30));
      c.lever.quaternion.copy(u.rest); c.lever.position.copy(u.home);
      if (c.toggle) c.lever.rotateX(-u.at * 0.42); else c.lever.translateZ(-u.at * 0.004);
    }
  }
}
