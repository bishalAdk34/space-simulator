import type { Sight } from '../data/sights';
import { distanceText } from '../text';

/** Where a place stands on the screen, pixels, or null while it cannot be seen. */
export type Spot = { x: number; y: number } | null;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, id: string, to: HTMLElement): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.className = id; to.append(e); return e; };

/** The list of places beside the view while looking round a world from space, what is known of the chosen one, and the marks on the ground. */
export class Guidebook {
  private readonly box = document.getElementById('tour')!;
  private readonly marks = document.getElementById('tour-marks')!;
  private rows: HTMLButtonElement[] = [];
  private dots: HTMLButtonElement[] = [];
  private card: HTMLElement | null = null;
  private where: HTMLElement | null = null;

  constructor(private readonly choose: (i: number) => void, private readonly act: (what: 'explore' | 'time+') => void) {}

  open(name: string, all: readonly Sight[], about: string, sunny = true): void {
    this.box.replaceChildren(); this.marks.replaceChildren();
    make('h2', 'tour-name', this.box).textContent = name; this.where = make('div', 'tour-where', this.box);
    const list = make('nav', 'tour-list', this.box), button = (to: HTMLElement, id: string, text: string, go: () => void) => {
      const b = make('button', id, to); b.type = 'button'; b.textContent = text; b.addEventListener('click', () => { b.blur(); go(); }); return b;
    };
    this.rows = all.map((k, i) => button(list, 'tour-row', k.name, () => this.choose(i)));
    this.dots = all.map((k, i) => { const b = button(this.marks, 'tour-dot', '', () => this.choose(i)); make('span', '', b).textContent = k.name; b.tabIndex = -1; return b; });
    this.card = make('p', 'tour-card', this.box); this.card.setAttribute('role', 'status'); this.card.textContent = about;
    const row = make('div', 'tour-ends', this.box), key = (k: string, text: string, what: 'explore' | 'time+') => { const b = button(row, '', '', () => this.act(what)); make('b', '', b).textContent = k; b.append(text); };
    key('I', 'Back to the ship', 'explore'); if (sunny) key('.', 'Move the Sun', 'time+');
    make('p', 'tour-help', this.box).textContent = `Drag to turn, wheel to zoom, right-drag to lean.${all.length > 1 ? ' T goes to the next place.' : ''}`;
    this.box.hidden = this.marks.hidden = false;
  }
  close(): void { this.box.hidden = this.marks.hidden = true; }

  select(i: number, k: Sight): void {
    this.rows.forEach((r, n) => { if (n === i) { r.setAttribute('aria-current', 'true'); r.scrollIntoView({ block: 'nearest' }); } else r.removeAttribute('aria-current'); });
    this.dots.forEach((d, n) => d.classList.toggle('on', n === i));
    this.card!.textContent = k.text; if (k.size) { const b = document.createElement('b'); b.textContent = `${distanceText(k.size)} ${k.ring ? 'wide' : 'across'}`; this.card!.prepend(b); }
  }

  update(height: number, spots: readonly Spot[], quiet: boolean): void {
    this.box.style.visibility = this.marks.style.visibility = quiet ? 'hidden' : '';
    const text = `Seen from ${distanceText(height < 1000 ? Math.round(height) : Number(height.toPrecision(3)))} up`; if (this.where!.textContent !== text) this.where!.textContent = text;
    // Names that would run into one another give way, the chosen place first and then in the order of the list.
    const taken: { x: number; y: number; w: number }[] = [], order = this.dots.map((_, i) => i).sort((a, b) => +this.dots[b].classList.contains('on') - +this.dots[a].classList.contains('on'));
    for (const i of order) {
      const d = this.dots[i], s = spots[i]; d.classList.toggle('gone', !s); if (!s) continue;
      const w = 30 + (d.textContent!.length) * 8, clash = taken.some((t) => Math.abs(t.y - s.y) < 20 && s.x < t.x + t.w && t.x < s.x + w); d.classList.toggle('bare', clash); if (!clash) taken.push({ x: s.x, y: s.y, w });
      d.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    }
  }
}
