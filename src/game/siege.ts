import type { Level } from './raid';
import type { Medal } from './rescue';

/** Invaders are attacking the people on Titan. Knows nothing of pictures or sound. */
export const COLONY = 'Kraken Station';
/** Those who fly along, in the order they join. */
export const CALLS = ['Kestrel', 'Heron', 'Swift', 'Merlin', 'Osprey'] as const;
/** Invaders in each wave; the last wave is the mothership with this many round it. */
export const WAVES: Record<Level, readonly number[]> = { easy: [3, 4, 5, 2], normal: [4, 6, 7, 3], hard: [5, 7, 8, 4] };
/** Share of the station lost each second to one invader. The mothership counts for several. */
const HARM: Record<Level, number> = { easy: 0.0021, normal: 0.0011, hard: 0.0006 };
const MOTHER = 3;
/** How often help can be called, how many ships come each time, and seconds between two calls. */
export const HELP = { calls: { easy: 2, normal: 2, hard: 2 } as Record<Level, number>, ships: 2, rest: 20 };
/** Seconds before the first wave, between waves, and from the last explosion to the end. */
export const LULL = { first: 5, next: 4, last: 3 };
/** What gold takes: how much of the station still stands, and how many of your wing may have been driven off. */
export const GOLD = { colony: 0.6, driven: 1 };
/** The station has at least this much left when a battle is taken up again. */
const AGAIN = 0.6;

export type Stage = 'fly' | 'fight' | 'saved' | 'failed';
export type SiegeEvent = 'there' | 'wave' | 'mother' | 'clear' | 'half' | 'low' | 'saved' | 'fallen' | 'lost';
export interface Field { /** In orbit round Titan, drive off. */ there: boolean; /** Invaders still flying. */ left: number; /** One of them is the mothership. */ mother: boolean; /** Wingmen driven off so far. */ driven: number; /** The ship is gone. */ lost: boolean }
export interface Kept { wave: number; colony: number }

export class Siege {
  stage: Stage = 'fly';
  /** Waves sent so far. */ wave = 0;
  /** Share of the station still standing. */ colony = 1;
  /** Invaders brought down by the player. */ kills = 0;
  /** Calls for help that are left, and seconds until the next can be made. */ calls: number; rest = 0;
  readonly events: SiegeEvent[] = [];
  private wait = LULL.first; private on = false; private driven = 0;

  constructor(readonly level: Level) { this.calls = HELP.calls[level]; }
  /** Asks for more ships. False if nobody can come now. */
  call(): boolean { if (this.stage !== 'fight' || !this.calls || this.rest > 0) return false; this.calls--; this.rest = HELP.rest; return true; }
  /** Takes the battle up again after the last wave that was beaten. */
  static again(level: Level, k: Kept): Siege { const s = new Siege(level); s.wave = k.wave; s.colony = Math.max(AGAIN, k.colony); return s; }

  get waves(): number { return WAVES[this.level].length; }
  /** Invaders in the present wave, without the mothership. */
  get size(): number { return WAVES[this.level][this.wave - 1] ?? 0; }
  get last(): boolean { return this.wave === this.waves; }
  /** A wave is being fought. */
  get busy(): boolean { return this.on; }
  get medal(): Medal | null { return this.stage !== 'saved' ? null : this.colony >= GOLD.colony && this.driven <= GOLD.driven ? 'gold' : 'silver'; }

  update(dt: number, f: Field): void {
    if (this.stage === 'saved' || this.stage === 'failed') return;
    this.driven = f.driven; this.rest = Math.max(0, this.rest - dt);
    if (f.lost) { this.end('failed', 'lost'); return; }
    if (this.stage === 'fly') { if (f.there) { this.stage = 'fight'; this.events.push('there'); } return; }
    if (this.on) {
      const was = this.colony; this.colony = Math.max(0, was - dt * HARM[this.level] * (f.left + (f.mother ? MOTHER - 1 : 0)));
      for (const [at, e] of [[0.5, 'half'], [0.25, 'low']] as const) if (was > at && this.colony <= at) this.events.push(e);
      if (!this.colony) { this.end('failed', 'fallen'); return; }
      if (!f.left) { this.on = false; this.wait = this.last ? LULL.last : LULL.next; if (!this.last) this.events.push('clear'); }
      return;
    }
    if ((this.wait -= dt) > 0) return;
    if (this.last) { this.end('saved', 'saved'); return; }
    this.wave++; this.on = true; this.events.push(this.last ? 'mother' : 'wave');
  }
  private end(stage: 'saved' | 'failed', why: SiegeEvent): void { this.stage = stage; this.on = false; this.events.push(why); }
}

/** What comes over the radio. */
export const RADIO = {
  dive: 'They are right over our houses! Look at the streets, everyone is running for the shelter.',
  landed: 'The sky is ours, but they have torn portals open in the streets! Land on the field and help us!',
  out: 'You came! Hold the street in front of the shelter!',
  streets: ['That was only the first of them. More portals are opening!', 'They keep coming through. Hold on!', 'All their portals at once! This is the last of them!'],
  won: 'They are running! The station is safe. Thank you, all of you.',
  call: `This is ${COLONY} on Titan. Raiders are over our houses. There are four hundred of us down here. Please send help.`,
  help: 'We hear you. Two more ships on the way.',
  troops: 'Troops on the way to you. Hold on!',
  arrived: 'Boots on the ground. We are with you!',
  joined: 'Your wing is with you. Lead us to Titan.',
  there: `${COLONY}: We see your lights! They are coming round for another run.`,
  clear: ['That is the first lot. More on the way.', 'They keep coming. Stay with us.', 'Something huge is climbing over the horizon.'],
  mother: 'That is their mothership! Everyone, fire on it!',
  half: `${COLONY}: Half the domes are gone. Hurry!`,
  low: `${COLONY}: We cannot take much more of this!`,
  hit: 'I’m hit. Breaking off. Get them for me.',
} as const;
