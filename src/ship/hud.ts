import { Vector3, type PerspectiveCamera } from 'three';
import { body } from '../data/bodies';
import { STARS } from '../data/destinations';
import { len, unit, type V3 } from '../math/vec';
import { arrivalHeight, type Ship, type World } from '../sim/ship';
import { TARGETS } from './displays';
import { distanceText, lightTimeText, speedText } from '../text';

const el = (id: string) => document.getElementById(id)!;
export type PanelName = 'list' | 'help' | 'credits' | 'log' | 'settings';
interface Credit { source: string; page: string; licence: string; note?: string }

/** Marks over the view. Everything here fades out when it has nothing to say. */
export class Hud {
  private readonly mark = el('target');
  private readonly name = el('target-name');
  private readonly far = el('target-far');
  private readonly path = el('path');
  private readonly steer = el('steer');
  private readonly line = el('line');
  private readonly note = el('message');
  private readonly prompt = el('prompt');
  private readonly panels = { list: el('list'), help: el('help'), credits: el('credits'), log: el('log'), settings: el('settings') };
  private readonly known = el('known');
  private knownId = '';
  private shown = 0;
  private until = 0;
  private seconds = 0;
  open: PanelName | null = null;

  constructor(private readonly choose: (id: string) => void) {
    addEventListener('keydown', (e) => {
      if (this.open !== 'list') return;
      const all = [...this.panels.list.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { all[(i + (e.code === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }

  say(text: string, seconds = 5): void { this.hidePrompt(); this.note.textContent = text; this.note.style.opacity = '1'; this.until = this.seconds + seconds; }
  /** What to do next when flying by hand. */
  guide(text: string | null): void { const e = el('guide'); e.style.opacity = text ? '1' : '0'; if (text && e.textContent !== text) e.textContent = text; }
  /** How the ship is holding up, while there is something to dodge. */
  raid(r: { hull: number; score: number; hot: boolean } | null): void { const e = el('raid'); e.style.opacity = r ? '1' : '0'; if (r) { const t = `Hull ${Math.round(r.hull * 100)}%      Score ${r.score.toLocaleString('en')}${r.hot ? '      Guns too hot' : ''}`; if (e.textContent !== t) e.textContent = t; e.classList.toggle('low', r.hull < 0.45); } }
  panel(which: PanelName): HTMLElement { return this.panels[which]; }
  hidePrompt(): void { this.prompt.style.opacity = '0'; }

  show(which: PanelName | null, ship?: Ship, world?: World, target?: string): void {
    this.open = this.open === which ? null : which;
    for (const [k, p] of Object.entries(this.panels)) p.hidden = k !== this.open;
    if (this.open) this.hidePrompt();
    if (this.open === 'credits') void this.credits();
    if (this.open === 'list' && ship && world) {
      const rows = TARGETS.map((b) => ({ b, d: len(world.to(b.id, ship.position)) - world.radius(b) }));
      this.panels.list.replaceChildren(...rows.map(({ b, d }) => {
        const r = document.createElement('button'), far = document.createElement('span'); r.textContent = b.name; far.textContent = distanceText(d); r.append(far);
        r.addEventListener('click', () => { this.choose(b.id); this.show(null); }); return r;
      }));
      [...this.panels.list.querySelectorAll('button')][TARGETS.findIndex((b) => b.id === target)]?.focus();
    }
  }

  private async credits(): Promise<void> {
    const p = this.panels.credits;
    if (p.childElementCount) return;
    const add = (tag: string, text: string, to: HTMLElement = p) => { const n = document.createElement(tag); n.textContent = text; to.append(n); return n; };
    add('h2', 'Invented for this game');
    add('p', 'The ship itself. The cruise drive and the jump drive: nothing known can travel faster than light, or drop into orbit without braking. Thrusters, momentum and gravity follow real physics, but the ship never runs out of fuel. How much heat and strain the hull can take, how it mends, and the instruments that read a world in seconds from orbit are invented too.');
    add('p', 'The heat of each star, the thickness of each planet’s air, and the heat and drag of falling into it are worked out from measurements. Air is treated as calm and even. The fire outside the window is an artist’s impression, drawn after NASA photos of a real entry. Below the clouds of Venus and the giant planets nothing is drawn, so going there ends the flight.');
    add('p', 'The asteroids that rush past, the raiders, all guns and shots, and the glow and streaks of travelling. Real asteroids lie so far apart that spacecraft cross the belt without seeing one, and nobody has met aliens. While travelling, the stars and the Milky Way are shown as bright as eyes fully used to the dark would see them. All of it can be switched off under Settings, except the glow.');
    add('p', 'Every sound is generated and is only what would be heard inside the cabin.');
    add('h2', 'Stars');
    add('p', 'Stars stand where the HYG catalogue puts them, and brighten and shift as you pass because every one is really placed in space. Distances to far stars are uncertain: Betelgeuse by about a fifth, and the Pleiades look deeper along our line of sight than they truly are. Their dust glow and the gas round some of them are not drawn.');
    add('p', 'Only the Sun’s surface has been photographed in detail. Other stars have measured size, colour, brightness and darker edges on an even disc. Artist’s impression: the bright patches on Betelgeuse.');
    add('h2', 'What the pictures do not show');
    add('p', 'No spacecraft has photographed all of Pluto’s far south, or small areas near the poles of Europa, Ganymede and Callisto. That ground is drawn plain, in the world’s average colour. Pluto’s far side was seen only from a distance, so it is blurred.');
    add('p', 'Artist’s impression: Europa, Callisto and Titan were mapped in black and white. Their overall colour is measured; how it varies from place to place is estimated from brightness. Titan’s ground is hidden by its haze to the human eye, so it is only faintly seen here.');
    add('p', 'Overall brightness and colour of each planet follow telescope measurements (Mallama and others, 2017), not the tinted colours of common maps. That is why Neptune is pale and Mars is not bright red. Clouds on Jupiter, Saturn, Uranus and Neptune are a still picture: they do not drift.');
    add('h2', 'Real data and pictures');
    const all = (await (await fetch('/data/credits.json')).json()) as Credit[], seen = new Set<string>();
    for (const c of [...all, { source: 'astronomy-engine by Don Cross: positions, axes, Jupiter’s moons', page: 'https://github.com/cosinekitty/astronomy', licence: 'MIT' }, { source: 'JPL Horizons and satellite elements: Titan’s orbit', page: 'https://ssd.jpl.nasa.gov/horizons/', licence: 'Public domain (NASA/JPL)' },  { source: 'Alpha Centauri: Akeson and others 2021; Kervella and others 2017', page: 'https://arxiv.org/abs/2104.10086', licence: 'Facts cited' }, { source: 'Sirius: Bond and others 2017', page: 'https://arxiv.org/abs/1703.10625', licence: 'Facts cited' }, { source: 'Betelgeuse: Montargès and others 2014; Levesque and Massey 2020; Joyce and others 2020', page: 'https://arxiv.org/abs/2006.09837', licence: 'Facts cited' }, { source: 'Alcyone: White and others 2017', page: 'https://arxiv.org/abs/1708.07462', licence: 'Facts cited' }, { source: 'Entry heating: Sutton and Graves 1971, NASA TR R-376', page: 'https://ntrs.nasa.gov/citations/19720003329', licence: 'Public domain (NASA)' }, { source: 'Logbook facts: NASA Science pages, one linked from each entry', page: 'https://science.nasa.gov/solar-system/', licence: 'Public domain (NASA)' }, { source: 'Proxima’s planet: Anglada-Escudé and others 2016', page: 'https://arxiv.org/abs/1609.03449', licence: 'Facts cited' }, { source: 'NASA Planetary Fact Sheets: sizes, masses, brightness, air', page: 'https://nssdc.gsfc.nasa.gov/planetary/planetfact.html', licence: 'Public domain (NASA)' }, { source: 'three.js', page: 'https://threejs.org', licence: 'MIT' }]) {
      if (seen.has(c.source)) continue; seen.add(c.source);
      const d = add('p', ''), a = document.createElement('a'); a.href = c.page; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = c.source; d.append(a, ` — ${c.licence}.${c.note ? ` ${c.note}` : ''}`);
    }
  }

  private project(dir: V3, cam: PerspectiveCamera): { x: number; y: number; ahead: boolean } {
    const v = new Vector3(...unit(dir)).applyQuaternion(cam.quaternion.clone().invert()), t = Math.tan((cam.fov * Math.PI) / 360), z = Math.max(1e-6, Math.abs(v.z));
    return { x: v.x / z / t / cam.aspect, y: v.y / z / t, ahead: v.z < 0 };
  }

  update(dt: number, ship: Ship, world: World, cam: PerspectiveCamera, target: string, inside: boolean, away: boolean, idle: number, steer: { x: number; y: number } | null): void {
    this.seconds += dt;
    if (this.seconds > this.until) this.note.style.opacity = '0';
    if (this.seconds > 25) this.hidePrompt();
    const w = innerWidth, h = innerHeight, put = (e: HTMLElement, x: number, y: number) => { e.style.transform = `translate(${((x + 1) * w / 2).toFixed(1)}px, ${((1 - y) * h / 2).toFixed(1)}px)`; };
    const awake = idle < 7 || !!ship.pilot || ship.cruising;

    // Target: a frame when in view, else a pointer at the edge. Under way it stays; otherwise it fades with everything else.
    const b = body(target), to = world.to(target, ship.position), d = len(to), s = this.project(to, cam), px = (world.radius(b) / Math.max(d, world.radius(b)) / Math.tan((cam.fov * Math.PI) / 360)) * h / 2;
    const limX = 0.93, limY = inside ? 0.86 : 0.9, floor = inside ? -0.2 : -0.72, off = !s.ahead || Math.abs(s.x) > limX || s.y > limY || s.y < -0.98;
    let { x, y } = s;
    if (off) { const n = Math.max(Math.abs(x) / limX, y > 0 ? y / limY : y / floor, 1e-3); x /= n; y /= n; if (!s.ahead && Math.abs(x) < limX && y > floor && y < limY) y = floor; }
    this.mark.style.opacity = awake && px < h * 0.45 && !(away && off) ? '1' : '0'; this.mark.classList.toggle('off', off);
    const size = Math.round(Math.max(22, px * 2 + 14)); this.mark.style.setProperty('--s', `${off ? 10 : size}px`); put(this.mark, x, y); this.mark.classList.toggle('left', x > 0.6);
    this.name.textContent = b.name; const gap = d - world.radius(b); this.far.textContent = `${distanceText(gap)}, ${lightTimeText(gap)} by light`;

    // Where the ship is really heading, shown while the pilot is flying.
    const v = ship.velocity, p = len(v) > 1e-3 ? this.project(v, cam) : null;
    this.path.style.opacity = p?.ahead && !away && !ship.cruising && idle < 7 ? '1' : '0'; if (p) put(this.path, p.x, p.y);
    this.steer.style.opacity = steer ? '1' : '0'; if (steer) put(this.steer, steer.x * 0.22 * 2 * h / w, -steer.y * 0.22 * 2);
    // Close to another star, say what is measured and what is not.
    const star = STARS.find((q) => q.id === ship.nearest.body.id), near = !!star && !ship.jumping && ship.nearest.height < 1.5 * arrivalHeight(star);
    if (near) { this.known.textContent = star.known; this.shown = this.knownId === star.id ? this.shown + dt : 0; this.knownId = star.id; } else this.knownId = '';
    this.known.style.opacity = near && (this.shown < 14 || (!!star.cells && awake)) && !this.open ? '1' : '0';
    // The instruments show this inside; from outside there are none.
    this.line.style.opacity = !inside && awake ? '1' : '0';
    if (!inside) this.line.textContent = `${speedText(ship.speed)}    ${distanceText(ship.nearest.height)} above ${ship.nearest.body.name}`;
  }
}
