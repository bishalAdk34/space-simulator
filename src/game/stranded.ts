import { AdditiveBlending, CustomBlending, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, type Object3D, OneFactor, PlaneGeometry, Quaternion, ShaderMaterial, SkinnedMesh, SphereGeometry, Vector3, ZeroFactor } from 'three';
import { PILOTS } from '../data/crew';
import { Parts, place, type Finish } from '../ship/build';
import { figure } from '../ship/crew';
import { paint } from '../ship/material';
import { SIDES, type Pose, type Rig, type Side } from '../ship/rig';
import { suit } from '../ship/suit';
import { bounce, foot, REACH } from './gait';
import { BACK, measure } from './figure';
import { PACE } from './rescue';

/** Footprints and grains of dust shown at once, and seconds a grain is seen. */
const PRINTS = 64, GRAINS = 60, LASTS = 0.9;
const X = new Vector3(1, 0, 0);
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** The broken escape pod with its strobe, metres, y up. Its open hatch faces -z. */
function wreck(): { group: Group; lamp: Vector3 } {
  const WHITE: Finish = { colour: 0xb4b0a4, rough: 0.75, wear: 0.9 }, DARK: Finish = { colour: 0x1c1b1a, rough: 0.8, wear: 0.5 }, STEEL: Finish = { colour: 0x86837c, metal: 1, rough: 0.5, wear: 0.7 }, RED: Finish = { colour: 0x9a3b1c, rough: 0.7, wear: 0.9 }, FOIL: Finish = { colour: 0x8f7a4c, metal: 0.8, rough: 0.4, wear: 0.4 };
  const p = new Parts(), lie = place(0, 1.05, 0, -0.5, 0.45, 0.12), on = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 => lie.clone().multiply(place(x, y, z, rx, ry, rz));
  // The pod lies on its side, nose up, half its heat shield torn off.
  p.turned([[0, -1.15], [1.35, -1.0], [1.6, -0.8]], lie, DARK, 32).turned([[1.6, -0.8], [1.52, -0.6], [0.72, 0.95]], lie, WHITE, 32).turned([[1.49, -0.52], [1.51, -0.46], [1.37, -0.18], [1.34, -0.22]], lie, RED, 32).turned([[0.72, 0.95], [0.66, 1.12], [0.4, 1.2], [0, 1.2]], lie, STEEL, 24);
  p.box(0.86, 0.95, 0.1, on(0, 0.15, -1.13, 0.47), DARK, 0.03).box(0.98, 0.07, 0.16, on(0, 0.66, -0.93, 0.47), STEEL, 0.02).box(0.98, 0.07, 0.16, on(0, -0.35, -1.38, 0.47), STEEL, 0.02);
  for (const a of [1.3, 2.4, 3.9, 5.1]) p.box(0.3, 0.42, 0.06, on(Math.sin(a) * 1.14, 0.15, Math.cos(a) * 1.14, -0.47, a), DARK, 0.02);
  // What came off on the way in.
  p.box(0.84, 0.92, 0.09, place(1.9, 0.08, -1.7, 1.5, 0.5), WHITE, 0.03);
  p.sheet([[-2.6, 0.02, 0.4], [-3.7, 0.35, 0.9], [-3.4, 0.5, 2.1], [-2.4, 0.04, 1.8]], WHITE).sheet([[2.6, 0.02, 1.6], [3.9, 0.06, 1.3], [4.2, 0.6, 2.5], [2.9, 0.12, 2.8]], FOIL).sheet([[-5.4, 0.02, -2.2], [-4.6, 0.02, -2.5], [-4.4, 0.3, -1.7], [-5.1, 0.22, -1.4]], RED).sheet([[5.8, 0.02, -1.2], [6.7, 0.24, -1.0], [6.5, 0.03, -0.1]].concat([[5.7, 0.02, -0.3]]) as [[number, number, number], [number, number, number], [number, number, number], [number, number, number]], WHITE);
  p.box(0.62, 0.42, 0.42, place(-1.75, 0.2, -1.5, 0, 0.6), RED, 0.03).box(0.5, 0.34, 0.36, place(-2.3, 0.16, -1.05, 0.05, 1.3), WHITE, 0.03).cylinder(0.17, 0.75, place(2.5, 0.16, -0.5, 0, 0.8, 1.57), STEEL, 16, 0.04);
  p.beam([0.9, 0.05, 2.2], [2.3, 0.9, 3.1], 0.07, 0.07, STEEL).beam([2.3, 0.9, 3.1], [2.9, 0.04, 3.5], 0.07, 0.07, STEEL).pipe([[-0.9, 0.4, 1.6], [-1.6, 0.1, 2.3], [-2.4, 0.05, 2.5], [-3.0, 0.05, 3.2]], 0.035, DARK);
  p.cylinder(0.025, 2.6, place(-1.75, 1.6, -1.5), STEEL, 8).cylinder(0.1, 0.08, place(-1.75, 2.9, -1.5), DARK, 12, 0.01);
  const group = new Group(); group.add(new Mesh(p.geometry(), paint())); return { group, lamp: v(-1.75, 3.0, -1.5) };
}

/** Where everything is now: metres in the ship's own axes. */
export interface Scene { /** Their feet, and the middle of the wreck. */ feet: Vector3; wreck: Vector3; /** Straight up, and which way the ground faces. */ up: Vector3; ground: Vector3; /** From them to the ship, and from the wreck to where they first stood. */ to: Vector3; front: Vector3; sun: Vector3; /** Metres a second. */ pace: number; /** Air left, 0 to 1. */ air: number; /** Still outside. */ outside: boolean }

/** The survivor beside the wreck, drawn with the ship. */
export class Stranded {
  readonly group = new Group();
  private readonly body = new Group();
  private readonly wreck: Group;
  private readonly bulb: Mesh;
  private readonly glow: Mesh<PlaneGeometry, ShaderMaterial>;
  private rig: Rig | null = null;
  private hips = v(0, 0, 0); private sole = 0.1; private leg = 0.8;
  private readonly arm: Record<Side, Vector3> = { L: v(0, 0, 0), R: v(0, 0, 0) };
  private readonly foot: Record<Side, Vector3> = { L: v(0, 0, 0), R: v(0, 0, 0) };
  /** From ankle to toes, standing flat. */ private readonly toe: Record<Side, Vector3> = { L: v(0, -0.06, -0.13), R: v(0, -0.06, -0.13) };
  private clock = 0; private effort = 0;
  /** Steps taken so far. */ private went = 0;
  private trod = 0; private next = 0; private readonly dust: { at: Vector3; go: Vector3; age: number; size: number }[] = [];
  private readonly prints: InstancedMesh; private readonly puffs: InstancedMesh;
  private readonly u = { uSun: { value: v(0, 1, 0) }, uFace: { value: v(0, 1, 0) }, uFoot: { value: v(0, 0, 0) } };
  /** Lays whatever it is given flat on the ground, away from the Sun. Black over all, so that parts on top of one another do not add up. */
  private readonly dark = new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.88, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, side: 2 });

  constructor() {
    const u = this.u; this.dark.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun, uFace, uFoot;').replace('#include <project_vertex>', 'vec4 mvPosition = modelMatrix * vec4(transformed, 1.0); mvPosition.xyz -= uSun * max(dot(mvPosition.xyz - uFoot, uFace), 0.0) / dot(uSun, uFace); mvPosition = viewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;');
    };
    const { group, lamp } = wreck(); this.wreck = group; this.bulb = new Mesh(new SphereGeometry(0.07, 12, 8), new MeshBasicMaterial()); this.bulb.position.copy(lamp);
    this.glow = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: { uLight: { value: 0 }, uSize: { value: 1 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, premultipliedAlpha: true, vertexShader: 'uniform float uSize; varying vec2 vUv; void main() { vUv = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * uSize; gl_Position = projectionMatrix * c; }', fragmentShader: 'uniform float uLight; varying vec2 vUv; void main() { float d = min(1.0, length(vUv)); gl_FragColor = vec4((vec3(1.0, 0.86, 0.7) * pow(1.0 - d, 3.0) + vec3(1.0) * pow(1.0 - d, 14.0) * 2.0) * uLight, 0.0); }' }));
    this.glow.frustumCulled = false; this.glow.position.copy(lamp); this.wreck.add(this.bulb, this.glow); this.shade(this.wreck.children[0] as Mesh);
    const mark = new PlaneGeometry(0.17, 0.36).rotateX(-Math.PI / 2);
    this.prints = new InstancedMesh(mark, new ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vUv; void main() { float w = mix(0.62, 0.86, smoothstep(-0.6, 0.5, vUv.y)), d = length(vec2(vUv.x / w, max(abs(vUv.y) - 0.45, 0.0) / 0.5)), a = 1.0 - smoothstep(0.82, 1.0, d); if (a <= 0.0) discard; gl_FragColor = vec4(vec3(0.02), a * (0.34 + 0.2 * step(0.5, fract(vUv.y * 5.0)))); }' }), PRINTS);
    this.puffs = new InstancedMesh(new PlaneGeometry(2, 2), new ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; varying float vFade; void main() { mat4 m = instanceMatrix; vFade = m[0].w; vUv = position.xy; vec4 c = modelViewMatrix * vec4(m[3].xyz, 1.0); c.xy += position.xy * length(m[0].xyz); gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 vUv; varying float vFade; void main() { float a = max(0.0, 1.0 - length(vUv)); gl_FragColor = vec4(vec3(0.88, 0.865, 0.84), a * a * vFade); }' }), GRAINS);
    for (const m of [this.prints, this.puffs]) { m.frustumCulled = false; m.count = 0; } this.prints.renderOrder = -1; this.puffs.renderOrder = 2;
    this.group.add(this.wreck, this.body, this.prints, this.puffs); this.group.visible = false; this.dress(suit());
  }

  private shade(m: Mesh): void {
    let twin: Mesh; if (m instanceof SkinnedMesh) { const s = new SkinnedMesh(m.geometry, this.dark); s.bind(m.skeleton, m.bindMatrix); twin = s; } else twin = new Mesh(m.geometry, this.dark);
    twin.position.copy(m.position); twin.quaternion.copy(m.quaternion); twin.scale.copy(m.scale); twin.frustumCulled = false; m.parent!.add(twin);
  }
  private dress(who: Object3D): boolean {
    const b = measure(who); if (!b) return false;
    this.sole = b.sole; this.leg = b.leg; this.hips.copy(b.hips); for (const s of SIDES) { this.arm[s].copy(b.arm[s]); this.foot[s].copy(b.foot[s]); this.toe[s].copy(b.toe[s]); }
    for (const m of b.skins) this.shade(m); this.body.clear(); this.body.add(b.rig.root); this.rig = b.rig; return true;
  }
  private asked = false;
  /** Fetches the astronaut's model. Without it, the suit made in code is worn. */
  async load(): Promise<void> {
    if (this.asked) return; this.asked = true;
    try { const f = await figure(PILOTS[0].file); if (f) this.dress(f); } catch (e) { console.warn('No model for the survivor', e); }
  }

  update(dt: number, s: Scene): void {
    this.clock += dt; this.group.visible = true; this.body.visible = s.outside;
    const u = this.u, high = s.sun.dot(s.ground); u.uSun.value.copy(s.sun); u.uFace.value.copy(s.ground); this.dark.visible = high > 0.06;
    const turn = (up: Vector3, ahead: Vector3): Quaternion => { const z = ahead.clone().addScaledVector(up, -ahead.dot(up)).normalize().negate(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(up.clone().cross(z), up, z)); };
    this.wreck.position.copy(s.wreck); this.wreck.quaternion.copy(turn(s.ground, s.front)); u.uFoot.value.copy(s.feet).addScaledVector(s.ground, 0.01);
    // Two quick flashes, then a pause.
    const beat = this.clock % 1.6, on = Math.exp(-beat * 14) + (beat > 0.22 ? Math.exp(-(beat - 0.22) * 14) : 0); (this.bulb.material as MeshBasicMaterial).color.setScalar(0.15 + 0.85 * Math.min(1, on));
    this.glow.material.uniforms.uLight.value = on; this.glow.material.uniforms.uSize.value = Math.max(0.9, s.wreck.length() * 0.012); // stays visible from high up
    if (!s.outside || !this.rig) return;
    this.body.position.copy(s.feet); this.body.quaternion.slerp(turn(s.up, s.to), 1 - Math.exp(-dt * 5));
    this.effort += (s.pace / PACE - this.effort) * (1 - Math.exp(-dt * 7)); const was = Math.floor(this.went); this.went += (s.pace * dt) / REACH;
    if (Math.floor(this.went) > was) this.tread(Math.floor(this.went) % 2 ? 'R' : 'L', s, this.body.quaternion);
    this.settle(dt, s.up); this.rig.apply(this.pose(s));
  }

  /** Waving with one arm while waiting; loping when walking. Weaker as the air runs out. */
  private pose(s: Scene): Pose {
    const w = this.effort, still = 1 - w, t = this.clock, weak = Math.min(1, Math.max(0, (0.35 - s.air) / 0.3)), phase = this.went % 2, breath = Math.sin(t * (2 + weak * 2.5)) * 0.008;
    // `phase` counts footfalls: the left foot lands at 0, the right one at 1.
    const hop = bounce(phase % 1), beat = Math.cos((phase - 0.17) * Math.PI), late = Math.cos((phase - 0.35) * Math.PI), low = this.leg * 0.985 - Math.sqrt((this.leg * 0.97) ** 2 - 0.22 ** 2);
    const hips = this.hips.clone().add(v(-w * beat * 0.03, w * (hop - low) - still * weak * 0.1 + breath * 0.3, 0)), lean = 0.06 + w * (0.17 - hop * 0.7) + still * weak * 0.35, back = v(w * beat * 0.012, BACK * Math.cos(lean), -BACK * Math.sin(lean));
    const p: Pose = { hips, head: hips.clone().add(back), lean: lean * 0.4 + breath, side: w * beat * 0.05, twist: w * beat * 0.16, look: { yaw: still * Math.sin(t * 0.5) * 0.12 - w * beat * 0.05, pitch: -weak * 0.3 * still - w * 0.1, roll: 0 }, hands: {} as Pose['hands'], feet: {} as Pose['feet'] };
    for (const side of SIDES) {
      const out = side === 'R' ? 1 : -1, k = foot(((phase + (side === 'R' ? 1 : 0)) % 2) / 2), long = this.rig!.reach[side], shoulder = hips.clone().add(this.arm[side]).add(v(0, -0.02, back.z * 0.8));
      // The heel comes up over the toes, which stay where they are.
      const toe = this.toe[side], tip = (a: number) => toe.clone().applyAxisAngle(X, -a), heel = k.heel * w, flat = v(this.foot[side].x * (1 - 0.35 * w) + still * out * 0.05, this.sole + w * (k.up + Math.max(0, hop) * +(k.up > 0) + Math.max(0, -k.heel) * 0.08), this.foot[side].z - w * k.ahead + still * out * 0.05);
      p.feet[side] = { ankle: flat.add(toe).sub(tip(Math.max(0, heel))), toes: tip(heel).add(v(out * 0.03, 0, 0)) };
      // A stiff suit holds the elbows bent and the hands before the body; they swing a little, behind the legs in time.
      const swing = out * late, rest = { wrist: shoulder.clone().add(v(out * (0.2 + 0.03 * w), -long * (0.9 - 0.27 * w) - w * hop * 0.6, -0.06 - w * (0.24 + swing * 0.21))), fingers: v(out * 0.1 - w * out * 0.25, -1 + w * 0.65, -0.15 - w * 0.8), palm: v(-out, -w * 0.25, -0.1) };
      if (side === 'R') { const a = still * (1 - weak * 0.75), up = shoulder.clone().add(v(0.24 + Math.sin(t * 5.2) * 0.2, long * 0.78, -0.12)); rest.wrist.lerp(up, a); rest.fingers.lerp(v(Math.sin(t * 5.2) * 0.35, 1, -0.1), a); rest.palm.lerp(v(0, 0.1, -1), a); }
      p.hands[side] = { ...rest, curl: [0.2 + 0.15 * w, 0.25 + 0.2 * w, 0.28 + 0.2 * w, 0.32 + 0.2 * w, 0.36 + 0.2 * w] };
    }
    return p;
  }

  /** Leaves a print under a foot that has just landed, and throws dust ahead of it. */
  private tread(side: Side, s: Scene, turned: Quaternion): void {
    const ahead = v(0, 0, -1).applyQuaternion(turned), at = s.feet.clone().add(v(this.foot[side].x * 0.65, 0, -0.27).applyQuaternion(turned)).addScaledVector(s.ground, 0.006), z = ahead.clone().addScaledVector(s.ground, -ahead.dot(s.ground)).normalize().negate();
    const i = this.trod++ % PRINTS; this.prints.setMatrixAt(i, new Matrix4().makeBasis(s.ground.clone().cross(z), s.ground, z).setPosition(at)); this.prints.count = Math.min(PRINTS, this.trod); this.prints.instanceMatrix.needsUpdate = true;
    for (let n = 0; n < 9; n++) { const a = Math.random() * 6.283, out = 0.15 + Math.random() * 0.4; this.dust[this.next++ % GRAINS] = { at: at.clone(), go: v(Math.cos(a) * out, 0.25 + Math.random() * 0.45, Math.sin(a) * out).applyQuaternion(turned).addScaledVector(ahead, 0.5), age: 0, size: 0.05 + Math.random() * 0.07 }; }
  }
  /** Without air every grain flies its own clean arc. */
  private settle(dt: number, up: Vector3): void {
    const m = new Matrix4(), q = new Quaternion(); let n = 0;
    for (const d of this.dust) { if (d.age > LASTS) continue; d.age += dt; d.go.addScaledVector(up, -1.62 * dt); d.at.addScaledVector(d.go, dt); const fade = Math.max(0, 1 - d.age / LASTS); m.compose(d.at, q, v(1, 1, 1).multiplyScalar(d.size * (1 + d.age * 2.5))); m.elements[3] = fade * 0.6; this.puffs.setMatrixAt(n++, m); }
    this.puffs.count = n; this.puffs.instanceMatrix.needsUpdate = true;
  }
  hide(): void { this.group.visible = false; this.went = this.effort = this.trod = this.prints.count = this.puffs.count = this.dust.length = 0; }
}
