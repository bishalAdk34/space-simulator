import { type BufferAttribute, type BufferGeometry, Color, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferAttribute, InstancedMesh, Mesh, type MeshStandardMaterial, NearestFilter, RGBAFormat, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clay, spin } from './clay';
import { BITE, type Walker } from './ground';

/** First row and number of rows of each clip in the table of poses. */
export type Clips = Record<'run' | 'aim' | 'air' | 'death', readonly [number, number]> & { bite?: readonly [number, number] };
/** Metres covered in one round of the run, and rounds of the aiming clip a second. */
export interface Beat { round: number; aims: number }
/** The invaders on foot, made by `scripts/intruder.py`, or their beasts, by `scripts/beast.py`: a shape, a picture, and a table of poses with a row for each moment. */
export interface Intruder { shape: BufferGeometry; skin: Texture; poses: Texture; clips: Clips; beat?: Beat }

export async function loadIntruder(file = '/crew/intruder.glb'): Promise<Intruder> {
  const g = await new GLTFLoader().loadAsync(file); let found: Mesh | undefined; g.scene.traverse((o) => { if (o instanceof Mesh) found ??= o; });
  const about = (g.parser.json as { meshes: { extras: { poses: number; bones: number; clips: Clips; round?: number; aims?: number } }[] }).meshes[0].extras, skin = (found?.material as MeshStandardMaterial | undefined)?.map; if (!found || !skin) throw new Error(`Nobody in ${file}`);
  const table = (await g.parser.getDependency('accessor', about.poses)) as BufferAttribute, wide = about.bones * 3, poses = new DataTexture(table.array as Float32Array, wide, table.count / wide, RGBAFormat, FloatType); poses.minFilter = poses.magFilter = NearestFilter; poses.needsUpdate = true;
  skin.anisotropy = 4; return { shape: found.geometry as BufferGeometry, skin, poses, clips: about.clips, beat: { round: about.round ?? MARCH.round, aims: about.aims ?? MARCH.aims } };
}

const MARCH: Beat = { round: 3.9, aims: 0.2 };
/** Rows a second in the clips that play once. */
const RATE = 15;
/** How one of them moves just now: on the run, or some way into another clip. */
export interface Gait { into: 'aim' | 'air' | 'death' | 'bite'; mix: number }
/** The rows to show, and how much of the second. */
export function pose(w: Pick<Walker, 'down' | 'y' | 'pace' | 'went' | 'own' | 'aim' | 'bite'>, was: Gait, dt: number, clock: number, clips: Clips, beat = MARCH): [number, number, number] {
  const want = w.down ? 'death' : w.y > 0.02 ? 'air' : clips.bite && w.bite !== undefined && w.bite < BITE.lasts ? 'bite' : w.pace < 1.2 || (w.aim && w.pace < 2) ? 'aim' : null;
  if (want && want !== was.into) { was.into = want; if (want !== 'aim') was.mix = Math.max(was.mix, want === 'air' ? 1 : 0.3); }
  was.mix = Math.max(0, Math.min(1, was.mix + (want ? dt : -dt) * (want === 'death' || want === 'bite' ? 9 : 5)));
  const row = ([from, n]: readonly [number, number], t: number) => from + Math.min(0.9999, t) * (n - 1), once = (c: readonly [number, number], t: number) => row(c, (t * RATE) / (c[1] - 1));
  return [row(clips.run, (w.went / beat.round) % 1), was.into === 'death' ? once(clips.death, w.down) : was.into === 'bite' ? once(clips.bite!, w.bite ?? BITE.lasts) : was.into === 'air' ? clips.air[0] : row(clips.aim, (clock * beat.aims + w.own) % 1), was.mix];
}

/** All of them in one piece of drawing. The graphics card bends each one by looking its pose up. */
export class Horde {
  readonly mesh: InstancedMesh;
  private readonly how: InstancedBufferAttribute; private readonly gaits = new WeakMap<Walker, Gait>(); private n = 0; private dt = 0; private clock = 0; private readonly tint = new Color();

  constructor(private readonly who: Intruder, private readonly most: number) {
    const m = clay(false, who.skin, who.poses); this.mesh = new InstancedMesh(who.shape, m, most); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.how = new InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(DynamicDrawUsage); who.shape.setAttribute('aPose', this.how); this.mesh.setColorAt(0, this.tint);
  }
  start(dt: number): void { this.n = 0; this.dt = dt; this.clock += dt; }
  add(w: Walker): void {
    if (this.n >= this.most) return; let g = this.gaits.get(w); if (!g) this.gaits.set(w, g = { into: w.y > 0 ? 'air' : 'aim', mix: 1 });
    const [a, b, mix] = pose(w, g, this.dt, this.clock, this.who.clips, this.who.beat), i = this.n++, size = 0.94 + ((w.own * 7.3) % 1) * 0.14, warm = (w.own * 3.7) % 1;
    this.how.setXYZ(i, a, b, mix); this.mesh.setMatrixAt(i, spin(w.x, w.y, w.z, 0, w.yaw, 0, size)); this.tint.setRGB(0.85 + warm * 0.5, 0.95 + warm * 0.1, 1.1 - warm * 0.25); if (w.hurt > 0) this.tint.lerp(new Color(5, 2.2, 1.4), w.hurt * 0.8); this.mesh.setColorAt(i, this.tint);
  }
  end(): void { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.how.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true; }
}
