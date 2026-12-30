import { Bone, Group, Mesh, type MeshStandardMaterial, type Object3D, Quaternion, SkinnedMesh, Vector3 } from 'three';
import { TOUCH, type Cockpit } from './cockpit';
import { plain } from './model';
import { PILOTS, WITHOUT, type Pilot } from '../data/crew';
import { findBones, frame, Rig, SIDES, type Pose, type Side } from './rig';
import { suit } from './suit';

const HOLD = 0.1, BACK = 0.34;
const HIPS = new Vector3(0, -0.655, 0.17), HEAD = new Vector3(0, -0.095, 0.085);

/** What the pilot feels and does, ship axes: x right, y up, z back. */
export interface Feel { /** How far the body is pushed about, metres. */ sway: Vector3; /** Turning, -1 to 1: nose up, left, roll left. */ turn: readonly number[]; /** Firing the guns now. */ fire: boolean; /** Something worth looking at, radians left and up. */ glance: { yaw: number; pitch: number } | null; /** A blow or strong shaking, 0 to 1. */ shake: number }

/** Fetches a figure and gives it materials that write finished screen colours. Null if the file is not there. */
export async function figure(file: string): Promise<Group | null> {
  const r = await fetch(file, { method: 'HEAD' }).catch(() => null); if (!r?.ok || (r.headers.get('content-type') ?? '').includes('html')) return null;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const scene = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(file)).scene, made = new Map<unknown, MeshStandardMaterial>();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return; const one = (m: MeshStandardMaterial) => made.get(m) ?? (made.set(m, plain(m)), made.get(m)!);
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); o.castShadow = o.receiveShadow = true; if (o instanceof SkinnedMesh) o.frustumCulled = false;
  });
  return scene;
}

const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** The pilot. Hands follow the real stick, lever and switches, so whatever moves the ship also moves the body. */
export class Crew {
  /** Stands in the cabin's own space: the pilot's eyes are at its origin. */
  readonly group = new Group();
  rig!: Rig;
  /** True after an update that changed the picture enough for new shadows. */
  moved = true;
  private clock = 0;
  private reach: Record<Side, { at: Vector3; t: number } | null> = { L: null, R: null };
  private readonly look = { yaw: 0, pitch: 0, roll: 0 };
  private readonly lean = { f: 0, s: 0, t: 0 };
  private trigger = 0;
  private readonly last = new Vector3();

  constructor() { this.seat(suit()); }

  /** Puts a figure in the seat. False if it has no skeleton that can be posed. */
  seat(figure: Object3D): boolean {
    const holder = new Group(); holder.add(figure); const bones = findBones(holder); if (!bones) return false;
    const rig = new Rig(holder, bones, HIPS.distanceTo(HEAD)); if (this.rig) { this.group.remove(this.rig.root); this.rig.root.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat() as MeshStandardMaterial[]) { for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap, m.emissiveMap]) t?.dispose(); m.dispose(); } } }); }
    this.rig = rig; this.group.add(holder); this.moved = true; return true;
  }

  private wanted = '';
  /** Looks for the pilot's model file and seats it. False if there is none or it cannot be posed; whoever sat there then stays. */
  async load({ file }: Pilot = PILOTS[0]): Promise<boolean> {
    this.wanted = file;
    const scene = await figure(file); if (!scene) return false;
    if (this.wanted !== file) return true; // another was chosen meanwhile
    scene.traverse((o) => { if (o instanceof Bone && WITHOUT.test(o.name)) o.scale.setScalar(1e-3); });
    if (this.seat(scene)) return true;
    const names: string[] = []; scene.traverse((o) => { if (o instanceof Bone) names.push(o.name); });
    console.warn(names.length ? `${file}: bones not recognised: ${names.slice(0, 30).join(', ')}` : `${file} has no skeleton, so it cannot move. Rig it first, for example at mixamo.com.`); return false;
  }

  /** From the pilot's own eyes the head would be in the way. */
  set faceless(v: boolean) { this.hidden = v; }
  private hidden = false;

  /** Sends a hand to a switch: the left one, unless it lies far to the right. */
  press(at: Vector3): void { const s: Side = at.x < 0.05 ? 'L' : 'R', r = this.reach[s]; this.reach[s] = { at: at.clone(), t: r ? Math.min(r.t, TOUCH * 0.5) : 0 }; }
  /** How far a hand has left its control, 0 to 1. */
  private away(s: Side): number { const r = this.reach[s]; return !r ? 0 : r.t < TOUCH ? ease(r.t / TOUCH) : 1 - ease((r.t - TOUCH - HOLD) / BACK); }

  update(dt: number, c: Cockpit, f: Feel): void {
    this.clock += dt; const t = this.clock, k = (s: number) => 1 - Math.exp(-dt * s), shiver = f.shake * 0.004;
    for (const s of SIDES) { const r = this.reach[s]; if (r && (r.t += dt) > TOUCH + HOLD + BACK) this.reach[s] = null; }
    const away = { L: this.away('L'), R: this.away('R') }, body = f.sway.clone().add(new Vector3(Math.sin(t * 61) * shiver, Math.sin(t * 73) * shiver, 0));
    // The back gives with the push of the engine, leans into turns, and comes forward for a far switch.
    const breath = Math.sin(t * 1.45), far = Math.max(away.L, away.R);
    this.lean.f += (0.03 + 0.42 * far + body.z * -2.2 + f.turn[0] * -0.03 - this.lean.f) * k(12); this.lean.s += (f.turn[2] * 0.07 + f.turn[1] * 0.03 - body.x * 2 - this.lean.s) * k(6); this.lean.t += ((away.L - away.R) * -0.16 + f.turn[1] * 0.05 - this.lean.t) * k(9);
    // Eyes lead the ship into a turn, follow a target, drop to a switch, and check the screens now and then.
    const beat = t % 11, screen = beat > 8.6 && beat < 9.9, on = this.reach.L ?? this.reach.R;
    const want = on ? { yaw: Math.atan2(-on.at.x, -on.at.z) * 0.8, pitch: -0.42 } : f.glance ?? (Math.abs(f.turn[1]) + Math.abs(f.turn[0]) > 0.12 ? { yaw: f.turn[1] * 0.45, pitch: f.turn[0] * 0.2 } : screen ? { yaw: beat > 9.3 ? -0.28 : 0.2, pitch: -0.36 } : { yaw: Math.sin(t * 0.37) * 0.16, pitch: -0.05 + Math.sin(t * 0.23) * 0.04 });
    this.look.yaw += (Math.max(-1.1, Math.min(1.1, want.yaw)) - this.look.yaw) * k(on ? 14 : 6); this.look.pitch += (Math.max(-0.6, Math.min(0.5, want.pitch)) - this.look.pitch) * k(on ? 14 : 6); this.look.roll += (f.turn[2] * 0.12 - this.look.roll) * k(5);
    this.trigger += ((f.fire ? 1 : 0) - this.trigger) * k(30);

    const v = (x: number, y: number, z: number) => new Vector3(x, y, z), stick = c.stick, lever = c.throttle, pose: Pose = {
      hips: HIPS.clone().addScaledVector(body, 0.35), head: HEAD.clone().addScaledVector(body, 0.9).add(v(0, breath * 0.0012, breath * -0.0015)), lean: this.lean.f + breath * 0.008, side: this.lean.s, twist: this.lean.t, look: this.look, hands: {} as Pose['hands'], feet: {} as Pose['feet'],
    };
    // Right hand round the stick, left hand over the lever: placed on the parts themselves, wherever those are now.
    const grip = (s: Side): { p: Vector3; q: Quaternion; curl: number[] } => {
      const { palm } = this.rig.size[s], o = s === 'R' ? stick : lever, F = (s === 'R' ? v(-0.12, 0.1, -1) : v(0.1, -0.22, -1)).normalize().applyQuaternion(o.quaternion), N = (s === 'R' ? v(-1, 0, 0.1) : v(0, -1, 0.1)).applyQuaternion(o.quaternion), q = frame(F, N), n = v(0, 1, 0).applyQuaternion(q);
      const centre = (s === 'R' ? v(0, 0.155, 0) : v(0, 0.1, 0)).applyQuaternion(o.quaternion).add(o.position);
      return { p: centre.addScaledVector(F, -palm * 0.86).addScaledVector(n, -0.036), q, curl: s === 'R' ? [0.9, 0.52 + 0.2 * this.trigger, 0.82, 0.86, 0.9] : [0.55, 0.72, 0.76, 0.78, 0.8] };
    };
    for (const s of SIDES) {
      const g = grip(s), r = this.reach[s], a = away[s], { tip } = this.rig.size[s];
      if (r && a > 0) {
        const out = s === 'R' ? 1 : -1, F = v((r.at.x - out * 0.2) * 0.5, -0.62, -0.78), q = frame(F, v(-out * 0.25, -0.78, 0.62)); // from above, so that the hand does not hide what it does
        const p = r.at.clone().sub(tip.clone().applyQuaternion(q)); p.z += 0.02 * (1 - ease((r.t - TOUCH * 0.8) / (TOUCH * 0.2)));
        g.p.lerp(p, a).add(v(0, Math.sin(a * Math.PI) * 0.035, 0)); g.q.slerp(q, a); g.curl = g.curl.map((c0, i) => c0 + ([0.5, 0, 0.62, 0.72, 0.78][i] - c0) * a);
      }
      pose.hands[s] = { wrist: g.p, fingers: v(1, 0, 0).applyQuaternion(g.q), palm: v(0, 1, 0).applyQuaternion(g.q), curl: g.curl };
      // Feet on the pedals: one goes forward as the other comes back.
      const foot = c.pedals[s]; pose.feet[s] = { ankle: foot.position.clone().add(v(0, 0.085, 0.1)), toes: v(0, 0.02, -0.13) };
    }
    this.rig.apply(pose); if (this.hidden) this.rig.bones.head.scale.setScalar(1e-3); else this.rig.bones.head.scale.setScalar(1);
    const sum = pose.hands.L.wrist.clone().add(pose.hands.R.wrist).add(v(this.look.yaw * 0.05, this.look.pitch * 0.05, 0)); this.moved = this.last.distanceToSquared(sum) > 6e-6; if (this.moved) this.last.copy(sum);
  }
}
