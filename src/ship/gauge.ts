import { BOOST, BOOST_TIME } from '../sim/ship';

/** Blades round the dial, and the angles the first and last stand at: degrees clockwise from straight up. */
export const BLADES = 26;
const FROM = -128, TO = 128, INNER = 60;
/** A jump in the store at least this big did not come from waiting: it was won. */
const WON = 0.08;

export interface Store { boost: number; boosting: boolean; surge: number }
/** What the dial says. `lit` counts blades, `part` is how bright the next one is, in tenths. */
export function reading(s: Store): { mode: 'filling' | 'ready' | 'running'; lit: number; part: number; big: string; small: string } {
  const mode = s.boosting ? 'running' : s.boost >= 1 ? 'ready' : 'filling', n = s.boost * BLADES + 1e-9, lit = Math.min(BLADES, Math.floor(n)), part = lit === BLADES ? 0 : Math.floor((n - lit) * 10);
  if (mode === 'running') return { mode, lit, part, big: (s.boost * BOOST_TIME).toFixed(1), small: `Speed ×${(1 + (BOOST - 1) * s.surge).toFixed(1)}` };
  return { mode, lit, part, big: mode === 'ready' ? 'B' : `${Math.floor(s.boost * 100)}%`, small: mode === 'ready' ? 'Boost ready' : 'Boost' };
}

/** The boost dial in the corner, and the light rushing past the edges of the picture. Touches the page only when something changed. */
export class Gauge {
  private readonly blades: SVGPathElement[] = [];
  private readonly big = document.getElementById('boost-big')!; private readonly small = document.getElementById('boost-small')!; private readonly gain = document.getElementById('boost-gain')!; private readonly rush = document.getElementById('rush')!;
  private last = 0; private lit = -1; private part = -1; private mode = ''; private felt = -1; private shown = false;

  constructor(private readonly box: HTMLElement) {
    this.gain.addEventListener('animationend', () => this.gain.classList.remove('on'));
    const at = (r: number, deg: number) => { const a = (deg * Math.PI) / 180; return `${(100 + Math.sin(a) * r).toFixed(2)} ${(100 - Math.cos(a) * r).toFixed(2)}`; }, step = (TO - FROM) / BLADES;
    for (let i = 0; i < BLADES; i++) { // each longer than the one before, and swept back like the blades of a turbine
      const a = FROM + i * step, b = a + step * 0.62, r = INNER + 9 + 22 * (i / (BLADES - 1)) ** 1.5, p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${at(INNER, a)}L${at(r, a + 5)}L${at(r, b + 5)}L${at(INNER, b)}Z`); p.style.setProperty('--i', String(i / (BLADES - 1))); this.blades.push(p);
    }
    document.getElementById('boost-blades')!.append(...this.blades);
  }

  show(s: Store | null): void {
    const felt = s ? Math.round(s.surge * 20) / 20 : 0;
    if (felt !== this.felt) { this.felt = felt; this.rush.style.opacity = String(felt); this.rush.classList.toggle('on', felt > 0); }
    if (!!s !== this.shown) { this.shown = !!s; this.box.classList.toggle('on', this.shown); if (s) this.last = s.boost; }
    if (!s) return;
    const r = reading(s), won = s.boost - this.last; this.last = s.boost;
    if (won >= WON) { this.gain.textContent = `+${Math.round(won * 100)}%`; this.gain.classList.add('on'); for (const a of this.gain.getAnimations()) a.currentTime = 0; }
    if (r.mode !== this.mode) { this.box.classList.remove('filling', 'ready', 'running'); this.box.classList.add(r.mode); this.mode = r.mode; }
    if (r.lit !== this.lit || r.part !== this.part) {
      this.blades.forEach((b, i) => { const v = i < r.lit ? 1 : i === r.lit ? r.part / 10 : 0; b.style.setProperty('--on', String(v)); }); this.lit = r.lit; this.part = r.part;
    }
    if (this.big.textContent !== r.big) this.big.textContent = r.big; if (this.small.textContent !== r.small) this.small.textContent = r.small;
  }
}
