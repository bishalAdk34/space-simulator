import { DISPLAY } from '../render/post';
import { Box3, Raycaster, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, CustomBlending, OneFactor, ZeroFactor, ConeGeometry, LatheGeometry, type Material, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking, SphereGeometry, Vector2, Vector3, Vector4, Group, Mesh, ShaderMaterial, Matrix4, PlaneGeometry } from 'three';
import { Parts, place, row, type Finish, type P3 } from './build';
import { paint, shown } from './material';
import { drop, type Model } from './model';
import { SIDE } from '../sim/ship';

const WHITE: Finish = { colour: 0xb9b5aa, rough: 0.7, wear: 0.45 }, GREY: Finish = { colour: 0x55564f, rough: 0.7, wear: 0.5 }, DARK: Finish = { colour: 0x1b1b1a, rough: 0.6, wear: 0.4 }, STEEL: Finish = { colour: 0x8d8a83, metal: 1, rough: 0.42, wear: 0.4 }, FOIL: Finish = { colour: 0x8f7a4c, metal: 0.8, rough: 0.38, wear: 0.2 };

/** Cuts openings in whatever a material draws: `planes` holds five a window, four round its edge and its own. */
function cut<M extends Material>(m: M, planes: Vector4[]): M {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r); s.uniforms.uCut = { value: planes };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uCut[${planes.length}]; varying vec3 vCut;`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      for (int i = 0; i < ${planes.length}; i += 5) { vec4 p = vec4(vCut, 1.0); if (dot(uCut[i], p) > 0.0 && dot(uCut[i + 1], p) > 0.0 && dot(uCut[i + 2], p) > 0.0 && dot(uCut[i + 3], p) > 0.0 && abs(dot(uCut[i + 4], p)) < 0.35) discard; }`);
  };
  m.customProgramCacheKey = () => `cut ${m.type}`; return m;
}

/** The ship from outside, metres, nose along -z. An invented craft; everything on it has a job. */
export class Exterior {
  readonly group = new Group();
  private readonly plume: Mesh<ConeGeometry, ShaderMaterial>;
  /** The ship built here, shown unless another has been put in its place. */
  private readonly own = new Group();
  /** The pilot's cabin, behind the windows of the ship built here. Same axes and origin as the cockpit: the pilot's eyes. */
  readonly cabin = new Group();
  /** Can the pilot be seen in there? */
  get open(): boolean { return this.own.visible; }
  private model: Model | null = null;
  private flames: { flame: Mesh<ConeGeometry, ShaderMaterial>; mouth: Mesh<CircleGeometry, ShaderMaterial> }[] = [];
  /** Shows another ship, or the one built here again. */
  wear(m: Model | null): void {
    if (this.model) { this.group.remove(this.model.group); drop(this.model); }
    for (const f of this.flames) for (const o of [f.flame, f.mouth]) { this.group.remove(o); o.geometry.dispose(); o.material.dispose(); }
    for (const j of this.fitted) { this.group.remove(j.mesh); j.mesh.geometry.dispose(); (j.mesh.material as ShaderMaterial).dispose(); }
    this.model = m; this.own.visible = !m; this.flames = []; this.fitted = [];
    if (!m) return;
    this.group.add(m.group);
    this.flames = m.nozzles.map(({ at, r }) => {
      const flame = new Mesh(new ConeGeometry(r * 1.5, r * 13, 24, 1, true).rotateX(-Math.PI / 2).translate(0, 0, r * 6.5), this.puff(1.5, m.flame)), mouth = new Mesh(new CircleGeometry(r, 28), new ShaderMaterial({
        uniforms: { uPower: { value: 0 }, uFlame: { value: m.flame } }, vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: DISPLAY + 'uniform float uPower; uniform vec3 uFlame; varying vec2 vP; void main() { float d = length(vP); gl_FragColor = vec4(display((uFlame * pow(max(0.0, 1.0 - d), 0.7) + vec3(1.0, 0.9, 0.8) * 0.7 * smoothstep(0.55, 0.0, d)) * uPower * 0.8), 0.0); }',
        transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      }));
      flame.position.copy(at); mouth.position.copy(at); this.group.add(flame, mouth); return { flame, mouth };
    });
    this.fit(m);
  }
  private readonly jets: { mesh: Mesh; push: P3 }[] = [];
  /** The same for a ship from a file. */
  private fitted: { mesh: Mesh; push: P3 }[] = [];
  /** Small thrusters for a ship from a file: on its skin fore and aft, found by looking at it from each side, and two that push back from the front. */
  private fit(m: Model): void {
    m.group.updateMatrixWorld(true);
    const box = new Box3().setFromObject(m.group), c = box.getCenter(new Vector3()), s = box.getSize(new Vector3()), ray = new Raycaster(), spots: [Vector3, Vector3][] = [];
    for (const z of [box.min.z + s.z * 0.28, box.min.z + s.z * 0.72]) for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) spots.push([new Vector3(c.x, c.y, z), new Vector3(...d)]);
    for (const x of [-0.06, 0.06]) spots.push([new Vector3(c.x + x * s.x, c.y, c.z), new Vector3(0, 0, -1)]);
    for (const [from, d] of spots) {
      ray.set(from.clone().addScaledVector(d, 20), d.clone().negate()); const hit = ray.intersectObject(m.group, true)[0]; if (!hit) continue;
      const mesh = new Mesh(new ConeGeometry(0.2, 1.3, 12, 1, true).translate(0, -0.65, 0), this.puff(0.9)); mesh.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), d); mesh.position.copy(hit.point); mesh.visible = false;
      this.group.add(mesh); this.fitted.push({ mesh, push: [-d.x, -d.y, -d.z] });
    }
  }

  constructor() {
    const p = new Parts(), shell = new Parts(), windows: [P3, P3, P3, P3][] = [], aft = (z: number) => place(0, 0, z, Math.PI / 2), polar = (r: number, a: number, z: number): P3 => [Math.cos(a) * r, Math.sin(a) * r, z];
    this.flash.visible = this.gas.visible = false; this.group.add(this.flash, this.gas); // cones have their point at the gun
    // Crew cabin, service module, engine.
    shell.turned([[0, -1.75], [0.36, -1.75], [0.4, -1.7], [0.4, -1.5], [0.62, -1.42], [1.05, -0.75], [1.22, 0.1], [1.22, 1.25], [1.16, 1.3], [1.16, 1.42]], aft(0), WHITE, 32);
    p.turned([[1.3, 1.42], [1.34, 1.46], [1.34, 3.9], [1.3, 3.94], [0.9, 4.02], [0, 4.02]], aft(0), GREY, 32); p.turned([[0, 1.42], [1.3, 1.42]], aft(0), GREY, 32);
    for (const z of [1.62, 2.62, 3.72]) p.turned([[1.345, -0.03], [1.36, -0.02], [1.36, 0.02], [1.345, 0.03]], aft(z), STEEL, 32);
    p.turned([[0.44, 0], [0.47, 0.02], [0.47, 0.09], [0.4, 0.1], [0.33, 0.1], [0.33, 0.02]], place(0, 0, -1.84, Math.PI / 2), STEEL, 28); // docking ring
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6 + 0.13; p.bolts([polar(1.345, a, 1.75), polar(1.345, a, 2.5), polar(1.345, a, 2.75), polar(1.345, a, 3.6)], polar(1, a, 0), 0.02); }
    // Curved panels on the service module, some in other paint after repairs.
    for (let i = 0; i < 8; i++) for (const [z, l] of [[2.12, 0.86], [3.17, 0.94]] as const) { const a = (i * Math.PI) / 4 + 0.39; if (i % 4 === 1) continue; const m = new Matrix4().makeRotationZ(a - Math.PI / 2).multiply(place(0, 1.335, z)); p.box(0.8, 0.035, l, m, i === 2 && z > 3 ? { ...WHITE, colour: 0x7c7461 } : WHITE, 0.012); }
    // Tanks in the open bays.
    for (const a of [Math.PI / 4 + 0.39, (5 * Math.PI) / 4 + 0.39]) { const [x, y] = polar(1.36, a, 0); p.turned([[0, -0.95], [0.12, -0.93], [0.23, -0.84], [0.27, -0.7], [0.27, 0.7], [0.23, 0.84], [0.12, 0.93], [0, 0.95]], aft(0).setPosition(x, y, 2.66), FOIL, 24); }
    // Windows: one across the front, two at the sides, as from inside.
    const w = (pts: [P3, P3, P3, P3]) => { const c = pts.reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4, s[2] + q[2] / 4], [0, 0, 0]); windows.push(pts); pts.forEach((q, i) => p.beam(q, pts[(i + 1) % 4], 0.07, 0.05, GREY, c as P3, 0.008)); };
    const y = 0.35; w([[-0.5, 0.42 + y, -1.06], [0.5, 0.42 + y, -1.06], [0.4, 0.74 + y, -0.52], [-0.4, 0.74 + y, -0.52]]);
    for (const s of [1, -1]) w([[0.58 * s, 0.42 + y, -0.98], [1.0 * s, 0.4 + y, -0.32], [0.78 * s, 0.7 + y, -0.24], [0.47 * s, 0.74 + y, -0.5]]);
    // Hood that carries the windows.
    shell.sheet([[-0.42, 1.1, -0.5], [0.42, 1.1, -0.5], [0.45, 1.16, 0.4], [-0.45, 1.16, 0.4]], WHITE); for (const s of [1, -1]) shell.sheet([[0.42 * s, 1.1, -0.5], [0.82 * s, 1.02, -0.2], [0.85 * s, 0.9, 0.7], [0.45 * s, 1.16, 0.4]], WHITE).sheet([[0.82 * s, 1.04, -0.22], [1.04 * s, 0.72, -0.3], [1.1 * s, 0.5, 0.5], [0.85 * s, 0.9, 0.7]], WHITE);
    shell.sheet([[-0.54, 0.76, -1.08], [0.54, 0.76, -1.08], [0.66, 0.4, -1.0], [-0.66, 0.4, -1.0]], WHITE);
    // Radiators on struts.
    for (const s of [1, -1]) { p.box(1.5, 0.03, 1.7, place(2.35 * s, 0, 2.7), { ...WHITE, colour: 0xc9c6bd }, 0.008); for (let i = 0; i < 7; i++) p.box(0.02, 0.045, 1.66, place((1.72 + i * 0.21) * s, 0, 2.7), STEEL, 0.004); p.pipe([[1.3 * s, 0, 2.1], [1.62 * s, 0, 2.1]], 0.035, STEEL).pipe([[1.3 * s, 0, 3.3], [1.62 * s, 0, 3.3]], 0.035, STEEL); }
    // Engine: dark inside, heat-stained outside.
    p.turned([[0.2, 0], [0.24, 0.12], [0.16, 0.2], [0.3, 0.42], [0.47, 0.75], [0.58, 1.12], [0.565, 1.12], [0.45, 0.75], [0.28, 0.42], [0.1, 0.2]], aft(4.02), { colour: 0x4b4038, metal: 0.7, rough: 0.5, wear: 0.3 }, 32);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.4; p.pipe([polar(0.7, a, 4.0), polar(0.45, a, 4.2), polar(0.24, a + 0.3, 4.3)], 0.028, STEEL); }
    // Four thruster blocks near the nose and four aft.
    for (const [r, z] of [[1.18, 0.65], [1.44, 3.75]] as const) for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4 - 0.02, c = polar(r, a, z), m = new Matrix4().makeRotationZ(a).setPosition(...c); p.box(0.18, 0.2, 0.26, m, DARK, 0.02);
      for (const [d, ry, rz] of [[[0, 0, -1], 0, 0], [[0, 0, 1], 0, 0], [[-Math.sin(a), Math.cos(a), 0], 0, 0], [[Math.sin(a), -Math.cos(a), 0], 0, 0]] as [P3, number, number][]) {
        void ry; void rz; const o: P3 = [c[0] + d[0] * 0.13 + Math.cos(a) * 0.03, c[1] + d[1] * 0.13 + Math.sin(a) * 0.03, c[2] + d[2] * 0.15];
        p.pipe([o, [o[0] + d[0] * 0.1, o[1] + d[1] * 0.1, o[2] + d[2] * 0.1]], 0.035, STEEL, 10, 1);
        const g = new Mesh(new ConeGeometry(0.16, 0.9, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.45), this.puff(0.5)); g.position.set(o[0] + d[0] * 0.1, o[1] + d[1] * 0.1, o[2] + d[2] * 0.1); g.lookAt(o[0] - d[0], o[1] - d[1], o[2] - d[2]); g.rotateY(Math.PI); g.visible = false;
        this.group.add(g); this.jets.push({ mesh: g, push: [-d[0], -d[1], -d[2]] });
      }
    }
    // Two guns, low on either side of the cabin.
    for (const s of [1, -1]) p.box(0.2, 0.2, 1.0, place(1.2 * s, -0.5, 0.35), DARK, 0.02).box(0.26, 0.1, 0.3, place(1.12 * s, -0.42, 0.55), GREY, 0.01).pipe([[1.22 * s, -0.5, -0.1], [1.22 * s, -0.5, -1.35]], 0.035, STEEL, 12, 1).pipe([[1.22 * s, -0.5, -1.18], [1.22 * s, -0.5, -1.42]], 0.052, DARK, 12, 1);
    // Dish, whip aerials, ladder, lamp.
    p.pipe([[-0.95, -0.95, 1.8], [-1.35, -1.35, 1.75]], 0.03, STEEL).turned([[0, 0], [0.18, 0.03], [0.34, 0.12], [0.35, 0.13], [0.34, 0.135], [0, 0.03]], new Matrix4().makeRotationZ(2.36).setPosition(-1.36, -1.36, 1.75), WHITE, 24).pipe([[0.5, 1.2, 1.3], [0.56, 1.95, 1.45]], 0.008, STEEL, 6, 2).pipe([[-0.4, 1.25, 1.3], [-0.42, 1.7, 1.36]], 0.008, STEEL, 6, 2);
    for (const z of row([0, 0, 0.2], [0, 0, 1.15], 5)) p.pipe([[1.21, -0.14, z[2]], [1.29, -0.14, z[2]], [1.29, 0.14, z[2]], [1.21, 0.14, z[2]]], 0.012, { colour: 0x9a7a2c, rough: 0.5, wear: 0.9 }, 6, 3);
    const m = new Mesh(p.geometry(), paint()); m.castShadow = m.receiveShadow = true; this.own.add(m); this.group.add(this.own);
    // The skin round the cabin, with real holes for windows, so that light gets in and the pilot can be seen.
    const planes = windows.flatMap((q) => {
      const v = q.map((a) => new Vector3(...a)), mid = v.reduce((s, a) => s.addScaledVector(a, 0.25), new Vector3()), n = v[1].clone().sub(v[0]).cross(v[3].clone().sub(v[0])).normalize();
      return [...v.map((a, i) => { const e = v[(i + 1) % 4].clone().sub(a).cross(n).normalize(); if (e.dot(mid.clone().sub(a)) < 0) e.negate(); return new Vector4(e.x, e.y, e.z, -e.dot(a)); }), new Vector4(n.x, n.y, n.z, -n.dot(mid))];
    });
    const skin = new Mesh(shell.geometry(), cut(paint(), planes)); skin.castShadow = skin.receiveShadow = true; skin.customDepthMaterial = cut(new MeshDepthMaterial({ depthPacking: RGBADepthPacking }), planes);
    const lining = new Mesh(new LatheGeometry([[0, -1.25], [0.7, -1.2], [1.0, -0.75], [1.17, 0.1], [1.17, 0.75], [0, 0.75]].map(([r, y]) => new Vector2(r, y)), 32).applyMatrix4(aft(0)), shown(new MeshStandardMaterial({ color: 0x35362f, roughness: 0.9, side: BackSide }))); lining.receiveShadow = true;
    const g = new BufferGeometry(), at = windows.flatMap((q) => [0, 1, 2, 0, 2, 3].flatMap((i) => q[i])); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.computeVertexNormals();
    const glass = new Mesh(g, shown(new MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.08, transparent: true, opacity: 0.28, side: 2, depthWrite: false })));
    const room = new Parts().box(1.02, 0.31, 0.03, place(0, -0.36, -0.75, -0.49), DARK, 0.006).box(1.1, 0.034, 0.12, place(0, -0.2, -0.775, 0.06), DARK, 0.014).box(0.46, 0.12, 0.5, place(0, -0.78, 0.05), GREY, 0.04).box(0.44, 0.75, 0.12, place(0, -0.4, 0.38, 0.12), GREY, 0.04); for (const s of [1, -1]) room.box(0.3, 0.12, 0.72, place(0.6 * s, -0.375, -0.33), DARK, 0.01).box(0.17, 0.035, 0.1, place(0.395 * s, -0.415, -0.42), DARK, 0.008);
    const inside = new Mesh(room.geometry(), paint()); inside.receiveShadow = inside.castShadow = true; this.cabin.add(inside); this.cabin.position.set(0, 0.86, -0.12); this.own.add(skin, lining, glass, this.cabin);
    // Burning hydrogen and oxygen in vacuum: thin, wide, nearly invisible.
    this.plume = new Mesh(new ConeGeometry(2.4, 9, 32, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 4.5), this.puff(1)); this.plume.position.z = 4.95; this.group.add(this.plume, this.shock, this.wake); this.shock.visible = this.wake.visible = false;
  }

  /** Glowing air held off the hull on the side the ship flies towards. */
  private readonly shock = new Mesh(new SphereGeometry(1, 48, 32).scale(3.3, 2.2, 4.4).translate(0, 0, 1.4), new ShaderMaterial({
    uniforms: { uGlow: { value: new Vector3() }, uWind: { value: new Vector3(0, 0, -1) }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vN, vV, vP; void main() { vP = position; vN = normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vV = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position; gl_Position = projectionMatrix * p; }',
    fragmentShader: DISPLAY + `uniform vec3 uGlow, uWind; uniform float uTime; varying vec3 vN, vV, vP;
      void main() {
        vec3 n = normalize(vN); float front = dot(n, uWind), f = abs(dot(n, normalize(vV)));
        float a = pow(f, 2.6) * smoothstep(-0.9, 1.0, front) * (0.94 + 0.06 * sin(uTime * 37.0)); // as thick as the gas one looks through, so it has no edge
        gl_FragColor = vec4(display(uGlow * a), 0.0);
      }`,
    side: 2, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  }));
  /** Hot gas left behind. */
  private readonly wake = new Mesh(new ConeGeometry(2.3, 26, 40, 24, true).rotateX(Math.PI / 2).translate(0, 0, 13), new ShaderMaterial({
    uniforms: { uGlow: { value: new Vector3() } },
    vertexShader: 'varying vec3 vN, vV; varying float vT; void main() { vT = position.z / 26.0; vN = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: DISPLAY + 'uniform vec3 uGlow; varying vec3 vN, vV; varying float vT; void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(display(uGlow * vec3(1.0, 0.75, 0.6) * 0.2 * pow(f, 2.6) * smoothstep(0.0, 0.2, vT) * pow(1.0 - vT, 2.0)), 0.0); }',
    side: 2, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  }));
  glow(light: Vector3, wind: Vector3, time: number): void {
    const u = this.shock.material.uniforms; this.shock.visible = this.wake.visible = light.x > 1e-4;
    u.uGlow.value.copy(light); u.uWind.value.copy(wind); u.uTime.value = time; this.wake.material.uniforms.uGlow.value.copy(light);
    this.wake.position.set(0, 0, 1.4); this.wake.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), wind);
  }

  private puff(k: number, colour = new Vector3(0.55, 0.72, 1.0)): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: { uPower: { value: 0 }, uK: { value: k }, uColour: { value: colour } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: DISPLAY + 'uniform float uPower, uK; uniform vec3 uColour; varying vec2 vUv; varying vec3 vN, vV; void main() { float f = abs(dot(normalize(vN), normalize(vV))), t = vUv.y; gl_FragColor = vec4(display(uColour * uPower * uK * pow(f, 2.0) * pow(t, 3.5) * 0.5), 0.0); }',
      side: 2, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    });
  }

  /** Fire at the mouth of a gun: a ragged star of burning gas, and a cone of it thrown ahead that thins out at once, as there is no air to hold it. */
  private readonly flash = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { uAge: { value: 9 }, uSeed: { value: 0 } }, side: 2, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: 'uniform float uAge; varying vec2 vP; void main() { vP = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * (0.85 + 11.0 * min(uAge, 0.05)); c.z += 0.12; gl_Position = projectionMatrix * c; }',
    fragmentShader: DISPLAY + `uniform float uAge, uSeed; varying vec2 vP; void main() {
      float d = length(vP), a = atan(vP.y, vP.x) + uSeed * 2.4, arms = 0.5 + 0.5 * sin(a * 5.0 + sin(a * 2.0 + uSeed) * 1.4), reach = 0.30 + 0.62 * pow(arms, 3.0) * (0.55 + 0.45 * sin(a * 3.0 + uSeed * 5.0)), body = 1.0 - smoothstep(reach * 0.25, reach, d);
      vec3 c = vec3(1.0, 0.42, 0.10) * body * body * 1.3 + vec3(1.0, 0.86, 0.62) * 3.0 * exp(-d * d * 40.0) + vec3(1.0, 0.36, 0.08) * 0.35 * pow(max(0.0, 1.0 - d), 2.0);
      gl_FragColor = vec4(display(c * exp(-uAge * 38.0)), 0.0); }`,
  }));
  private readonly gas = new Mesh(new ConeGeometry(0.42, 2.4, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, -1.2), new ShaderMaterial({
    uniforms: { uAge: { value: 9 } }, side: 2, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: 'uniform float uAge; varying float vT; varying vec3 vN, vV; void main() { vT = -position.z / 2.4; float k = 0.35 + 18.0 * min(uAge, 0.05); vec4 p = modelViewMatrix * vec4(position * vec3(k, k, k), 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: DISPLAY + 'uniform float uAge; varying float vT; varying vec3 vN, vV; void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(display(mix(vec3(1.0, 0.72, 0.42), vec3(1.0, 0.28, 0.06), vT) * f * f * pow(max(0.0, 1.0 - vT), 1.6) * 1.5 * exp(-uAge * 30.0)), 0.0); }',
  }));
  /** Shows a shot `age` seconds old leaving the gun with its mouth at `at`. */
  shoot(age: number, at: Vector3, seed: number): void {
    const on = age < 0.12; this.flash.visible = this.gas.visible = on; if (!on) return;
    this.flash.position.copy(at); this.gas.position.copy(at); this.flash.material.uniforms.uAge.value = this.gas.material.uniforms.uAge.value = age; this.flash.material.uniforms.uSeed.value = seed % 97;
  }

  /** `power` turns light into screen brightness; thrust parts are in ship axes: right, up, forward. */
  animate(main: number, felt: readonly number[], spinUp: number, power: number, drive = 0): void {
    power = Math.max(power, 0.7); // sunlit gas can be seen even where the eye has closed down for daylight
    const burn = Math.max(main * power, drive);
    for (const f of this.flames) { f.flame.visible = f.mouth.visible = burn > 0.02; f.flame.material.uniforms.uPower.value = burn; f.mouth.material.uniforms.uPower.value = burn; }
    this.plume.visible = !this.model && main > 0.02; this.plume.material.uniforms.uPower.value = main * power;
    const l = Math.max(1e-9, Math.hypot(felt[0], felt[1], Math.min(0, felt[2])));
    const show = (all: { mesh: Mesh; push: P3 }[], worn: boolean) => all.forEach((j, i) => {
      const on = l > 1e-4 ? (j.push[0] * felt[0] + j.push[1] * felt[1] - j.push[2] * Math.min(0, felt[2])) / l : 0, turn = spinUp > 0.05 && (i * 7) % 5 < 2 && l <= 1e-4;
      j.mesh.visible = worn && (on > 0.5 || turn); (j.mesh.material as ShaderMaterial).uniforms.uPower.value = power * (worn && this.model ? 2.2 : 0.6) * (turn ? 1 : Math.min(1, l / SIDE)); // as strong as the push
    });
    show(this.jets, !this.model); show(this.fitted, !!this.model);
  }
}
