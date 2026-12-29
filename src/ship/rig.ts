import { Matrix4, Quaternion, Vector3, type Object3D } from 'three';

export type Side = 'L' | 'R';
export const SIDES: readonly Side[] = ['L', 'R'];
interface Arm { shoulder?: Object3D; upper: Object3D; fore: Object3D; hand: Object3D; /** Thumb first, then index to little finger, each from the palm out. */ fingers: Object3D[][] }
interface Leg { thigh: Object3D; shin: Object3D; foot: Object3D; toe?: Object3D }
export interface Bones { hips: Object3D; spine: Object3D[]; neck?: Object3D; head: Object3D; arm: Record<Side, Arm>; leg: Record<Side, Leg> }

const FINGERS = [/thumb/, /index|point/, /middle|mid(?!dle)/, /ring/, /pinky|little/];
const sideOf = (n: string): Side | null => (/left/i.test(n) || /(^|[_\-. :])l([_\-. ]|\d|$)/i.test(n) || /[a-z0-9]L(\d|_|$)/.test(n) ? 'L' : /right/i.test(n) || /(^|[_\-. :])r([_\-. ]|\d|$)/i.test(n) || /[a-z0-9]R(\d|_|$)/.test(n) ? 'R' : null);

/** Finds the parts of a body by the names of its bones, as Mixamo, Unreal, Unity and Blender write them. Null if it cannot be posed. */
export function findBones(root: Object3D): Bones | null {
  const all: { o: Object3D; n: string; side: Side | null }[] = [];
  root.traverse((o) => {
    if (!('isBone' in o)) return;
    const raw = o.name.replace(/^mixamorig\d*:?/i, '').replace(/^(def|org|bip\d*|b|j)[-_ ]/i, ''), n = raw.replace(/left|right/gi, '').toLowerCase().replace(/[^a-z]/g, '');
    if (!/twist|roll|(^|[^h])ik|pole|end$|metacarpal|target|ctrl|helper/.test(n)) all.push({ o, n, side: sideOf(raw) });
  });
  const first = (re: RegExp, side?: Side): Object3D | undefined => all.find((b) => re.test(b.n) && (side === undefined || b.side === side))?.o;
  const under = (o: Object3D, top: Object3D): boolean => { for (let p = o.parent; p; p = p.parent) if (p === top) return true; return false; };
  let hips = first(/hips?$|pelvis/); const head = first(/head/), arm = {} as Bones['arm'], leg = {} as Bones['leg'];
  if (!hips || !head) return null;
  for (const s of SIDES) {
    const fore = first(/forearm|lowerarm|elbow|armlower/, s), upper = first(/upperarm|uparm|armupper|^[lr]?arm[lr]?$/, s), hand = first(/^[lr]?(hand|wrist)[lr]?$/, s), shin = first(/shin|calf|lowerleg|leglower|knee|^[lr]?leg[lr]?$/, s), thigh = first(/upleg|thigh|upperleg|legupper/, s), foot = first(/foot|ankle/, s);
    if (!fore || !upper || !hand || !shin || !thigh || !foot || !under(fore, upper) || !under(hand, fore) || !under(shin, thigh) || !under(foot, shin)) return null;
    const digits = all.filter((b) => under(b.o, hand));
    arm[s] = { shoulder: first(/shoulder|clavicle|collar/, s), upper, fore, hand, fingers: FINGERS.map((re) => digits.filter((b) => re.test(b.n)).map((b) => b.o).slice(0, 3)) };
    leg[s] = { thigh, shin, foot, toe: all.find((b) => /toe|ball/.test(b.n) && under(b.o, foot))?.o };
  }
  // In some skeletons the back does not hang from the hips but beside them: take the bone that carries both.
  while (hips && !under(head, hips)) hips = hips.parent && 'isBone' in hips.parent ? hips.parent : undefined;
  if (!hips) return null; const base = hips;
  return { hips, spine: all.filter((b) => /spine|chest|torso|abdomen/.test(b.n) && under(b.o, base) && under(head, b.o)).map((b) => b.o), neck: first(/neck/), head, arm, leg };
}

const X = new Vector3(1, 0, 0);
/** A hand: where the wrist is, which way the fingers and the palm point, and how far each finger is closed (0 open, 1 fist), thumb first. */
export interface Hand { wrist: Vector3; fingers: Vector3; palm: Vector3; curl: number[] }
export interface Pose {
  hips: Vector3; /** Where the head sits on the neck. */ head: Vector3;
  /** Radians: leaning forward, to the left, and turning left. */ lean: number; side: number; twist: number;
  look: { yaw: number; pitch: number; roll: number };
  hands: Record<Side, Hand>; feet: Record<Side, { ankle: Vector3; toes: Vector3 }>;
}

/**
 * Poses any two-armed, two-legged skeleton in the seat, whatever its size, its first pose or the way its bones are turned.
 * All places are metres in the space `root` stands in: x right, y up, the ship flies towards -z.
 */
export class Rig {
  /** Wrist to knuckles, metres, and the tip of the stretched index finger as seen from the wrist: along the fingers, out of the palm, across. */
  readonly size: Record<Side, { palm: number; tip: Vector3 }>;
  private readonly rest: { o: Object3D; q: Quaternion; p: Vector3 }[] = [];
  /** Shoulder to wrist with the arm out straight. */
  readonly reach: Record<Side, number>;

  constructor(readonly root: Object3D, readonly bones: Bones, tall: number) {
    const b = bones, at = (o: Object3D) => this.at(o);
    root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.setScalar(1);
    // Stand it up facing the way the ship flies, and size it by the length of its back.
    const up = at(b.head).sub(at(b.hips)), right = at(b.arm.R.upper).sub(at(b.arm.L.upper)); root.scale.setScalar(tall / up.length()); up.normalize();
    right.addScaledVector(up, -right.dot(up)).normalize();
    root.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, right.clone().cross(up)).transpose());
    root.traverse((o) => { if (o !== root) this.rest.push({ o, q: o.quaternion.clone(), p: o.position.clone() }); });
    this.size = {} as Rig['size']; this.reach = {} as Rig['reach'];
    for (const s of SIDES) {
      const a = b.arm[s], f = a.fingers[1], fore = at(a.fore).distanceTo(at(a.hand)), knuckle = a.fingers[2][0] ?? f[0];
      this.size[s] = { palm: knuckle ? at(a.hand).distanceTo(at(knuckle)) : fore * 0.36, tip: f.length > 1 ? at(f[f.length - 1]).multiplyScalar(2).sub(at(f[f.length - 2])).sub(at(a.hand)).applyQuaternion(this.facing(s).invert()) : new Vector3(fore * 0.68, 0, 0) }; this.reach[s] = at(a.upper).distanceTo(at(a.fore)) + fore;
    }
  }

  private matrix(o: Object3D): Matrix4 { o.updateMatrix(); const m = o.matrix.clone(); for (let p = o.parent; o !== this.root && p; p = p.parent) { p.updateMatrix(); m.premultiply(p.matrix); if (p === this.root) break; } return m; }
  /** Where a bone is now. */
  at(o: Object3D): Vector3 { return new Vector3().setFromMatrixPosition(this.matrix(o)); }
  /** Turns a bone, and all that hangs from it, about its own joint. */
  private turn(o: Object3D, by: Quaternion): void {
    const above = new Quaternion(), p = new Vector3(), s = new Vector3(); this.matrix(o.parent!).decompose(p, above, s);
    o.quaternion.premultiply(above.clone().invert().multiply(by).multiply(above)).normalize();
  }
  private aim(o: Object3D, tip: Object3D, to: Vector3): void { const from = this.at(tip).sub(this.at(o)).normalize(); this.turn(o, new Quaternion().setFromUnitVectors(from, to.clone().sub(this.at(o)).normalize())); }
  /** Two bones and the joint between them: the middle joint bends towards `pole`. */
  private limb(a: Object3D, b: Object3D, c: Object3D, to: Vector3, pole: Vector3): void {
    const A = this.at(a), l1 = A.distanceTo(this.at(b)), l2 = this.at(b).distanceTo(this.at(c)), d = to.clone().sub(A), l = Math.min(d.length(), (l1 + l2) * 0.998); d.normalize();
    const along = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + l * l) / (2 * l))), side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    this.aim(a, b, A.clone().addScaledVector(d, along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along)))); this.aim(b, c, A.clone().addScaledVector(d, l));
  }
  /** The way a hand points now: fingers, palm, and the third axis, as a turn from the usual axes. */
  private facing(s: Side): Quaternion {
    const a = this.bones.arm[s], w = this.at(a.hand), i = a.fingers[1][0], l = a.fingers[4][0] ?? a.fingers[3][0], f = (a.fingers[2][0] ? this.at(a.fingers[2][0]).sub(w) : w.clone().sub(this.at(a.fore))).normalize();
    const palm = i && l ? this.at(i).sub(this.at(l)).cross(f).multiplyScalar(s === 'R' ? 1 : -1) : new Vector3(0, -1, 0).applyQuaternion(this.swing[s]);
    return frame(f, palm);
  }
  /** For hands without finger bones: how the forearm has turned from its first pose, which had the palm down. */
  private readonly swing: Record<Side, Quaternion> = { L: new Quaternion(), R: new Quaternion() };

  apply(p: Pose): void {
    const b = this.bones;
    for (const r of this.rest) { r.o.quaternion.copy(r.q); r.o.position.copy(r.p); }
    this.root.position.set(0, 0, 0); this.root.position.sub(this.at(b.hips)).add(p.hips);
    const upright = new Quaternion(); // turn of the head from the first pose, before looking about
    this.aim(b.hips, b.head, p.head);
    const back = b.spine.length ? b.spine : [b.hips], bend = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.twist / back.length).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), p.side / back.length)).multiply(new Quaternion().setFromAxisAngle(X, -p.lean / back.length));
    const before = this.spin(b.head); for (const o of back) this.turn(o, bend);
    const look = upright.setFromAxisAngle(new Vector3(0, 1, 0), p.look.yaw).multiply(new Quaternion().setFromAxisAngle(X, p.look.pitch)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), p.look.roll));
    // The neck takes part of the turn. The head stays level however the back bends.
    if (b.neck) this.turn(b.neck, new Quaternion().slerp(look, 0.35));
    this.turn(b.head, look.clone().multiply(before).multiply(this.spin(b.head).invert()));

    for (const s of SIDES) {
      const l = b.leg[s], f = p.feet[s], out = s === 'R' ? 1 : -1;
      this.limb(l.thigh, l.shin, l.foot, f.ankle, new Vector3(out * 0.18, 1, -0.6)); if (l.toe) this.aim(l.foot, l.toe, f.ankle.clone().add(f.toes));
      const a = b.arm[s], h = p.hands[s], first = this.at(a.hand).sub(this.at(a.fore)).normalize();
      // The shoulder blade slides forward when the arm alone is too short.
      if (a.shoulder) { const S = this.at(a.upper), need = h.wrist.distanceTo(S) - this.reach[s] * 0.94; if (need > 0) { const from = S.clone().sub(this.at(a.shoulder)), to = from.clone().addScaledVector(h.wrist.clone().sub(S).normalize(), Math.min(need * 1.3, 0.09)); this.turn(a.shoulder, new Quaternion().setFromUnitVectors(from.normalize(), to.normalize())); } }
      this.limb(a.upper, a.fore, a.hand, h.wrist, new Vector3(out * 0.55, -1, 0.25));
      const arm = this.at(a.hand).sub(this.at(a.fore)).normalize(); this.swing[s].setFromUnitVectors(first, arm);
      const want = frame(h.fingers, h.palm), by = () => want.clone().multiply(this.facing(s).invert());
      // Half of the hand's roll is taken by the forearm, as in a real one, so the wrist does not wring.
      let q = by(); if (q.w < 0) q = new Quaternion(-q.x, -q.y, -q.z, -q.w);
      const roll = 2 * Math.atan2(arm.x * q.x + arm.y * q.y + arm.z * q.z, q.w), half = new Quaternion().setFromAxisAngle(arm, roll * 0.5); this.turn(a.fore, half); this.swing[s].premultiply(half);
      this.turn(a.hand, by());
      const F = h.fingers.clone().normalize(), N = new Vector3(0, 1, 0).applyQuaternion(want), hinge = F.clone().cross(N);
      a.fingers.forEach((bones, i) => {
        const c = h.curl[i];
        if (i) { bones.forEach((o, k) => this.turn(o, new Quaternion().setFromAxisAngle(hinge, c * [1.25, 1.5, 0.9][k]))); return; }
        // The thumb comes round in front of the palm to meet the fingers.
        if (bones.length > 1) { const T = this.at(bones[1]).sub(this.at(bones[0])).normalize(), to = F.clone().multiplyScalar(0.75).addScaledVector(N, 0.75).normalize(); this.turn(bones[0], new Quaternion().slerp(new Quaternion().setFromUnitVectors(T, to), c)); }
        const flex = this.at(bones[1] ?? a.hand).sub(this.at(bones[0] ?? a.hand)).cross(hinge.clone().cross(F).add(F)); if (bones.length > 2 && flex.lengthSq() > 1e-9) this.turn(bones[1], new Quaternion().setFromAxisAngle(flex.normalize(), c * 0.35));
      });
    }
  }
  private spin(o: Object3D): Quaternion { const q = new Quaternion(); this.matrix(o).decompose(new Vector3(), q, new Vector3()); return q; }
}

/** Axes with x along `f` and y as near to `n` as can be. */
export function frame(f: Vector3, n: Vector3): Quaternion {
  const x = f.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
}
