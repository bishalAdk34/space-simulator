import { Group, Mesh, Vector3, type Object3D } from 'three';
import { SIDES, type Pose } from '../ship/rig';
import { figure } from '../ship/crew';
import { suit } from '../ship/suit';
import { clay, Clay, spin } from './clay';
import { BACK, measure, type Figure } from './figure';
import { stride, type Ground } from './ground';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z), X = v(1, 0, 0), Y = v(0, 1, 0);
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), hold = (a: number, most: number) => Math.max(-most, Math.min(most, a)), soft = (t: number) => t * t * (3 - 2 * t);

/** One foot through its round of two steps, which starts as it lands: metres ahead of the hips and above the ground, and how far the heel is up. A foot that is down goes back exactly as fast as the body goes ahead. */
export function step(k: number, pace: number): { k: number; down: boolean; ahead: number; up: number; heel: number } {
  const long = 2 * stride(pace), reach = Math.min(0.86, long * 0.6), front = reach * 0.44, stand = reach / long, high = Math.min(1, pace / 6);
  if (k < stand) { const u = k / stand; return { k, down: true, ahead: front - reach * u, up: 0, heel: -0.22 * Math.max(0, 1 - u * 5) + 0.75 * soft(Math.max(0, (u - 0.5) * 2)) }; }
  const u = (k - stand) / (1 - stand), e = soft(u); // the heel comes up behind, then the knee brings the foot through
  return { k, down: false, ahead: front - reach + reach * e, up: Math.sin(Math.PI * u ** 0.8) * (0.1 + 0.3 * high), heel: 0.75 + (0.25 + 0.5 * high) * Math.sin(Math.PI * Math.min(1, u * 1.4)) - 0.97 * e };
}

/** The player on foot: the pilot's own figure, with a rifle. The legs and hips go the way the hero goes; the shoulders turn to where the rifle points. */
export class Hero {
  readonly group = new Group();
  private who: Figure | null = null; private readonly body = new Group();
  private readonly rifle = new Mesh(new Clay().box(0.07, 0.13, 0.5, spin(0, 0, 0), 0x3a3f44).box(0.06, 0.16, 0.28, spin(0, -0.03, 0.34, 0.12), 0x24272a).tube(0.022, 0.026, 0.42, spin(0, 0.02, -0.44, Math.PI / 2), 0x8a8f94, 0, 10).box(0.05, 0.16, 0.08, spin(0, -0.13, 0.12, 0.25), 0x1c1e20).box(0.05, 0.2, 0.09, spin(0, -0.14, -0.1, -0.15), 0x24272a).box(0.074, 0.03, 0.3, spin(0, 0.03, -0.05), 0xffa030, 1.6)
    .box(0.03, 0.05, 0.05, spin(0, 0.085, 0.1), 0x1c1e20).box(0.03, 0.05, 0.05, spin(0, 0.085, -0.06), 0x1c1e20).tube(0.032, 0.032, 0.3, spin(0, 0.135, 0.02, Math.PI / 2), 0x1c1e20).tube(0.043, 0.034, 0.08, spin(0, 0.135, -0.16, -Math.PI / 2), 0x1c1e20).tube(0.036, 0.036, 0.01, spin(0, 0.135, -0.2, Math.PI / 2), 0x59d4ff, 0.8).done(), clay());
  private readonly launcher = new Mesh(new Clay().tube(0.075, 0.075, 1.15, spin(0, 0.1, -0.02, Math.PI / 2), 0x55604a, 0, 18).tube(0.1, 0.078, 0.14, spin(0, 0.1, -0.62, -Math.PI / 2), 0x2b2f28, 0, 18).tube(0.078, 0.11, 0.16, spin(0, 0.1, 0.6, -Math.PI / 2), 0x2b2f28, 0, 18).tube(0.079, 0.079, 0.05, spin(0, 0.1, -0.3, Math.PI / 2), 0xffa030, 1.4, 18).tube(0.079, 0.079, 0.03, spin(0, 0.1, 0.36, Math.PI / 2), 0xffa030, 1.4, 18)
    .box(0.05, 0.16, 0.07, spin(0, -0.08, 0.12, 0.25), 0x1c1e20).box(0.05, 0.16, 0.07, spin(0, -0.08, -0.12, -0.1), 0x1c1e20).box(0.05, 0.11, 0.17, spin(-0.1, 0.17, -0.16), 0x24272a).box(0.036, 0.07, 0.01, spin(-0.1, 0.18, -0.072), 0x59d4ff, 1).done(), clay());
  private effort = 0; private air = 0; private clock = 0; private wears = '';
  /** Which way the feet step, seen from the view. Its length falls to nothing and grows again when they turn back. */ private readonly tread = v(0, 0, -1);
  /** Radians to the left of the aim: where the hips face, and the shoulders. */ private hips = 0; private chest = 0;
  /** 1 with the rifle at the shoulder, 0 with it carried across the chest. */ private ready = 1;
  private bank = 0; /** 1 stepping the way the hips face, -1 stepping back. */ private onward = 0; private pace = 0; private went = 0; private aim = 0; private backing = false; /** Radians a second. */ private turning = 0; private fallen = 0;

  constructor() { this.group.add(this.body, this.rifle, this.launcher); this.group.visible = false; this.dress(suit()); }
  private dress(who: Object3D): boolean { const m = measure(who); if (!m) return false; this.who = m; this.body.clear(); this.body.add(m.rig.root); return true; }
  async load(file: string): Promise<void> {
    if (this.wears === file) return; this.wears = file;
    try { const f = await figure(file); if (f && this.wears === file) this.dress(f); } catch (e) { console.warn('No model for the hero', e); }
  }
  /** Which way the hips face, radians to the left of the view. */ get facing(): number { return this.hips; }

  /** Places the figure in the station's axes. */
  update(dt: number, g: Ground): void {
    const h = g.hero, b = this.who; this.group.visible = h.out; if (!h.out || !b) return;
    const ease = (k: number) => 1 - Math.exp(-dt * k), gone = Math.max(0, h.went - this.went), speed = Math.hypot(h.side, h.ahead); this.went = h.went; this.clock += dt; if (dt > 0) this.pace += ((h.y > 0.02 ? speed : Math.min(speed, gone / dt)) - this.pace) * ease(14);
    const pace = this.pace, moving = speed > 0.35 && pace > 0.2; this.effort += (Math.min(1, pace / 1.4) - this.effort) * ease(10); this.air += ((h.y > 0.03 ? 1 : 0) - this.air) * ease(9); this.fallen += ((h.life <= 0 ? 1 : 0) - this.fallen) * ease(5);
    // Not shooting, the whole body turns to where it goes, left, right or back. Shooting, the shoulders keep to the aim and only the hips turn, so far as a back can twist.
    const way = Math.atan2(-h.side, h.ahead), fights = h.shot < 1.3 || h.scope > 0.1 || h.hold > 0; let want = 0;
    if (moving) { if (!fights) want = way; else { this.backing = Math.abs(way) > (this.backing ? 1.65 : 1.9); want = hold(near(this.backing ? way + Math.PI : way), 1.15); } } else if (!fights) want = 0;
    const turned = near(h.yaw - this.aim); this.aim = h.yaw; if (moving && !fights) this.hips = near(this.hips - turned); // the view may swing round without dragging the body along
    const by = near(want - this.hips), rate = hold(by * (moving ? 10 : 6), 9); this.turning += (rate - this.turning) * ease(18); const go = this.turning * dt; // a turn starts and ends gently, and nobody spins on the spot in a blink
    this.hips = near(this.hips + go); this.chest = fights ? this.chest + near(-this.chest) * ease(20) : near(this.chest + near(this.hips - this.chest) * ease(13));
    let twist = near(this.chest - this.hips); if (Math.abs(twist) > 1.25) { twist = hold(twist, 1.25); this.hips = near(this.chest - twist); }
    this.bank += (hold(dt > 0 ? (go / dt) * 0.02 : 0, 0.16) * this.effort - this.bank) * ease(8); this.ready += ((fights || !moving ? 1 : pace > 4.5 ? 0 : 0.35) - this.ready) * ease(fights ? 20 : 7);
    this.group.position.set(h.x, h.y, h.z); this.group.rotation.set(0, h.yaw + this.hips, 0);

    const w = this.effort * (1 - this.air), fall = this.fallen, phase = h.phase % 2, run = Math.min(1, Math.max(0, (pace - 3) / 3.5)), beat = Math.cos((phase - 0.25) * Math.PI), kick = Math.exp(-h.shot * 22) * 0.03, breath = Math.sin(this.clock * 2) * 0.004, rise = h.vy > 0 ? this.air : 0;
    // Lowest as a foot takes the weight, highest between two steps. The knees give on landing from a jump.
    const bob = -Math.cos((phase % 1 - 0.22) * Math.PI * 2) * (0.018 + 0.03 * run) * w, squat = Math.sin(Math.min(1, h.touch) * Math.PI) * 0.2 + h.touch * 0.05, hips = b.hips.clone().add(v(-beat * 0.022 * w, bob - 0.045 - w * (0.035 + run * 0.045) - squat + breath - fall * b.hips.y * 0.72, 0));
    this.onward += ((moving ? Math.cos(near(way - this.hips)) : 0) - this.onward) * ease(12); const onward = this.onward, lean = 0.05 + w * onward * (0.07 + run * 0.17) + squat * 0.9 + rise * 0.1 + fall * 1.1, back = v(-this.bank * BACK, BACK * Math.cos(lean), -BACK * Math.sin(lean)), pitch = h.pitch * 0.85 * this.ready, blade = -0.22 * this.ready;
    const sway = beat * (0.05 + 0.1 * run) * w * (1 - 0.7 * this.ready), T = twist + sway;
    const p: Pose = { hips, head: hips.clone().add(back), lean: lean * 0.4 - pitch * 0.25, side: this.bank * 0.6 + beat * 0.02 * w, twist: T + blade, look: { yaw: hold(near(-this.hips), 1.1), pitch: h.pitch * 0.68 - fall * 0.7, roll: 0 }, hands: {} as Pose['hands'], feet: {} as Pose['feet'] };
    if (moving) this.tread.lerp(v(-Math.sin(way), 0, -Math.cos(way)), ease(12)); const to = this.tread.clone().applyAxisAngle(Y, -this.hips);
    for (const side of SIDES) {
      const out = side === 'R' ? 1 : -1, f = step(((phase + (side === 'R' ? 1 : 0)) % 2) / 2, pace), toe = b.toe[side], rest = v(b.foot[side].x + out * 0.06, b.sole, b.foot[side].z + 0.1 * out), going = v(b.foot[side].x * (1 - 0.3 * run), b.sole + f.up, b.foot[side].z).addScaledVector(to, f.ahead);
      const at = rest.lerp(going, w); at.lerp(v(b.foot[side].x + out * 0.04, b.sole + (out > 0 ? 0.34 : 0.1) * (h.vy > 0 ? 1 : 0.55), b.foot[side].z + (out > 0 ? -0.2 : 0.22)), this.air);
      const tilt = Math.max(0, f.heel * onward) * w + this.air * (out > 0 ? 0.35 : 0.8), tip = toe.clone().applyAxisAngle(X, -tilt), toes = toe.clone().applyAxisAngle(X, -(f.heel < 0 ? f.heel * w * onward : tilt)); p.feet[side] = { ankle: at.add(toe).sub(tip), toes: toes.add(v(out * 0.03, 0, 0)) };
    }
    // The rifle is held at the shoulder, or across the chest on the run, and both hands go where it is.
    const low = 1 - this.ready, tip = pitch - low * 0.5, side = T + low * 0.95, aim = (x: number, y: number, z: number) => v(x, y, z).applyAxisAngle(X, tip).applyAxisAngle(Y, side), chest = (x: number, y: number, z: number) => v(x, y, z).applyAxisAngle(Y, T);
    const butt = hips.clone().add(back.clone().multiplyScalar(0.8).setY(0)).add(chest(b.arm.R.x - 0.05 + low * 0.03, b.arm.R.y - 0.02 - fall * 0.1 - low * (0.16 + bob * 1.5), b.arm.R.z - 0.12 + kick - low * 0.1)), spot = (x: number, y: number, z: number) => butt.clone().add(aim(x, y, z));
    this.rifle.position.copy(spot(0, 0, -0.42)); this.rifle.rotation.set(tip, side, 0, 'YXZ'); this.rifle.visible = fall < 0.4 && h.weapon === 'rifle'; this.launcher.visible = fall < 0.4 && h.weapon === 'rocket'; this.launcher.position.copy(this.rifle.position); this.launcher.rotation.copy(this.rifle.rotation);
    p.hands.R = { wrist: spot(0.05, -0.13, -0.24), fingers: aim(-0.25, -0.1, -1), palm: aim(-1, 0, 0.1), curl: [0.5, 0.35, 0.8, 0.85, 0.85] };
    p.hands.L = { wrist: spot(-0.05, -0.13, -0.46), fingers: aim(0.45, 0.1, -1), palm: aim(0.6, 0.7, 0), curl: [0.4, 0.6, 0.65, 0.7, 0.7] };
    b.rig.apply(p);
  }
}
