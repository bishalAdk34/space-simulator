import type { Level } from './raid';
import type { Medal } from './rescue';

/** Invaders have cut off the outer stations. One ship carries medicine through to them, stop by stop. Knows nothing of pictures or sound. */
export interface Wave { /** Saucers that keep their distance and shoot. */ raiders: number; /** Small fast fighters that also dive at the ship. */ darts?: number; /** Heavy ships that fire whole rows of shots. */ guns?: number; mother?: boolean }
export interface Leg { to: string; station: string; waves: readonly Wave[] }
/** The way out from Earth. Each trip is harder than the last. */
export const LEGS: readonly Leg[] = [
  { to: 'mars', station: 'Mars Relay', waves: [{ raiders: 2 }, { raiders: 2, darts: 1 }] },
  { to: 'jupiter', station: 'Jupiter Station', waves: [{ raiders: 3 }, { raiders: 0, darts: 3 }, { raiders: 2, guns: 1 }] },
  { to: 'saturn', station: 'Saturn Harbour', waves: [{ raiders: 2, darts: 2 }, { raiders: 0, darts: 2, guns: 1 }, { raiders: 4, guns: 1 }] },
  { to: 'neptune', station: 'Neptune Outpost', waves: [{ raiders: 0, darts: 4 }, { raiders: 3, guns: 1 }, { raiders: 0, darts: 2, guns: 2 }, { raiders: 2, mother: true }] },
];
export const WAVES = LEGS.reduce((n, l) => n + l.waves.length, 0);
/** More of them come at the higher levels. */
export const wave = (w: Wave, level: Level): Required<Wave> => ({ raiders: w.raiders + (w.raiders && level !== 'easy' ? 1 : 0), darts: (w.darts ?? 0) + (w.darts && level === 'hard' ? 1 : 0), guns: w.guns ?? 0, mother: !!w.mother });
/** Seconds of open space before they strike, before the first wave, between waves, and after the last. */
export const LULL = { quiet: 3, first: 3, next: 4, last: 2 };
/** What gold takes: hits on the whole way, and never losing the ship. */
export const GOLD = { hits: { easy: 8, normal: 14, hard: 22 } as Record<Level, number> };

export type Stage = 'fly' | 'fight' | 'clear' | 'won' | 'failed';
export type RunEvent = 'ambush' | 'wave' | 'mother' | 'beaten' | 'clear' | 'port' | 'won' | 'lost';
export interface Around { /** On the drive, far from any world. */ deep: boolean; /** In orbit at the next stop, drive off. */ there: boolean; /** Invaders still flying. */ left: number; /** The ship is gone. */ lost: boolean }
export interface Kept { leg: number; hits: number; kills: number; losses: number }

export class Blockade {
  stage: Stage = 'fly';
  /** Stops reached so far. */ leg = 0;
  /** Waves sent on this trip. */ sent = 0;
  hits = 0; kills = 0; /** Ships lost on the way. */ losses = 0;
  readonly events: RunEvent[] = [];
  private wait = LULL.quiet; private on = false;

  constructor(readonly level: Level) {}
  /** Sets off again from the last stop reached. */
  static again(level: Level, k: Kept): Blockade { return Object.assign(new Blockade(level), { leg: k.leg, hits: k.hits, kills: k.kills, losses: k.losses + 1 }); }

  /** The trip being flown; after the last, that one. */
  get trip(): Leg { return LEGS[Math.min(this.leg, LEGS.length - 1)]; }
  get now(): Required<Wave> { return wave(this.trip.waves[Math.max(0, this.sent - 1)], this.level); }
  /** A wave is being fought. */
  get busy(): boolean { return this.on; }
  get over(): boolean { return this.stage === 'won' || this.stage === 'failed'; }
  /** Waves beaten on the whole way. */
  get beaten(): number { return LEGS.slice(0, this.leg).reduce((n, l) => n + l.waves.length, 0) + (this.leg < LEGS.length ? this.sent - (this.on ? 1 : 0) : 0); }
  get medal(): Medal | null { return this.stage !== 'won' ? null : !this.losses && this.hits <= GOLD.hits[this.level] ? 'gold' : 'silver'; }

  update(dt: number, a: Around): void {
    if (this.over) return;
    if (a.lost) { this.stage = 'failed'; this.on = false; this.events.push('lost'); return; }
    if (this.stage === 'fly') { if (a.deep && (this.wait -= dt) <= 0) { this.stage = 'fight'; this.wait = LULL.first; this.events.push('ambush'); } return; }
    if (this.stage === 'clear') {
      if (!a.there) return;
      this.leg++; this.sent = 0; this.wait = LULL.quiet; const done = this.leg === LEGS.length; this.stage = done ? 'won' : 'fly'; this.events.push(done ? 'won' : 'port'); return;
    }
    const last = this.sent === this.trip.waves.length;
    if (this.on) { if (!a.left) { this.on = false; this.wait = last ? LULL.last : LULL.next; if (!last) this.events.push('beaten'); } return; }
    if ((this.wait -= dt) > 0) return;
    if (last) { this.stage = 'clear'; this.events.push('clear'); return; }
    this.sent++; this.on = true; this.events.push(this.now.mother ? 'mother' : 'wave');
  }
}

/** What comes over the radio. */
export const RADIO = {
  call: 'Earth Control: The invaders have cut off the outer stations, and their people need this medicine. You are the only ship fast enough. Go by Mars, Jupiter and Saturn to Neptune. They will be waiting for you.',
  ambush: ['Earth Control: They have hold of your drive! You cannot run. Fight them off!', 'Earth Control: They are on you again, and there are more of them!', 'Earth Control: A whole squadron ahead. Keep moving!', 'Earth Control: That is their main fleet. It ends here!'],
  mother: 'Earth Control: That is their mothership! Bring it down!',
  clear: 'Earth Control: Your drive is free. Go!',
  port: ['We thought nobody would come. Your ship is patched up. Jupiter is next.', 'The medicine is here! Your ship is patched up. Go on to Saturn.', 'You got through! Your ship is patched up. Only Neptune is left, and their fleet is waiting there.'],
} as const;
