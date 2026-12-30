/** The fighters that chase each other over Kraken Station, and whatever falls out of the sky. Metres in the station's axes. Knows nothing of pictures or sound. */
export interface Point { x: number; y: number; z: number }
/** One duel: two fighters on the same winding path, one on the other's tail. */
export interface Duel { seed: number; t: number; /** Seconds since one of the two was lost, or -1. */ gone: number; /** The one in front is lost by itself at this time. */ until: number; /** The raider is the one chased. */ prey: boolean; lost: 'front' | 'back'; /** Seconds until another takes the place of the one that was lost. */ pause: number }
/** A craft going down in flames. */
export interface Wreck extends Point { vx: number; vz: number; vy: number; age: number; foe: boolean; size: number }

/** How far behind the chaser is, seconds. */
export const TAIL = 0.95;
/** That long after a loss of its own, and after one brought down from the ground. */
const AGAIN = 7, SHOT = 28, SINK = 5;

export const path = (seed: number, t: number): Point => ({ x: Math.sin(t * 0.21 + seed) * 150 + Math.sin(t * 0.47 + seed * 2) * 45, y: 62 + seed * 1.2 + Math.sin(t * 0.33 + seed * 3) * 26, z: Math.cos(t * 0.24 + seed * 1.3) * 150 - 40 + Math.sin(t * 0.53) * 35 });

export class Sky {
  readonly duels: Duel[] = Array.from({ length: 5 }, (_, i) => ({ seed: i * 7.7 + 1, t: i * 9, gone: -1, until: 12 + i * 5, prey: i % 3 !== 1, lost: 'front', pause: AGAIN }));
  wrecks: Wreck[] = [];
  constructor(private readonly rnd: () => number = Math.random) {}

  /** Where the raider of a duel is, or null while there is none. */
  raider(d: Duel): Point | null { return d.gone >= 0 && (d.lost === 'front') === d.prey ? null : path(d.seed, d.prey ? d.t : d.t - TAIL); }

  /** Moves everything on. Calls `boom` for each explosion. */
  update(dt: number, boom: (at: Point, size: number) => void): void {
    for (const d of this.duels) {
      d.t += dt;
      if (d.gone < 0 && d.t > d.until) boom(this.lose(d, 'front'), 16);
      else if (d.gone >= 0 && (d.gone += dt) > d.pause) { d.gone = -1; d.until = d.t + 14 + this.rnd() * 16; d.prey = this.rnd() < 0.65; }
    }
    this.wrecks = this.wrecks.filter((w) => { w.age += dt; w.vy -= SINK * dt; w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt; if (w.y > 1) return true; boom({ x: w.x, y: 1, z: w.z }, 11); return false; });
  }
  /** One of the two is lost and falls. Returns where it was. */
  private lose(d: Duel, lost: Duel['lost']): Point {
    const t = lost === 'front' ? d.t : d.t - TAIL, at = path(d.seed, t), on = path(d.seed, t + 0.1); d.gone = 0; d.pause = AGAIN; d.lost = lost;
    this.wrecks.push({ ...at, vx: (on.x - at.x) * 6, vy: 0, vz: (on.z - at.z) * 6, age: 0, foe: (lost === 'front') === d.prey, size: 0.75 }); return at;
  }
  /** Somebody on the ground has hit the raider. */
  down(d: Duel): Point | null { if (!this.raider(d)) return null; const at = this.lose(d, d.prey ? 'front' : 'back'); d.pause = SHOT; return at; }
}
