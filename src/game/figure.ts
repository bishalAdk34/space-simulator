import { Box3, Group, Mesh, Vector3, type Object3D } from 'three';
import { findBones, Rig, type Side } from '../ship/rig';

/** From hips to head, metres: a grown person. */
export const BACK = 0.57;
/** A figure standing on the ground, with what a walk needs to know about it: metres from the ground, or from the hips. */
export interface Figure { rig: Rig; skins: Mesh[]; hips: Vector3; sole: number; leg: number; arm: Record<Side, Vector3>; foot: Record<Side, Vector3>; /** From ankle to toes. */ toe: Record<Side, Vector3> }

/** Stands a model up and measures it. Null if it has no skeleton that can be posed. */
export function measure(who: Object3D): Figure | null {
  const holder = new Group(); holder.add(who); const bones = findBones(holder); if (!bones) return null;
  const rig = new Rig(holder, bones, BACK), at = (o: Object3D) => rig.at(o), mid = at(bones.hips), l = bones.leg, side = (f: (s: Side) => Vector3) => ({ L: f('L'), R: f('R') });
  holder.updateMatrixWorld(true); const box = new Box3().setFromObject(holder, true), thigh = at(l.L.thigh), sole = at(l.L.foot).y - box.min.y, leg = thigh.distanceTo(at(l.L.shin)) + at(l.L.shin).distanceTo(at(l.L.foot));
  const skins: Mesh[] = []; holder.traverse((o) => { if (o instanceof Mesh) skins.push(o); }); for (const m of skins) { m.castShadow = m.receiveShadow = false; m.frustumCulled = false; }
  return { rig, skins, sole, leg, hips: new Vector3(0, sole + leg * 0.985 + mid.y - thigh.y, 0), arm: side((s) => at(bones.arm[s].upper).sub(mid)), foot: side((s) => at(l[s].thigh).sub(mid)), toe: side((s) => { const { foot, toe } = l[s]; return toe ? at(toe).sub(at(foot)).setX(0) : new Vector3(0, -0.06, -0.13); }) };
}
