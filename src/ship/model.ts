import { AnimationMixer, Box3, type BufferAttribute, type BufferGeometry, Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Craft } from '../data/ships';
import { shown } from './material';

/** Longest side of any ship, metres, and the point its middle sits on: the same as the first ship, so every camera fits. */
const SIZE = 7.4, MIDDLE = new Vector3(0, 0, 1.6);

/** One ordinary material that writes finished screen colours. There is no mirror image to reflect, so bare metal is held back. */
export function plain(from: MeshStandardMaterial): MeshStandardMaterial {
  const glass = from.transparent, m = new MeshStandardMaterial({
    name: from.name, color: from.color, map: from.map, normalMap: from.normalMap, normalScale: from.normalScale, roughnessMap: from.roughnessMap, metalnessMap: from.metalnessMap, aoMap: from.aoMap,
    emissive: from.emissive, emissiveMap: from.emissiveMap, emissiveIntensity: Math.min(1.5, from.emissiveIntensity), roughness: from.roughness, metalness: from.metalness * 0.4, side: from.side,
  });
  if (glass) { m.roughness = 0.15; m.metalness = 0; }
  for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]) if (t) t.anisotropy = 4;
  return shown(m);
}

/** All parts of a model that share a material, as one piece each. Parts folded away to nothing are left out. */
function join(root: Object3D): Mesh[] {
  const by = new Map<MeshStandardMaterial, BufferGeometry[]>(), size = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof Mesh) || size.setFromMatrixScale(o.matrixWorld).length() < 1e-4 || !o.visible) return;
    const from = o.geometry as BufferGeometry, g = from.clone(), m = o.material as MeshStandardMaterial;
    for (const k of Object.keys(g.attributes)) { if (/^(position|normal|uv\d?)$/.test(k)) g.setAttribute(k, (from.attributes[k] as BufferAttribute).clone()); else g.deleteAttribute(k); }
    g.applyMatrix4(o.matrixWorld);
    // A mirrored part comes out inside out: turn its triangles round.
    if (o.matrixWorld.determinant() < 0 && g.index) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 2]; a[i + 2] = t; } }
    by.set(m, [...(by.get(m) ?? []), g]);
  });
  return [...by].map(([m, all]) => { const mesh = new Mesh(all.length > 1 ? mergeGeometries(all) : all[0], plain(m)); mesh.castShadow = mesh.receiveShadow = true; return mesh; });
}

export interface Model { group: Group; /** Mouth and radius of each nozzle, ship axes, metres. */ nozzles: { at: Vector3; r: number }[]; flame: Vector3 }

/** True if the file is there. Some ships cannot be handed out with the code. */
export async function present(c: Craft): Promise<boolean> {
  if (!c.file) return true;
  const r = await fetch(c.file, { method: 'HEAD' }).catch(() => null); return !!r?.ok && !(r.headers.get('content-type') ?? '').includes('html');
}

export async function loadModel(c: Craft): Promise<Model> {
  const file = await new GLTFLoader().loadAsync(c.file!);
  if (c.pose !== undefined && file.animations[0]) { const mix = new AnimationMixer(file.scene); mix.clipAction(file.animations[0]).play(); mix.setTime(c.pose); }
  const turned = new Group(), group = new Group(); turned.add(...join(file.scene)); if (c.about) turned.rotation.y = Math.PI;
  group.add(turned); group.updateMatrixWorld(true);
  const box = new Box3().setFromObject(group), s = box.getSize(new Vector3()), k = SIZE / Math.max(s.x, s.z), middle = box.getCenter(new Vector3());
  group.scale.setScalar(k); group.position.copy(MIDDLE).addScaledVector(middle, -k); group.updateMatrixWorld(true);
  return { group, nozzles: c.nozzles.map(([x, y, z, r]) => ({ at: turned.localToWorld(new Vector3(x, y, z)), r: r * k })), flame: new Vector3(...(c.flame ?? [0.55, 0.72, 1])) };
}

export function drop(m: Model): void {
  m.group.traverse((o) => { if (!(o instanceof Mesh)) return; o.geometry.dispose(); const a = o.material as MeshStandardMaterial; for (const t of [a.map, a.normalMap, a.roughnessMap, a.metalnessMap, a.aoMap, a.emissiveMap]) t?.dispose(); a.dispose(); });
}
