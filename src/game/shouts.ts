import { DOOR, type Ground, type Walker } from './ground';

/** What is said aloud in the streets, by whom, and how loud it is where the hero stands. */
export type Speaker = 'station' | 'folk' | 'guard' | 'soldier';
export interface Shout { by: Speaker; text: string; /** 0 to 1. */ loud: number; /** Cuts off whoever is talking. */ now?: boolean }

export const LINES = {
  shelter: ['Everyone get inside the dome! You will be safe there!', 'Get to the shelter! The big dome with the green door!', 'Do not stop! Get inside and stay down!', 'Leave everything! Go to the dome!'],
  wave: ['Portals are opening! Everyone inside, now!', 'More portals! They are coming through! Get off the streets!', 'All their portals at once! Get inside and hold on!'],
  clear: ['The street is clear. Move to the dome while you can!', 'Quiet for a moment. Get inside, quickly!'],
  won: ['It is over. You can come out. We are safe!'],
  low: ['We are losing too many! Please, protect the people!'],
  run: ['Run!', 'This way! Get inside!', 'They are right behind us!', 'Help us!', 'Go, go! To the dome!', 'Do not look back!', 'Is it safe in there?'],
  thanks: ['Thank you!', 'You came for us!', 'Stay safe, friend!'],
  guard: ['Contact! Open fire!', 'Cover the people!', 'Hold this street!', 'Keep them away from the dome!', 'Get behind me!'],
  beast: ['Beast! It is coming for us!', 'Run! It bites!', 'What is that thing?', 'Do not let it catch you!'],
  hunter: ['Beast in the street! Bring it down!', 'Shoot it before it gets close!', 'Do not let it near the people!'],
  behind: ['Behind you!', 'Turn round! Beast!', 'Look out, behind you!'],
  troops: ['Troops on the ground! Form up on the pilot!', 'We are with you! Push them back!', 'Let us send them back where they came from!'],
  breach: ['They are at the door! Get them away from the shelter!', 'They are breaking into the dome! Help us!'],
  hurt: ['You are hit! Get behind a house!', 'Take cover! Get your breath back!'],
} as const;
/** Beyond this nobody can be heard, metres. */
const EARSHOT = 32;

export class Shouts {
  private announce = 1.5; private cry = 3; private hurt = 0; private back = 0; private low = false; private readonly told = new Map<string, number>();
  constructor(private readonly rnd: () => number = Math.random) {}

  /** Never the same line twice running. */
  private pick(k: keyof typeof LINES): string { const all = LINES[k], was = this.told.get(k) ?? -1; let i = Math.floor(this.rnd() * all.length); if (i === was) i = (i + 1) % all.length; this.told.set(k, i); return all[i]; }

  /** Something to say now, or null. `news` is what has just happened. */
  update(dt: number, g: Ground, news: 'wave' | 'clear' | 'won' | 'troops' | 'breach' | null): Shout | null {
    const h = g.hero, station = (text: string, now = false): Shout => { this.announce = 13 + this.rnd() * 6; this.cry = Math.max(this.cry, 4.5); return { by: 'station', text, loud: h.out ? Math.max(0.55, 1 - Math.hypot(h.x - DOOR.x, h.z - DOOR.z) / 200) : 0.4, now }; };
    this.announce -= dt; this.cry -= dt; this.hurt -= dt; this.back -= dt;
    if (news === 'wave') return station(LINES.wave[g.wave >= g.waves ? 2 : Math.min(1, g.wave - 1)], true);
    if (news === 'troops') { this.cry = 4; return { by: 'soldier', text: this.pick(news), loud: 1, now: true }; }
    if (news) return station(this.pick(news), true);
    if (g.stage === 'won' || g.stage === 'lost') return null;
    if (!this.low && g.colony < 0.5) { this.low = true; return station(LINES.low[0], true); }
    if (h.out && h.life < 0.45 && h.life > 0 && this.hurt < 0) { this.hurt = 15; this.cry = 4; return { by: 'guard', text: this.pick('hurt'), loud: 1, now: true }; }
    const stalks = (w: Walker): boolean => { const d = Math.hypot(w.x - h.x, w.z - h.z); return !!w.beast && !w.down && d < 16 && Math.cos(h.yaw - Math.atan2(w.x - h.x, w.z - h.z) + Math.PI) < -0.3; };
    if (h.out && h.life > 0 && this.back < 0 && g.walkers.some(stalks)) { this.back = 9; this.cry = Math.max(this.cry, 3); return { by: 'guard', text: this.pick('behind'), loud: 1, now: true }; }
    if (this.announce < 0) return station(this.pick('shelter'));
    if (!h.out || this.cry > 0) return null;
    const near = g.walkers.filter((w) => !w.down && w.kind !== 'foe').map((w) => ({ w, d: Math.hypot(w.x - h.x, w.z - h.z) })).filter((k) => k.d < EARSHOT && (k.w.kind === 'folk' || k.w.aim)).sort((a, b) => a.d - b.d)[0];
    this.cry = 1; if (!near) return null;
    this.cry = 4 + this.rnd() * 4; const guard = near.w.kind === 'guard', close = g.walkers.filter((w) => w.kind === 'foe' && !w.down && Math.hypot(w.x - near.w.x, w.z - near.w.z) < 45), beast = close.some((w) => w.beast), danger = close.length > 0;
    return { by: guard ? 'guard' : 'folk', text: this.pick(guard ? (beast ? 'hunter' : 'guard') : beast ? 'beast' : near.d < 7 && !danger ? 'thanks' : 'run'), loud: Math.max(0.25, 1 - near.d / EARSHOT) };
  }
}
