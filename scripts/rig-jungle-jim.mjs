// Gives "Astronaut by Jungle Jim", which comes as a statue, a skeleton, so that it can fly the ship.
// The joints were measured on this one model; it will not work on another.
//   node scripts/rig-jungle-jim.mjs astronaut_by_jungle_jim.glb public/crew/jungle-jim.glb
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const [, , from, to] = process.argv;
if (!from || !to) { console.error('node scripts/rig-jungle-jim.mjs astronaut_by_jungle_jim.glb public/crew/jungle-jim.glb'); process.exit(1); }
const glb = await readFile(from), head = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + head)), bin = glb.subarray(28 + head);
if (!/jungle_jim/.test(json.asset.extras?.author ?? '') || json.skins) throw new Error('This is not the model the joints were measured on');

// The model is one unit tall, faces +z, and has its left at +x.
/** Arms and legs are short for such a big suit; in the seat they have to reach the controls. */
const LONGER = 1.3;
const V = (x, y, z) => new Vector3(x, y, z), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SHOULDER = V(0.13, 0.765, 0.035), ELBOW = V(0.207, 0.668, 0.062), WRIST = V(0.283, 0.572, 0.095), HIP = V(0.075, 0.475, 0.03), KNEE = V(0.095, 0.287, 0.045), ANKLE = V(0.124, 0.085, 0.03);
const FINGERS = { // three joints and the tip
  Thumb: [[0.277, 0.54, 0.125], [0.27, 0.522, 0.138], [0.268, 0.506, 0.143], [0.267, 0.489, 0.145]], Index: [[0.306, 0.51, 0.143], [0.311, 0.489, 0.148], [0.315, 0.474, 0.15], [0.316, 0.458, 0.151]], Middle: [[0.318, 0.513, 0.127], [0.321, 0.488, 0.13], [0.322, 0.47, 0.131], [0.323, 0.45, 0.131]],
  Ring: [[0.322, 0.513, 0.109], [0.326, 0.49, 0.111], [0.326, 0.474, 0.112], [0.325, 0.454, 0.112]], Pinky: [[0.322, 0.512, 0.093], [0.325, 0.493, 0.093], [0.324, 0.478, 0.092], [0.323, 0.463, 0.092]],
};
for (const k in FINGERS) FINGERS[k] = FINGERS[k].map((p) => V(...p));
const armLine = WRIST.clone().sub(SHOULDER), armLength = armLine.length(); armLine.normalize();
/** Where a point of the left arm or leg goes when the limb is made longer. */
const stretchArm = (p, much = 1) => p.clone().addScaledVector(armLine, armLength * (LONGER - 1) * Math.min(1, Math.max(0, p.clone().sub(SHOULDER).dot(armLine) / armLength)) * much);
const stretchLeg = (p) => p.clone().setY(p.y - (LONGER - 1) * (HIP.y - Math.min(HIP.y, Math.max(ANKLE.y, p.y))));

const bones = [], number = new Map();
const bone = (name, at, above) => { number.set(name, bones.length); bones.push({ name: `mixamorig${name}`, at, above: above === undefined ? -1 : number.get(above) }); };
const BACK = [['Hips', 0.5], ['Spine', 0.56], ['Spine1', 0.63], ['Spine2', 0.7]];
BACK.forEach(([n, y], i) => bone(n, V(0, y, 0.03), BACK[i - 1]?.[0])); bone('Neck', V(0, 0.81, 0.03), 'Spine2'); bone('Head', V(0, 0.845, 0.03), 'Neck'); bone('Backpack', V(0, 0.73, -0.05), 'Spine2');
for (const [n, s] of [['Left', 1], ['Right', -1]]) {
  const side = (p) => V(p.x * s, p.y, p.z), arm = (p) => side(stretchArm(p)), leg = (p) => side(stretchLeg(p));
  bone(`${n}Shoulder`, side(V(0.035, 0.775, 0.03)), 'Spine2'); bone(`${n}Arm`, arm(SHOULDER), `${n}Shoulder`); bone(`${n}ForeArm`, arm(ELBOW), `${n}Arm`); bone(`${n}Hand`, arm(WRIST), `${n}ForeArm`);
  for (const [f, q] of Object.entries(FINGERS)) for (let i = 0; i < 3; i++) bone(`${n}Hand${f}${i + 1}`, arm(q[i]), i ? `${n}Hand${f}${i}` : `${n}Hand`);
  bone(`${n}UpLeg`, leg(HIP), 'Hips'); bone(`${n}Leg`, leg(KNEE), `${n}UpLeg`); bone(`${n}Foot`, leg(ANKLE), `${n}Leg`); bone(`${n}ToeBase`, leg(V(0.126, 0.03, 0.1)), `${n}Foot`);
}

/** Shares along a chain of joints: at each joint the weight passes to the next bone over `blend`. */
const along = (p, joints, blends) => { let w = [1]; for (let i = 1; i < joints.length; i++) { const d = joints[i].clone().sub(joints[i - 1]).normalize(), t = smooth(-blends[i - 1] / 2, blends[i - 1] / 2, p.clone().sub(joints[i]).dot(d)); w = [...w.map((x) => x * (1 - t)), t]; } return w; };
const ARM = [SHOULDER, ELBOW, WRIST], LEG = [HIP, KNEE, ANKLE], SPINE = BACK.map(([, y]) => V(0, y, 0.03));
const inArm = (p) => { const w = along(p, ARM, [0.055, 0.02]); return { Arm: w[0], ForeArm: w[1], Hand: w[2] }; };
const named = (w, side) => Object.fromEntries(Object.entries(w).map(([k, v]) => [side + k, v]));
/** Weights of a point of the body, and how much it belongs to an arm. Points are given with x turned to the left side. */
function body(p, x) {
  const side = x >= 0 ? 'Left' : 'Right', a = smooth(-0.022, 0.022, p.x - (0.141 - Math.max(0, p.y - 0.675) * 0.2)) * smooth(0.645, 0.67, p.y), t = 1 - smooth(0.425, 0.515, p.y), l = smooth(-0.02, 0.02, x), out = {}, put = (k, v) => { if (v > 0.001) out[k] = (out[k] ?? 0) + v; };
  along(p, SPINE, [0.05, 0.06, 0.06]).forEach((v, i) => put(BACK[i][0], v * (1 - a) * (1 - t))); for (const [k, v] of Object.entries(named(inArm(p), side))) put(k, v * a);
  const g = along(p, LEG, [0.075, 0.03]); ['UpLeg', 'Leg', 'Foot'].forEach((k, i) => { put(`Left${k}`, g[i] * t * l * (1 - a)); put(`Right${k}`, g[i] * t * (1 - l) * (1 - a)); });
  return { w: out, a };
}
function glove(p) {
  let best = null, near = 1;
  for (const [f, q] of Object.entries(FINGERS)) for (let i = 0; i < 3; i++) { const d = q[i + 1].clone().sub(q[i]), t = Math.min(1, Math.max(0, p.clone().sub(q[i]).dot(d) / d.lengthSq())), r = p.distanceTo(q[i].clone().addScaledVector(d, t)); if (r < near) { near = r; best = f; } }
  const q = FINGERS[best], first = q[0].clone().sub(q[1]).add(q[0]), w = along(p, [first, q[0], q[1], q[2]], [best === 'Thumb' ? 0.016 : 0.012, 0.009, 0.008]), out = { Hand: w[0] }, wrist = smooth(-0.01, 0.01, p.clone().sub(WRIST).dot(armLine));
  for (let i = 0; i < 3; i++) out[`Hand${best}${i + 1}`] = w[i + 1]; for (const k in out) out[k] *= wrist; out.ForeArm = 1 - wrist; return out;
}

const SIZES = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
const read = (i) => { const a = json.accessors[i], v = json.bufferViews[a.bufferView], [b, get] = SIZES[a.componentType], k = { SCALAR: 1, VEC3: 3 }[a.type], step = v.byteStride ?? b * k, o = []; for (let q = 0; q < a.count; q++) for (let c = 0; c < k; c++) o.push(bin[get]((v.byteOffset ?? 0) + (a.byteOffset ?? 0) + q * step + c * b)); return o; };
const by = new Map(); // material -> what is drawn with it
function part(prim, m, pack) {
  const pos = read(prim.attributes.POSITION), nor = read(prim.attributes.NORMAL), index = read(prim.indices), n = pos.length / 3, turn = new Matrix3().getNormalMatrix(m), P = [], N = [];
  for (let i = 0; i < n; i++) { P.push(V(...pos.slice(i * 3, i * 3 + 3)).applyMatrix4(m)); N.push(V(...nor.slice(i * 3, i * 3 + 3)).applyMatrix3(turn).normalize()); }
  // Loose pieces: triangles that share a corner.
  const place = new Map(), id = P.map((p) => { const k = p.toArray().map((x) => Math.round(x * 2e4)).join(); if (!place.has(k)) place.set(k, place.size); return place.get(k); }), up = [...place.values()], find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < index.length; t += 3) for (let c = 1; c < 3; c++) up[find(id[index[t + c]])] = find(id[index[t]]);
  const pieces = new Map(); id.forEach((q, i) => { const r = find(q); pieces.set(r, [...(pieces.get(r) ?? []), i]); });
  if (!by.has(prim.material)) by.set(prim.material, { P: [], N: [], J: [], W: [], index: [] });
  const out = by.get(prim.material), first = out.P.length / 3, put = (i, p, w) => {
    const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, q) => s + q[1], 0); p.toArray(out.P, (first + i) * 3); N[i].toArray(out.N, (first + i) * 3);
    for (let k = 0; k < 4; k++) { out.J[(first + i) * 4 + k] = top[k] ? number.get(top[k][0]) : 0; out.W[(first + i) * 4 + k] = top[k] ? top[k][1] / sum : 0; }
  };
  for (const all of pieces.values()) {
    const lo = V(9, 9, 9), hi = V(-9, -9, -9); for (const i of all) { lo.min(P[i]); hi.max(P[i]); }
    const mid = lo.clone().add(hi).multiplyScalar(0.5), size = Math.max(...hi.clone().sub(lo).toArray()), s = mid.x >= 0 ? 1 : -1, side = s > 0 ? 'Left' : 'Right', m0 = V(Math.abs(mid.x), mid.y, mid.z), isArm = m0.x > 0.147 && mid.y > 0.44;
    const stiff = size < (m0.x > 0.1 && !isArm ? 0.115 : 0.075); // hardware moves as one; cloth and straps bend
    for (const i of all) {
      const p = P[i], q = V(p.x * s, p.y, p.z), ref = stiff ? m0 : q, back = (v) => v.setX(v.x * s);
      if (pack) put(i, p, { Backpack: 1 });
      else if (mid.y > 0.855) put(i, p, { Head: 1 });
      else if (mid.y > 0.81 && m0.x < 0.06) put(i, p, { Head: 1 });
      else if (isArm) { const move = stretchArm(ref).sub(ref); put(i, back(q.clone().add(move)), named(/Rubber/.test(json.materials[prim.material].name) && all.length > 1500 ? glove(q) : inArm(ref), side)); }
      else {
        const own = V(Math.abs(p.x), p.y, p.z), { w, a } = stiff ? body(m0, mid.x) : body(own, p.x), base = stiff ? m0 : own, move = stretchArm(base, a).sub(base).add(stretchLeg(base).sub(base)), sign = stiff ? s : p.x >= 0 ? 1 : -1;
        put(i, V(p.x + move.x * sign, p.y + move.y, p.z + move.z), stiff && mid.y > 0.64 && mid.z > 0.1 ? { Spine2: 1 } : w);
      }
    }
  }
  for (const i of index) out.index.push(first + i);
}
let seen = 0; const walk = (i, above) => { const d = json.nodes[i], m = above.clone().multiply(d.matrix ? new Matrix4().fromArray(d.matrix) : new Matrix4().compose(V(...(d.translation ?? [0, 0, 0])), new Quaternion(...(d.rotation ?? [0, 0, 0, 1])), V(...(d.scale ?? [1, 1, 1])))); if (d.mesh !== undefined) for (const p of json.meshes[d.mesh].primitives) part(p, m, seen++ >= 13); (d.children ?? []).forEach((c) => walk(c, m)); }; // the first 13 parts are the suit, the rest its backpack
json.scenes[json.scene ?? 0].nodes.forEach((i) => walk(i, new Matrix4()));

const views = [], accessors = [], data = []; let at = 0;
const put = (array, componentType, type, more = {}) => { const b = Buffer.from(array.buffer), k = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type], pad = Buffer.alloc((4 - (b.length % 4)) % 4); views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); data.push(b, pad); at += b.length + pad.length; return accessors.push({ bufferView: views.length - 1, componentType, count: array.length / k, type, ...more }) - 1; };
const primitives = [...by].map(([material, o]) => ({ material, attributes: { POSITION: put(new Float32Array(o.P), 5126, 'VEC3', { min: [0, 1, 2].map((c) => o.P.reduce((m, v, i) => (i % 3 === c ? Math.min(m, v) : m), 9)), max: [0, 1, 2].map((c) => o.P.reduce((m, v, i) => (i % 3 === c ? Math.max(m, v) : m), -9)) }), NORMAL: put(new Float32Array(o.N), 5126, 'VEC3'), JOINTS_0: put(new Uint8Array(o.J), 5121, 'VEC4'), WEIGHTS_0: put(new Float32Array(o.W), 5126, 'VEC4') }, indices: put(new Uint32Array(o.index), 5125, 'SCALAR') }));
const inverse = put(new Float32Array(bones.flatMap((b) => new Matrix4().makeTranslation(-b.at.x, -b.at.y, -b.at.z).toArray())), 5126, 'MAT4');
const nodes = bones.map((b, i) => { const children = bones.flatMap((c, k) => (c.above === i ? [k] : [])); return { name: b.name, translation: (b.above < 0 ? b.at : b.at.clone().sub(bones[b.above].at)).toArray(), ...(children.length ? { children } : {}) }; }); nodes.push({ name: 'Astronaut', mesh: 0, skin: 0 });
const result = { asset: { ...json.asset, generator: 'scripts/rig-jungle-jim.mjs' }, scene: 0, scenes: [{ nodes: [0, bones.length] }], nodes, meshes: [{ primitives }], skins: [{ joints: bones.map((_, i) => i), skeleton: 0, inverseBindMatrices: inverse }], materials: json.materials, extensionsUsed: json.extensionsUsed, accessors, bufferViews: views, buffers: [{ byteLength: at }] };
let text = Buffer.from(JSON.stringify(result)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const word = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
await mkdir(dirname(to), { recursive: true }); await writeFile(to, Buffer.concat([word(0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a), text, word(at, 0x004e4942), ...data]));
console.log(`${to}: ${bones.length} bones, ${((28 + text.length + at) / 1e6).toFixed(1)} MB`);
