import { Bone, Group, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { findBones, Rig, SIDES, type Pose } from '../../src/ship/rig';
import { suit } from '../../src/ship/suit';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const pose = (): Pose => ({
  hips: v(0, -0.655, 0.17), head: v(0, -0.095, 0.085), lean: 0.05, side: 0, twist: 0, look: { yaw: 0.2, pitch: -0.1, roll: 0 },
  hands: { L: { wrist: v(-0.36, -0.2, -0.33), fingers: v(0, 0, -1), palm: v(0, -1, 0), curl: [0.5, 0.7, 0.7, 0.7, 0.7] }, R: { wrist: v(0.4, -0.25, -0.33), fingers: v(0, 0, -1), palm: v(-1, 0, 0), curl: [0.9, 0.5, 0.8, 0.8, 0.9] } },
  feet: { L: { ankle: v(-0.13, -0.91, -0.4), toes: v(0, 0, -0.13) }, R: { ankle: v(0.13, -0.91, -0.4), toes: v(0, 0, -0.13) } },
});
const seated = (o: Object3D): Rig => { const g = new Group(); g.add(o); const b = findBones(g); expect(b).not.toBeNull(); return new Rig(g, b!, 0.566); };
/** The same body as another program would have written it: other names, centimetres, lying down, and bones turned at random. */
function foreign(): Group {
  const s = suit(), named: Record<string, string> = { Hips: 'pelvis', Spine: 'spine_01', Spine1: 'spine_02', Spine2: 'spine_03', Neck: 'neck_01', Head: 'head' }, part: Record<string, string> = { Shoulder: 'clavicle', Arm: 'upperarm', ForeArm: 'lowerarm', Hand: 'hand', UpLeg: 'thigh', Leg: 'calf', Foot: 'foot', ToeBase: 'ball' };
  const all: Object3D[] = []; s.traverse((o) => { if (o instanceof Bone) all.push(o); });
  all.forEach((o, i) => {
    const n = o.name.replace('mixamorig', ''), side = n.startsWith('Left') ? '_l' : n.startsWith('Right') ? '_r' : '', bare = n.replace(/^(Left|Right)/, ''), f = /^Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$/.exec(bare);
    o.name = !side ? named[n] : f ? `${f[1].toLowerCase()}_0${f[2]}${side}` : part[bare] + side;
    const q = new Quaternion(Math.sin(i), Math.cos(i * 2), Math.sin(i * 3), 1).normalize(), back = q.clone().invert(); o.quaternion.multiply(q); for (const c of o.children) { c.position.applyQuaternion(back); c.quaternion.premultiply(back); }
  });
  s.scale.setScalar(100); s.rotation.x = -Math.PI / 2; const g = new Group(); g.add(s); return g;
}

describe.each([['made in code', suit], ['from another program', foreign]] as const)('pilot %s', (_, make) => {
  const r = seated(make()), p = pose(); r.apply(p); const b = r.bones, at = (o: Object3D) => r.at(o);
  it('hands reach what they hold, palms the right way', () => {
    for (const s of SIDES) {
      const a = b.arm[s], h = p.hands[s]; expect(at(a.hand).distanceTo(h.wrist)).toBeLessThan(0.002);
      const f = at(a.fingers[2][0]).sub(at(a.hand)).normalize(), palm = at(a.fingers[1][0]).sub(at(a.fingers[4][0])).cross(f).multiplyScalar(s === 'R' ? 1 : -1).normalize();
      expect(f.dot(h.fingers)).toBeGreaterThan(0.99); expect(palm.dot(h.palm)).toBeGreaterThan(0.98);
      const tip = at(a.fingers[2][2]).sub(at(a.fingers[2][0])); expect(tip.dot(h.palm)).toBeGreaterThan(0.01); // fingers close towards the palm
    }
  });
  it('sits: feet on the pedals, knees up and forward, elbows down', () => {
    for (const s of SIDES) { const l = b.leg[s], a = b.arm[s]; expect(at(l.foot).distanceTo(p.feet[s].ankle)).toBeLessThan(0.02); expect(at(l.shin).y).toBeGreaterThan(at(l.foot).y + 0.2); expect(at(l.shin).z).toBeLessThan(at(l.thigh).z); expect(at(a.fore).y).toBeLessThan(at(a.upper).y); expect(Math.sign(at(a.upper).x)).toBe(s === 'R' ? 1 : -1); }
  });
  it('gives the same pose each time and moves without jumps', () => {
    const one = at(b.arm.R.fingers[1][2]); r.apply(p); expect(at(b.arm.R.fingers[1][2]).distanceTo(one)).toBeLessThan(1e-6);
    let last = at(b.arm.R.fore), most = 0; for (let i = 0; i <= 60; i++) { const q = pose(); q.hands.R.wrist.lerp(v(0.3, -0.33, -0.56), i / 60); r.apply(q); const e = at(b.arm.R.fore); most = Math.max(most, e.distanceTo(last)); last = e; } expect(most).toBeLessThan(0.02);
  });
});
it('a figure without a skeleton is turned away', () => { expect(findBones(new Group())).toBeNull(); });
it('the suit keeps its shape in its first pose and stays in the cabin when seated', () => {
  const s = suit(), skins: SkinnedMesh[] = []; s.traverse((o) => { if (o instanceof SkinnedMesh) skins.push(o); }); s.updateMatrixWorld(true);
  for (const m of skins) for (let i = 0; i < m.geometry.attributes.position.count; i += 97) expect(m.getVertexPosition(i, v(0, 0, 0)).distanceTo(v(0, 0, 0).fromBufferAttribute(m.geometry.attributes.position, i))).toBeLessThan(1e-4);
  const r = seated(s); r.apply(pose()); r.root.updateMatrixWorld(true);
  for (const m of skins) for (let i = 0; i < m.geometry.attributes.position.count; i += 97) expect(m.localToWorld(m.getVertexPosition(i, v(0, 0, 0))).length()).toBeLessThan(1.2);
});
it('the skeleton given to the white and orange suit bends it without tearing it', async () => {
  const b = readFileSync('public/crew/jungle-jim.glb'), file = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, '');
  const skins: SkinnedMesh[] = []; file.scene.traverse((o) => { if (o instanceof SkinnedMesh) skins.push(o); }); expect(skins.length).toBeGreaterThan(5);
  const r = seated(file.scene), p = pose(), at = (m: SkinnedMesh, i: number) => m.localToWorld(m.getVertexPosition(i, v(0, 0, 0))), edges: [SkinnedMesh, number, number, number][] = [];
  r.root.updateMatrixWorld(true); for (const m of skins) { const x = m.geometry.index!; for (let i = 0; i < x.count; i += 33) edges.push([m, x.getX(i), x.getX(i + 1), at(m, x.getX(i)).distanceTo(at(m, x.getX(i + 1)))]); }
  r.apply(p); r.root.updateMatrixWorld(true);
  for (const s of SIDES) { expect(r.at(r.bones.arm[s].hand).distanceTo(p.hands[s].wrist)).toBeLessThan(0.002); }
  const grown = edges.map(([m, a, c, was]) => at(m, a).distanceTo(at(m, c)) - was); expect(Math.max(...grown)).toBeLessThan(0.08);
});
