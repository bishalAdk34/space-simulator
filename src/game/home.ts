/** The screen the game opens on: title, menu, and the ship in flight behind it. */
const el = (id: string) => document.getElementById(id)!;
export interface Entry { text: string; /** The one most players want. */ main?: boolean; act: () => void; /** The one in use. */ chosen?: boolean; off?: boolean }

export class Home {
  open = true;
  private readonly menu = el('home-menu');

  constructor(private readonly busy: () => boolean) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector<SVGSVGElement>('#home svg')!.pauseAnimations();
    addEventListener('keydown', (e) => {
      if (!this.open || this.busy() || (e.code !== 'ArrowDown' && e.code !== 'ArrowUp' && e.code !== 'Enter')) return;
      const all = [...this.menu.querySelectorAll<HTMLButtonElement>('button:enabled')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) { all[0]?.focus(); if (e.code !== 'Enter') e.preventDefault(); return; }
      if (e.code === 'Enter') return; // the button that has the focus takes it
      all[(i + (e.code === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); e.preventDefault();
    });
  }

  /** What the game is busy with, before there is a menu. */
  status(text: string): void { el('home-status').textContent = text; }

  /** `place` is where the ship is: the name, and the map of that world where there is one. */
  show(entries: Entry[], status: string, at = 0, place?: { name: string; map?: string; star: boolean }): void {
    this.open = true; document.body.classList.add('home'); this.status(status); el('home-place').hidden = !place;
    if (place) { const g = document.querySelector<HTMLElement>('.globe')!; g.classList.toggle('star', place.star); g.style.setProperty('--map', place.map && !place.star ? `url(/textures/${place.map}_2k.jpg)` : 'none'); document.querySelector('#home-place strong')!.textContent = place.name; }
    this.menu.replaceChildren(...entries.map((e) => { const b = document.createElement('button'); b.textContent = e.text; b.disabled = !!e.off; if (e.main) b.className = 'main'; if (e.chosen) b.setAttribute('aria-current', 'true'); b.addEventListener('click', e.act); b.addEventListener('pointermove', () => { if (!this.busy()) b.focus({ preventScroll: true }); }); return b; }));
    this.focus(at);
  }
  focus(at = 0): void { this.menu.querySelectorAll('button')[at]?.focus({ preventScroll: true }); }
  hide(): void { this.open = false; document.body.classList.remove('home'); (document.activeElement as HTMLElement | null)?.blur(); }
}
