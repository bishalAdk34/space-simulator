import { type BufferGeometry, Mesh, type MeshStandardMaterial, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** The invaders' craft: 22 m wide, its middle at the origin, y up. Made by `scripts/saucer.py`. */
export interface Saucer { shape: BufferGeometry; skin: Texture }

/** One shape and one picture, shared by every raider, the mothership and the craft over Titan. */
export async function loadSaucer(file = '/ships/saucer.glb'): Promise<Saucer> {
  let found: Mesh | undefined; (await new GLTFLoader().loadAsync(file)).scene.traverse((o) => { if (o instanceof Mesh) found ??= o; });
  const skin = (found?.material as MeshStandardMaterial | undefined)?.map; if (!found || !skin) throw new Error(`No craft in ${file}`);
  skin.anisotropy = 4; return { shape: found.geometry as BufferGeometry, skin };
}

/** Only what glows is green, so one picture holds both the hull and its lights. `glow` is 1 on a light. */
export const SKIN = /* glsl */ `uniform sampler2D uSkin; varying vec2 vSkin; float glowing(vec3 c) { return smoothstep(0.04, 0.22, c.g - max(c.r, c.b)); }`;
