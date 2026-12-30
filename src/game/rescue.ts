import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';

/** Someone is down on the Moon with little air left. Knows nothing of pictures or sound. */
export const NAME = 'Mira';
/** Seconds of air at the start. It runs in the player's own time, whatever the game's clock does. */
export const AIR = 300;
/** How far they can walk to the ship, how close a landing throws dust and stones at them, and where the autopilot sets down, metres. */
export const WALK = 400, BLAST = 25, BESIDE = 45;
/** Metres a second, in long low bounds; and how close to the ship's middle they climb in. */
export const PACE = 2.4, HATCH = 3;
/** Air lost to a landing too close by, as a share of all of it. */
const SCARE = 0.1;
/** What gold takes: air left on boarding, and health on coming home. */
export const GOLD = { air: 0.3, health: 0.7 };

export type Medal = 'gold' | 'silver';
export type Stage = 'fly' | 'search' | 'walk' | 'home' | 'saved' | 'failed';
export type RescueEvent = 'near' | 'half' | 'low' | 'faint' | 'seen' | 'far' | 'blast' | 'left' | 'aboard' | 'hurt' | 'saved' | /** Out of air. */ 'silent' | /** Died of the injuries on the way. */ 'died' | 'lost';
export interface Around { /** Close enough to the Moon to land. */ moon: boolean; /** In orbit round the Earth, drive off. */ earth: boolean; /** Standing on the Moon. */ landed: boolean; /** Over the ground from the ship to the survivor, metres. */ gap: number; /** Share of the hull lost since last time. */ blow: number; /** The ship is gone. */ lost: boolean }

export class Rescue {
  stage: Stage = 'fly';
  /** Shares of 1. */ air = 1; health = 1;
  /** Air left on boarding. */ spare = 0;
  readonly events: RescueEvent[] = [];
  private touched = false;

  get over(): boolean { return this.stage === 'saved' || this.stage === 'failed'; }
  /** Seconds of air left. */
  get seconds(): number { return this.air * AIR; }
  get medal(): Medal | null { return this.stage !== 'saved' ? null : this.spare >= GOLD.air && this.health >= GOLD.health ? 'gold' : 'silver'; }

  /** Picks the mission up again in orbit round the Moon. There is always enough air left to have a chance. */
  static again(from: { air: number; aboard: boolean; spare: number }): Rescue {
    const r = new Rescue(); r.stage = from.aboard ? 'home' : 'search'; r.air = Math.max(0.5, from.air); r.spare = from.spare; return r;
  }

  update(dt: number, a: Around): void {
    if (this.over) return;
    if (a.lost) { this.end('lost'); return; }
    if (this.stage === 'home') {
      if (a.blow > 0.005) { this.health = Math.max(0, this.health - a.blow); if (!this.health) { this.end('died'); return; } this.events.push('hurt'); }
      if (a.earth) { this.stage = 'saved'; this.events.push('saved'); }
      return;
    }
    if (this.stage === 'fly' && a.moon) { this.stage = 'search'; this.events.push('near'); }
    this.breathe(dt / AIR);
    const down = a.landed && !this.touched; this.touched = a.landed;
    if (down && this.stage === 'search') {
      if (a.gap > WALK) this.events.push('far');
      else { this.stage = 'walk'; if (a.gap < BLAST) { this.events.push('blast'); this.breathe(SCARE); } else this.events.push('seen'); }
    }
    if (this.air <= 0) { this.end('silent'); return; }
    if (this.stage !== 'walk') return;
    if (!a.landed) { this.stage = 'search'; this.events.push('left'); }
    else if (a.gap <= HATCH + 0.1) { this.stage = 'home'; this.spare = this.air; this.events.push('aboard'); }
  }
  private breathe(share: number): void {
    const was = this.air; this.air = Math.max(0, was - share);
    for (const [at, e] of [[0.5, 'half'], [0.25, 'low'], [0.1, 'faint']] as const) if (was > at && this.air <= at) this.events.push(e);
  }
  private end(why: 'lost' | 'silent' | 'died'): void { this.stage = 'failed'; this.events.push(why); }
}

/** Places for the wreck, spread round the whole Moon so that one of them always has good light: name, latitude north, longitude east. */
export const PLACES: readonly [string, number, number][] = [
  ['Mare Crisium', 17, 59.1], ['Mare Serenitatis', 28, 17.5], ['Mare Imbrium', 32.8, -15.6], ['Oceanus Procellarum', 18.4, -57.4], ['Mare Orientale', -19.4, -92.8],
  ['Hertzsprung', 2.6, -129.2], ['Korolev', -4, -157.4], ['Mare Ingenii', -33.7, 163.5], ['Mare Moscoviense', 27.3, 147.9], ['Mare Smythii', 1.3, 87.5],
];
/** Height of the Sun that shows the ground best: high enough to see by, low enough for shadows. */
const SUN_HIGH = 0.65;
/** The place with the best light. `sun` is the way to the Sun in the Moon's own axes. */
export function lit(sun: V3): { name: string; at: V3 } {
  const r = Math.PI / 180, all = PLACES.map(([name, lat, lon]) => { const at: V3 = [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)]; return { name, at, off: Math.abs(Math.PI / 2 - angle(at, sun) - SUN_HIGH) }; });
  const { name, at } = all.reduce((a, b) => (b.off < a.off ? b : a)); return { name, at };
}
/** A step over the ground towards another place, never past it. Directions from the centre; metres, and the radius in km. */
export function step(from: V3, to: V3, metres: number, R: number): V3 {
  const left = angle(from, to), go = metres / 1000 / R; if (go >= left) return to;
  return along(from, sub(to, from), go);
}
/** The place so many metres off, on the side `way` points to. */
export const beside = (from: V3, way: V3, metres: number, R: number): V3 => along(from, way, metres / 1000 / R);
function along(from: V3, way: V3, turn: number): V3 {
  let side = sub(way, mul(from, dot(way, from))); if (len(side) < 1e-15) side = cross(from, Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  return unit(add(mul(from, Math.cos(turn)), mul(unit(side), Math.sin(turn))));
}

/** What comes over the radio. */
export const RADIO: Record<Exclude<RescueEvent, 'lost' | 'saved' | 'silent' | 'died'> | 'call', string> = {
  call: 'Mayday, mayday. This is Mira, off the survey ship Halden. We broke up over the Moon and I am down near PLACE. My suit has five minutes of air. Please hurry.',
  near: 'I can see a light moving up there. Is that you? My strobe is on.',
  half: 'Half my air is gone. I am sitting still and breathing slowly.',
  low: 'It is getting hard… to breathe. Are you close?',
  faint: 'Can’t… see well. Please…',
  seen: 'I see you! I’m coming over. Stay where you are.',
  far: 'I saw you come down, but that is too far for me to walk.',
  blast: 'Stones everywhere! My suit is leaking… I’m coming.',
  left: 'Wait! Don’t leave without me!',
  aboard: 'I’m in. I’m in. Thank you. I think my ribs are broken, so fly gently.',
  hurt: 'Ah! Careful, that hurt.',
};
