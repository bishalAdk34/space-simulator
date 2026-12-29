import { Box3, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, type Object3D, OrthographicCamera, Quaternion, Scene, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';

/** Middle of any ship, metres in its own axes, and half the width of the picture: see ship/model.ts for how large ships are. */
export const MIDDLE = new Vector3(0, 0, 1.6);
export const HALF = 5.8;
const CASTS = 5; // layer

const solid = (o: Object3D): o is Mesh => o instanceof Mesh && o.castShadow;

/** How far the ship reaches below the pilot's eyes, metres. */
export function belly(ship: Object3D): number {
  const box = new Box3(), shown = (o: Object3D | null): boolean => !o || o === ship || (o.visible && shown(o.parent));
  ship.updateMatrixWorld(true);
  const back = ship.matrixWorld.clone().invert();
  ship.traverse((o) => { if (solid(o) && shown(o)) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld).applyMatrix4(back)); } });
  return box.isEmpty() ? 4 : -box.min.y;
}

/** The outline of the ship as the Sun sees it, to lay on the ground as a shadow. */
export class Silhouette {
  readonly target = new WebGLRenderTarget(512, 512, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  private readonly camera = new OrthographicCamera(-HALF, HALF, HALF, -HALF, 0, 60);
  private readonly scene = new Scene();
  private readonly last = new Vector3();
  private age = 0;

  constructor() { this.camera.layers.set(CASTS); this.scene.overrideMaterial = new MeshBasicMaterial({ side: 2, depthTest: false, depthWrite: false }); }

  /** `sun` is the way to the Sun in the ship's axes. Leaves `camera` with the picture's right and up. */
  draw(r: WebGLRenderer, ship: Object3D, sun: Vector3): Quaternion {
    if (this.last.distanceToSquared(sun) < 1e-7 && ++this.age < 30) return this.camera.quaternion;
    this.last.copy(sun); this.age = 0;
    const c = this.camera; c.up.set(0, Math.abs(sun.y) > 0.9 ? 0 : 1, Math.abs(sun.y) > 0.9 ? 1 : 0); c.position.copy(MIDDLE).addScaledVector(sun, 30); c.lookAt(MIDDLE);
    ship.traverse((o) => { if (solid(o)) o.layers.enable(CASTS); });
    const was = ship.visible; ship.visible = true; this.scene.children = [ship]; // lent, not moved: it still belongs to its own scene
    const shadows = r.shadowMap.needsUpdate; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(this.target); r.setClearColor(0, 0); r.clear(); r.render(this.scene, c); r.setClearColor(0, 1);
    this.scene.children = []; ship.visible = was; r.shadowMap.needsUpdate = shadows;
    return c.quaternion;
  }
}
