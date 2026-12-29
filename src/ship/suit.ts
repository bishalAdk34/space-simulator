import { Bone, BufferAttribute, type BufferGeometry, Color, DataTexture, Group, LatheGeometry, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, Quaternion, RepeatWrapping, RGBAFormat, Skeleton, SkinnedMesh, SphereGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { P3 } from './build';
import { random, shown } from './material';

const SUIT = 0xb5531f, TRIM = 0x3a3c3e, GLOVE = 0x4a4c4d, PALM = 0x1d1e1f, SHELL = 0xb9b7ae, VISOR = 0x14100a, METAL = 0x85837d, BOOT = 0x232322, PATCH = 0x27405e;

/** Coarse woven cloth with soft creases. */
function cloth(): DataTexture {
  const N = 128, d = new Uint8Array(N * N * 4), r = random(9), w = Array.from({ length: 9 }, () => [Math.floor(r() * 4), Math.floor(r() * 4) + 1, r() * 6.283, 0.5 + r()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; for (const [a, b, c, k] of w) v += k * Math.sin(((a * x + b * y) / N) * 6.2832 + c); const t = (Math.sin((x / N) * 6.2832 * 32) * Math.sin((y / N) * 6.2832 * 32) * 0.12 + v * 0.08 + 0.5) * 255; d.set([t, t, t, 255], (y * N + x) * 4); }
  const t = new DataTexture(d, N, N, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = 1006; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/**
 * An astronaut in a pressure suit, made in code: it flies the ship until a model file takes the seat.
 * Stands with arms out, facing +z, with bones named as Mixamo names them, so it goes through the same door as any model.
 */
export function suit(): Group {
  const bones: Bone[] = [], where: Vector3[] = [], index = new Map<string, number>();
  const bone = (name: string, at: P3, above?: string) => {
    const b = new Bone(), p = new Vector3(...at); b.name = `mixamorig${name}`; if (above) { const i = index.get(above)!; bones[i].add(b); b.position.copy(p).sub(where[i]); } else b.position.copy(p);
    index.set(name, bones.length); bones.push(b); where.push(p);
  };
  bone('Hips', [0, 1, 0]); bone('Spine', [0, 1.1, 0], 'Hips'); bone('Spine1', [0, 1.22, 0], 'Spine'); bone('Spine2', [0, 1.34, 0], 'Spine1'); bone('Neck', [0, 1.5, 0], 'Spine2'); bone('Head', [0, 1.58, 0], 'Neck');
  const JOINTS: [string, number, number, number, number, number][] = [['Index', 0.832, 0.031, 0.042, 0.026, 0.0098], ['Middle', 0.836, 0.01, 0.045, 0.029, 0.0102], ['Ring', 0.832, -0.011, 0.042, 0.027, 0.0098], ['Pinky', 0.824, -0.031, 0.034, 0.021, 0.0088]];
  for (const [n, s] of [['Left', 1], ['Right', -1]] as const) {
    bone(`${n}Shoulder`, [0.05 * s, 1.44, 0], 'Spine2'); bone(`${n}Arm`, [0.19 * s, 1.43, 0], `${n}Shoulder`); bone(`${n}ForeArm`, [0.48 * s, 1.43, 0], `${n}Arm`); bone(`${n}Hand`, [0.745 * s, 1.43, 0], `${n}ForeArm`);
    bone(`${n}HandThumb1`, [0.77 * s, 1.422, 0.028], `${n}Hand`); bone(`${n}HandThumb2`, [0.8 * s, 1.415, 0.056], `${n}HandThumb1`); bone(`${n}HandThumb3`, [0.825 * s, 1.413, 0.07], `${n}HandThumb2`);
    for (const [f, x, z, a, b] of JOINTS) { bone(`${n}Hand${f}1`, [x * s, 1.43, z], `${n}Hand`); bone(`${n}Hand${f}2`, [(x + a) * s, 1.43, z], `${n}Hand${f}1`); bone(`${n}Hand${f}3`, [(x + a + b) * s, 1.43, z], `${n}Hand${f}2`); }
    bone(`${n}UpLeg`, [0.1 * s, 0.95, 0], 'Hips'); bone(`${n}Leg`, [0.11 * s, 0.52, 0], `${n}UpLeg`); bone(`${n}Foot`, [0.11 * s, 0.1, 0], `${n}Leg`); bone(`${n}ToeBase`, [0.11 * s, 0.035, 0.13], `${n}Foot`);
  }

  const soft: BufferGeometry[] = [], hard: BufferGeometry[] = [];
  /** Adds a piece that follows a chain of bones, bending smoothly over `blend` metres at each joint. */
  const add = (to: BufferGeometry[], g: BufferGeometry, colour: number | ((p: Vector3) => number), chain: string[], blend = 0.05) => {
    const n = g.attributes.position.count, pos = g.attributes.position as BufferAttribute, col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), v = new Vector3(), c = new Color(), ids = chain.map((q) => index.get(q)!);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i); c.set(typeof colour === 'number' ? colour : colour(v)).toArray(col, i * 3); let k = 0, t = 0;
      for (let j = 1; j < ids.length; j++) { const A = where[ids[j - 1]], B = where[ids[j]], d = B.clone().sub(A).normalize(), x = v.clone().sub(B).dot(d) / blend + 0.5; if (x > 0) { k = j; t = Math.min(1, x); t = t * t * (3 - 2 * t); } }
      si.set(k ? [ids[k - 1], ids[k], 0, 0] : [ids[0], 0, 0, 0], i * 4); sw.set(k ? [1 - t, t, 0, 0] : [1, 0, 0, 0], i * 4);
    }
    g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('skinIndex', new BufferAttribute(si, 4)); g.setAttribute('skinWeight', new BufferAttribute(sw, 4)); to.push(g);
  };
  /** Round shape along a line: [distance, radius] pairs, with `flat` squeezing it one way. Creases gather near the given distances. */
  const tube = (a: P3, b: P3, shape: [number, number][], sides = 20, flat = 1, creases: number[] = [], deep = 0.0035) => {
    const A = new Vector3(...a), d = new Vector3(...b).sub(A).normalize(), pts: Vector2[] = [], L = shape[shape.length - 1][0], first = shape[0][0], n = Math.max(shape.length, Math.ceil((L - first) / (creases.length ? 0.006 : 0.012)));
    for (let i = 0; i <= n; i++) { const y = first + ((L - first) * i) / n; let k = 0; while (k < shape.length - 2 && y > shape[k + 1][0]) k++; const t = (y - shape[k][0]) / (shape[k + 1][0] - shape[k][0] || 1), e = t * t * (3 - 2 * t); let r = shape[k][1] + (shape[k + 1][1] - shape[k][1]) * e; for (const c of creases) r += deep * Math.sin((y - c) * 300) * Math.exp(-(((y - c) / 0.05) ** 2)); pts.push(new Vector2(Math.max(r, 0.0001), y)); }
    const g = new LatheGeometry(pts, sides), uv = g.attributes.uv as BufferAttribute, r = Math.max(...shape.map((q) => q[1])); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r * 50)), uv.getY(i) * (L - first) * 8);
    g.scale(1, 1, flat); g.applyMatrix4(new Matrix4().compose(A, new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d), new Vector3(1, 1, 1))); return g;
  };
  const ball = (at: P3, r: P3, a = 18, b = 12) => new SphereGeometry(1, a, b).scale(...r).translate(...at);

  // Body, with the harness and the box that air and radio plug into.
  add(soft, tube([0, 0.87, 0], [0, 2, 0], [[0, 0.03], [0.03, 0.14], [0.13, 0.172], [0.3, 0.158], [0.46, 0.186], [0.56, 0.17], [0.62, 0.11], [0.65, 0.08]], 32, 0.74, [0.2, 0.32], 0.004), SUIT, ['Hips', 'Spine', 'Spine1', 'Spine2'], 0.1);
  for (const s of [1, -1]) {
    const strap = (pts: P3[]) => pts.slice(1).forEach((q, i) => add(soft, tube(pts[i], q, [[0, 0.0001], [0.001, 0.021], [new Vector3(...q).distanceTo(new Vector3(...pts[i])) + 0.012, 0.021]], 8, 0.3), TRIM, ['Hips', 'Spine', 'Spine1', 'Spine2'], 0.1));
    strap([[0.03 * s, 1.12, 0.128], [0.07 * s, 1.24, 0.137], [0.095 * s, 1.36, 0.142], [0.1 * s, 1.45, 0.115], [0.095 * s, 1.49, 0.05], [0.09 * s, 1.47, -0.07]]);
    add(hard, ball([0.115 * s, 1.27, 0.128], [0.024, 0.024, 0.014]), METAL, ['Spine1', 'Spine2'], 0.05); add(soft, ball([0.1 * s, 1.385, 0.137], [0.036, 0.024, 0.008]), s > 0 ? PATCH : SHELL, ['Spine2']);
  }
  add(hard, ball([0, 1.13, 0.132], [0.032, 0.032, 0.013]), METAL, ['Spine', 'Spine1'], 0.05);
  // Neck ring, helmet, visor.
  add(hard, tube([0, 1.475, 0], [0, 2, 0], [[0, 0.1], [0.006, 0.122], [0.03, 0.124], [0.036, 0.105]], 32), METAL, ['Neck']);
  add(hard, ball([0, 1.665, 0], [0.142, 0.165, 0.158], 36, 26), SHELL, ['Head']); add(hard, ball([0, 1.665, 0.026], [0.124, 0.108, 0.145], 32, 20), VISOR, ['Head']);
  for (const s of [1, -1]) add(hard, ball([0.138 * s, 1.67, 0.01], [0.018, 0.034, 0.034]), TRIM, ['Head']);

  for (const [n, s] of [['Left', 1], ['Right', -1]] as const) {
    const y = 1.43, arm = [`${n}Shoulder`, `${n}Arm`, `${n}ForeArm`, `${n}Hand`], leg = ['Hips', `${n}UpLeg`, `${n}Leg`, `${n}Foot`];
    add(soft, tube([0.1 * s, y, 0], [s, y, 0], [[0, 0.075], [0.07, 0.086], [0.14, 0.07], [0.3, 0.056], [0.38, 0.055], [0.46, 0.054], [0.59, 0.042], [0.615, 0.04]], 22, 1, [0.09, 0.38, 0.54]), SUIT, arm, 0.08);
    add(hard, tube([0.7 * s, y, 0], [s, y, 0], [[0, 0.038], [0.003, 0.045], [0.019, 0.045], [0.022, 0.036]], 28), METAL, [`${n}ForeArm`]);
    // Glove: a cuff, a padded palm, and fingers with dark rubber tips.
    add(soft, tube([0.715 * s, y, 0], [s, y, 0], [[0, 0.036], [0.03, 0.033], [0.05, 0.034]], 20, 1), GLOVE, [`${n}ForeArm`, `${n}Hand`], 0.03);
    add(soft, ball([0.79 * s, y, 0], [0.056, 0.0185, 0.047], 22, 14), (p) => (p.y < y - 0.004 ? PALM : GLOVE), [`${n}Hand`]); add(soft, ball([0.785 * s, y + 0.012, 0], [0.036, 0.012, 0.034], 16, 10), TRIM, [`${n}Hand`]);
    add(soft, ball([0.782 * s, y - 0.008, 0.026], [0.03, 0.015, 0.02], 14, 10), PALM, [`${n}Hand`, `${n}HandThumb1`], 0.03);
    for (const [f, x, z, a, b, r] of JOINTS) { const L = a + b + 0.03, x0 = x - 0.012; add(soft, tube([x0 * s, y, z], [s * 2, y, z], [[0, r * 0.9], [0.012, r * 1.12], [0.03, r], [a + 0.012, r * 1.08], [a + 0.026, r * 0.96], [L, r * 0.92], [L + r * 0.7, r * 0.62], [L + r, 0.0001]], 12), (p) => (Math.abs(p.x) > x + a + b * 0.8 || p.y < y - r * 0.55 ? PALM : GLOVE), [`${n}Hand`, `${n}Hand${f}1`, `${n}Hand${f}2`, `${n}Hand${f}3`], 0.012); }
    const T = [0.768 * s, 1.422, 0.026] as P3; add(soft, tube(T, [0.8 * s, 1.415, 0.056], [[0, 0.012], [0.02, 0.0135], [0.044, 0.0118], [0.07, 0.0115], [0.08, 0.008], [0.085, 0.0001]], 12), GLOVE, [`${n}Hand`, `${n}HandThumb1`, `${n}HandThumb2`, `${n}HandThumb3`], 0.012);
    // Leg with a pocket, and a boot.
    add(soft, tube([0.1 * s, 1.0, 0], [0.11 * s, 0, 0], [[0, 0.06], [0.05, 0.095], [0.2, 0.086], [0.42, 0.066], [0.48, 0.064], [0.6, 0.063], [0.84, 0.05]], 24, 1, [0.08, 0.48, 0.78], 0.0045), SUIT, leg, 0.11);
    add(soft, ball([0.165 * s, 0.76, 0.03], [0.028, 0.075, 0.05]), SUIT, [`${n}UpLeg`]);
    add(hard, tube([0.11 * s, 0.24, 0], [0.11 * s, 0, 0], [[0, 0.055], [0.01, 0.06], [0.1, 0.052], [0.16, 0.05], [0.2, 0.045]], 20), BOOT, [`${n}Leg`, `${n}Foot`], 0.05);
    add(hard, ball([0.11 * s, 0.048, 0.055], [0.047, 0.045, 0.125], 20, 14), BOOT, [`${n}Foot`, `${n}ToeBase`], 0.05);
  }

  const group = new Group(); group.add(bones[0]); group.updateMatrixWorld(true); const skeleton = new Skeleton(bones); // records the first pose, so the bones must be in place
  const mesh = (all: BufferGeometry[], m: MeshStandardMaterial) => { const k = new SkinnedMesh(mergeGeometries(all), shown(m)); k.frustumCulled = false; k.castShadow = k.receiveShadow = true; group.add(k); k.bind(skeleton, new Matrix4()); };
  mesh(soft, new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, bumpMap: cloth(), bumpScale: 1.6 })); mesh(hard, new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.15 }));
  return group;
}
