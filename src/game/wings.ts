import { Group, Quaternion, Vector3 } from 'three';
import { CRAFT, craft } from '../data/ships';
import { Exterior } from '../ship/exterior';
import { loadModel } from '../ship/model';
import type { Raid } from './raid';

/** The ships that fly along, drawn in metres in the player's own axes. */
export class Wingmen {
  readonly group = new Group();
  private ships: Exterior[] = [];
  private readonly wears: (string | null)[] = [];

  /** Gets ships ready for `n` wingmen, of other makes than the player's first. A model that is missing leaves the plain hull. */
  async load(n: number, flown: string): Promise<void> {
    const kinds = [...CRAFT.filter((c) => c.id !== flown), craft(flown)];
    while (this.ships.length < n) { const e = new Exterior(); e.group.visible = false; e.group.traverse((o) => { o.castShadow = false; }); this.ships.push(e); this.wears.push(null); this.group.add(e.group); }
    await Promise.all(this.ships.slice(0, n).map(async (e, i) => {
      const c = kinds[i % kinds.length]; if (this.wears[i] === c.id) return; this.wears[i] = c.id;
      const m = await loadModel(c).catch((err: unknown) => { console.warn(`No model for ${c.name}`, err); return null; });
      if (this.wears[i] !== c.id) return; // another was asked for meanwhile
      m?.group.traverse((o) => { o.castShadow = false; }); e.wear(m); if (!m) this.wears[i] = null;
    }));
  }

  /** `lean` is how far the view is tipped with the ship, where it is. `power` turns light into screen brightness. */
  update(r: Raid, lean: Quaternion | null, power: number): void {
    if (lean) this.group.quaternion.copy(lean).invert(); else this.group.quaternion.identity();
    this.ships.forEach((e, i) => {
      const w = r.wings[i], g = e.group; g.visible = !!w && !w.away; if (!w || w.away) return;
      const a = w.aim, turn = (v: number) => Math.max(-0.3, Math.min(0.3, v)), yaw = a ? turn(-Math.atan2(a.x - w.x, w.z - a.z)) : 0, pitch = a ? turn(Math.atan2(a.y - w.y, w.z - a.z)) : 0;
      g.position.set(w.x - r.x, w.y - r.y, w.z);
      g.quaternion.slerp(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), w.roll)), 0.12);
      e.animate(0, [0, 0, 0], 0, power, Math.max(0.5, r.power));
      e.shoot(w.shot.age, new Vector3(w.shot.side * r.gun[0], r.gun[1], r.gun[2]), w.shot.count);
    });
  }
}
