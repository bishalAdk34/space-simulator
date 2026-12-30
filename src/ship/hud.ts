import { Vector3, type PerspectiveCamera } from 'three';
import { body } from '../data/bodies';
import { PILOTS } from '../data/crew';
import { CRAFT } from '../data/ships';
import { counted, type Fact } from '../data/facts';
import { FAR } from '../data/deep';
import { STARS } from '../data/destinations';
import { clockRate } from '../sim/relativity';
import { len, unit, type V3 } from '../math/vec';
import { arrivalHeight, type Ship, type World } from '../sim/ship';
import { TARGETS } from './displays';
import { Gauge, type Store } from './gauge';
import { type Blip, Radar } from './radar';
import { distanceText, lightTimeText, named, speedText, timeText } from '../text';
import { PHOTO_CREDIT } from '../render/photos';

const el = (id: string) => document.getElementById(id)!;
export type PanelName = 'list' | 'help' | 'credits' | 'log' | 'settings' | 'result';
interface Credit { source: string; page: string; licence: string; note?: string }

/** Marks over the view. Everything here fades out when it has nothing to say. */
export class Hud {
  private readonly mark = el('target'); private readonly map = new Radar();
  private readonly name = el('target-name');
  private readonly dial = new Gauge(el('boost'));
  private readonly far = el('target-far');
  private readonly path = el('path');
  private readonly steer = el('steer');
  private readonly line = el('line');
  private readonly note = el('message');
  private readonly prompt = el('prompt');
  private readonly panels = { list: el('list'), help: el('help'), credits: el('credits'), log: el('log'), settings: el('settings'), result: el('result') };
  private readonly known = el('known');
  private knownId = '';
  private shown = 0;
  private until = 0;
  private seconds = 0;
  open: PanelName | null = null;

  constructor(private readonly choose: (id: string) => void, private readonly act: (command: string) => void) {
    addEventListener('keydown', (e) => {
      if (this.open !== 'list') return;
      const all = [...this.panels.list.querySelectorAll('button')], i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { all[(i + (e.code === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
    const b = el('boost'); b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', () => { b.blur(); this.act('boost'); });
  }

  say(text: string, seconds = 5): void { this.hidePrompt(); this.note.textContent = text; this.note.style.opacity = '1'; this.until = this.seconds + seconds; }
  private told: { big: string; from: number } | null = null;
  /** A striking thing about the place just reached. Its number counts up; the whole goes after some seconds. */
  fact(place: string, fact: Fact, more = ''): void {
    el('fact').classList.remove('on'); void el('fact').offsetWidth; // so that it plays from the start again
    el('fact-place').textContent = place; el('fact-rest').textContent = fact[1]; el('fact-more').textContent = more; this.told = { big: fact[0], from: this.seconds };
    const b = el('fact-big'); b.style.minWidth = ''; b.textContent = fact[0]; b.style.minWidth = `${b.offsetWidth}px`; // room for the full number, so that the box keeps still while it counts
  }
  endFact(): void { this.told = null; }
  private tell(): void {
    const e = el('fact'), t = this.told ? this.seconds - this.told.from : 0; if (t > 11) this.told = null;
    const on = !!this.told && !this.open; e.style.opacity = on ? '1' : '0'; e.classList.toggle('on', !!this.told);
    if (this.told) { const text = counted(this.told.big, 1 - (1 - Math.min(1, t / 1.3)) ** 3), b = el('fact-big'); if (b.textContent !== text) b.textContent = text; }
  }
  private offered = '';
  /** Buttons for the next move. */
  offer(all: { key: string; text: string; command: string }[]): void {
    const bar = el('choices'), k = all.map((c) => c.key + c.text).join('|'); bar.classList.toggle('on', all.length > 0);
    if (!all.length || k === this.offered) return;
    this.offered = k;
    bar.replaceChildren(...all.map((c) => { const b = document.createElement('button'), key = document.createElement('b'); key.textContent = c.key; b.append(key, c.text); b.tabIndex = -1; b.addEventListener('pointerdown', (e) => e.preventDefault()); b.addEventListener('click', () => { b.blur(); this.act(c.command); }); return b; }));
  }
  /** Where to point the nose: a ring on the way to go, or an arrow at the edge towards it. `nose` marks dead ahead. */
  aim(way: V3 | null, nose: V3 | null, cam: PerspectiveCamera): void {
    const ring = el('aim'), dot = el('nose'), w = innerWidth, h = innerHeight; ring.style.opacity = way ? '1' : '0'; dot.style.opacity = way && nose ? '1' : '0';
    if (nose) { const p = this.project(nose, cam); if (p.ahead) dot.style.transform = `translate(${((p.x + 1) * w / 2).toFixed(1)}px, ${((1 - p.y) * h / 2).toFixed(1)}px)`; else dot.style.opacity = '0'; }
    if (!way) return;
    const p = this.project(way, cam), px = p.x * w / 2, py = -p.y * h / 2, out = !p.ahead || Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.8, r = h * 0.3, n = Math.hypot(px, py) || 1, x = out ? (px / n) * r : px, y = out ? (py / n) * r : py;
    ring.classList.toggle('off', out); ring.style.transform = `translate(${(w / 2 + x).toFixed(1)}px, ${(h / 2 + y).toFixed(1)}px) rotate(${out ? (Math.atan2(py, px) * 180 / Math.PI).toFixed(1) : 0}deg)`;
  }
  /** What to do next when flying by hand. */
  /** Names the makers of the satellite photos while they are seen, as their licence asks. */
  photos(seen: boolean): void { const e = el('photos'); e.style.opacity = seen ? '0.8' : '0'; if (!e.textContent) e.textContent = PHOTO_CREDIT; }
  guide(text: string | null): void { const e = el('guide'); e.style.opacity = text ? '1' : '0'; if (text && e.textContent !== text) e.textContent = text; }
  /** How the ship is holding up, while there is something to dodge. */
  raid(r: { hull: number; score: number; hot: boolean; /** What calling for help would do now, in a battle. */ help?: string } | null): void { const e = el('raid'); e.style.opacity = r ? '1' : '0'; if (r) { const t = `Hull ${Math.round(r.hull * 100)}%      Score ${r.score.toLocaleString('en')}${r.help ? `      ${r.help}` : ''}${r.hot ? '      Guns too hot' : ''}`; if (e.textContent !== t) e.textContent = t; e.classList.toggle('low', r.hull < 0.45); } }
  /** On foot: a sight in the middle of the view, how the hero is, and how badly the last hit hurt. Null aboard the ship. */
  foot(f: { life: number; kills: number; /** Craft shot down. */ downed: number; weapon: 'rifle' | 'rocket'; /** 0 to 1: how far the next rocket is loaded. */ load: number; /** Calls for soldiers left, how far the next one is ready, 0 to 1, and soldiers on their feet. */ help: { calls: number; ready: number; troops: number }; /** Portals destroyed. */ closed: number; lock: boolean; hurt: number; /** Where the last hit came from, clockwise from straight ahead. */ from: number; /** What stands round the hero. */ round: Blip[]; /** Metres to what the scope is on, or null when not looking through it. */ scope: number | null } | null): void {
    document.body.classList.toggle('foot', !!f); this.map.show(f && !this.open ? f.round : null); el('arms').style.opacity = f && !this.open ? '1' : '0'; const s = el('sight'); s.style.opacity = f && f.scope === null && !this.open ? '1' : '0'; const z = el('scope'); z.style.opacity = f && f.scope !== null && !this.open ? '1' : '0'; if (f && f.scope !== null) { z.classList.toggle('lock', f.lock); const far = f.scope ? `${Math.round(f.scope)} m` : ''; if (el('scope-far').textContent !== far) el('scope-far').textContent = far; } el('from').style.opacity = f && !this.open ? String(Math.min(1, f.hurt * 1.6)) : '0'; if (f) el('from').style.transform = `rotate(${f.from.toFixed(3)}rad)`; el('hurt').style.opacity = f ? String(Math.min(1, f.hurt * 0.7 + Math.max(0, 0.35 - f.life))) : '0'; if (!f) return;
    s.classList.toggle('lock', f.lock); s.classList.toggle('rocket', f.weapon === 'rocket'); const arms = el('arms'); arms.classList.toggle('rocket', f.weapon === 'rocket'); arms.classList.toggle('loading', f.load < 1); el('arms-bar').style.transform = `scaleX(${f.load.toFixed(2)})`; const call = el('call'), says = f.help.calls ? `Call help  ${f.help.calls}` : 'No help left'; call.classList.toggle('ready', !!f.help.calls && f.help.ready === 1); if (el('call-text').textContent !== says) el('call-text').textContent = says; el('call-bar').style.transform = `scaleX(${(f.help.calls ? f.help.ready : 0).toFixed(2)})`; const e = el('raid'), t = `Health ${Math.ceil(f.life * 100)}%      Invaders down ${f.kills}${f.closed ? `      Portals destroyed ${f.closed}` : ''}${f.downed ? `      Craft down ${f.downed}` : ''}${f.help.troops ? `      Soldiers ${f.help.troops}` : ''}`; e.style.opacity = '1'; if (e.textContent !== t) e.textContent = t; e.classList.toggle('low', f.life < 0.4);
  }
  private voiceUntil = 0;
  /** Words somebody shouts, written out below. */
  voice(who: string, text: string): void { el('voice').innerHTML = ''; const b = document.createElement('b'); b.textContent = who; el('voice').append(b, text); el('voice').style.opacity = '1'; this.voiceUntil = this.seconds + 1.8 + text.length * 0.055; }
  hush(): void { this.voiceUntil = 0; }
  /** How full the boost store is: filling, ready to use, or running out. */
  boost(s: Store | null): void { this.dial.show(s); }
  /** What the mission asks for now, and how long there is. Null when no mission is on. */
  mission(m: { task: string; name: string; value: string; share: number; low: boolean } | null): void {
    const e = el('mission'); e.style.opacity = m && !this.open ? '1' : '0'; if (!m) { this.radioUntil = 0; return; }
    const put = (id: string, t: string) => { const n = el(id); if (n.textContent !== t) n.textContent = t; }; put('mission-task', m.task); put('mission-name', m.name); put('mission-value', m.value);
    el('mission-bar').style.transform = `scaleX(${m.share.toFixed(3)})`; e.classList.toggle('low', m.low); el('radio').style.opacity = this.seconds < this.radioUntil ? '1' : '0';
  }
  private radioUntil = 0;
  /** Words over the radio, under the mission. */
  radio(text: string, seconds = 9): void { el('radio').textContent = text; this.radioUntil = this.seconds + seconds; }
  /** Corners that close in on a craft while the launcher locks on, `hold` from 0 to 1. */
  track(at: Vector3 | null, hold: number, text: string, cam: PerspectiveCamera): void {
    const e = el('track'), p = at && !this.open ? at.clone().applyMatrix4(cam.matrixWorldInverse) : null, seen = !!p && p.z < 0; e.style.opacity = seen ? '1' : '0'; if (!seen) return;
    const far = p.length(); p.applyMatrix4(cam.projectionMatrix); e.classList.toggle('locked', hold === 1); e.style.transform = `translate(${((p.x + 1) * innerWidth / 2).toFixed(1)}px, ${((1 - p.y) * innerHeight / 2).toFixed(1)}px)`;
    e.style.setProperty('--s', `${(Math.max(30, (24 / far) * cam.projectionMatrix.elements[5] * innerHeight / 2) + (1 - hold) * 46).toFixed(0)}px`); const l = el('track-text'); if (l.textContent !== text) l.textContent = text;
  }
  /** Moves a mark at the edge of the view out of the corner where the boost dial, the weapons or the radar are. */
  private uncover(x: number, y: number): [number, number] {
    const foot = document.body.classList.contains('foot'), high = foot ? 185 : el('boost').classList.contains('on') ? 205 : 0, wide = foot ? 200 : 215, w = innerWidth, h = innerHeight;
    if (foot && (1 + x) * w / 2 < 215 && (1 + y) * h / 2 < 215) return x < -0.9 ? [x, 430 / h - 1] : [430 / w - 1, y];
    if (!high || (1 + x) * w / 2 < w - wide - 170 || (1 + y) * h / 2 > high) return [x, y];
    return x > 0.9 ? [x, (2 * high) / h - 1] : [1 - (2 * (wide + 175)) / w, y]; // up the side, or along the bottom
  }
  /** Marks a place on the ground, metres from the pilot in the ship's axes, or the way to it at the edge of the view. */
  beacon(at: Vector3 | null, text: string, cam: PerspectiveCamera): void {
    const e = el('beacon'); e.style.opacity = at && !this.open ? '1' : '0'; if (!at) return;
    const v = at.clone().applyMatrix4(cam.matrixWorldInverse), t = Math.tan((cam.fov * Math.PI) / 360), z = Math.max(1e-3, Math.abs(v.z)); let x = v.x / z / t / cam.aspect, y = v.y / z / t;
    const off = v.z >= 0 || Math.abs(x) > 0.92 || y > 0.86 || y < -0.8; if (off) { const n = Math.max(Math.abs(x) / 0.92, y > 0 ? y / 0.86 : y / -0.8, 1e-3); [x, y] = this.uncover(x / n, y / n); }
    e.classList.toggle('off', off); e.classList.toggle('left', x > 0.6); e.style.transform = `translate(${((x + 1) * innerWidth / 2).toFixed(1)}px, ${((1 - y) * innerHeight / 2).toFixed(1)}px)`; const l = el('beacon-text'); if (l.textContent !== text) l.textContent = text;
  }
  panel(which: PanelName): HTMLElement { return this.panels[which]; }
  hidePrompt(): void { this.prompt.style.opacity = '0'; }

  show(which: PanelName | null, ship?: Ship, world?: World, target?: string): void {
    this.open = this.open === which ? null : which;
    for (const [k, p] of Object.entries(this.panels)) p.hidden = k !== this.open;
    if (this.open) this.hidePrompt();
    if (this.open === 'credits') void this.credits();
    if (this.open === 'list' && ship && world) {
      const rows = TARGETS.map((b) => ({ b, d: len(world.to(b.id, ship.position)) - world.radius(b) }));
      const heads: Partial<Record<string, string>> = { sun: 'Solar System', rigil: 'Stars', [FAR[0].id]: 'Black holes', [FAR.find((f) => f.kind === 'galaxy')!.id]: 'Galaxies' };
      this.panels.list.replaceChildren(...rows.flatMap(({ b, d }) => {
        const head = document.createElement('h3'); head.textContent = heads[b.id] ?? '';
        const r = document.createElement('button'), far = document.createElement('span'); r.textContent = b.name; far.textContent = b.kind === 'galaxy' && d < 0 ? 'you are in it' : distanceText(d); r.append(far);
        r.addEventListener('click', () => { this.choose(b.id); this.show(null); }); return head.textContent ? [head, r] : [r];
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
    add('p', 'The heat of each star, the thickness of each planet’s air, and the heat and drag of falling into it are worked out from measurements. Air is treated as calm and even. The fire outside the window is an artist’s impression, drawn after NASA photos of a real entry. The giant planets have no ground, and nothing is drawn below their clouds, so sinking into them ends the flight.');
    add('p', 'The people and the station on Titan, the invaders and their beasts, the asteroids that rush past, the raiders, the ships that fly along, all guns and shots, and the glow and streaks of travelling. Real asteroids lie so far apart that spacecraft cross the belt without seeing one, and nobody has met aliens. The stars and the Milky Way are shown much brighter than eyes would see them beside a sunlit world, where the real sky looks black. All of it can be switched off under Settings, except the glow while travelling.');
    add('p', 'Small craters, rocks, dust and sand ripples close to the ground of every world, and the billows close to the clouds of the giant planets. Maps show nothing smaller than a few hundred metres, and the satellite photos seen when landing on Earth nothing smaller than 10 metres, so the rest is made up, though it is always the same in the same place. The hills of the Moon, Mars and Earth are measured, with one height every 3 km on the Moon, 4 km on Mars and 7 km on Earth, so narrow ridges and sharp peaks come out rounder and lower than they are. All other worlds are drawn without their hills, so their ground is flat everywhere. No good colour map exists of the ground of Venus or Titan: it is drawn after the pictures of the Venera and Huygens landers. The ship can come down from orbit in about a minute, and float over the giant planets, only because its cruise drive, which is made up, carries it.');
    add('p', 'All sounds but the drive, the landing, the guns, breaking rock and the exploding raiders are generated. Real space is silent, so the cameras outside would hear nothing at all.');
    add('p', 'The invaders fly the model “Low poly UFO” and walk as the model “Demon”. Their beasts are the model “Alien-Animal”, copyright Software-Service John GmbH. All three were made smaller for this game, and some were given new skins.');
    add('h2', 'Stars');
    add('p', 'Stars stand where the HYG catalogue puts them, and brighten and shift as you pass because every one is really placed in space. Distances to far stars are uncertain: Betelgeuse by about a fifth, and the Pleiades look deeper along our line of sight than they truly are. Their dust glow and the gas round some of them are not drawn.');
    add('p', 'Only the Sun’s surface has been photographed in detail. Other stars have measured size, colour, brightness and darker edges on an even disc. Artist’s impression: the bright patches on Betelgeuse.');
    add('h2', 'Black holes and galaxies');
    add('p', 'Close to a black hole every point of the picture follows its ray of light back through bent space, by Einstein’s equations for a hole that does not spin. Real ones do spin, which would shift the edge of the shadow a little. The change in the look of the sky from the ship’s own speed is left out. The glow is radio light in made-up colours, and is drawn as a thin sheet though it is really thick. Ships fall as in Paczyński and Wiita’s formula, which comes close to the real thing. Real gas and radiation there would harm any crew.');
    add('p', 'Galaxies have measured places, sizes, tilts and total light, and the Milky Way’s arms run where they have been traced. Their clouds, knots and finer arms are made up. Even from close by a galaxy is as faint as the Milky Way in our night sky, so out there the picture is a long exposure, about 30 times as bright as the sky at home is drawn. The specks of light between them are some 43,000 real galaxies. Distances to most come from redshift, and how deep each lies in its group is estimated, as are their colours.');
    add('h2', 'What the pictures do not show');
    add('p', 'No spacecraft has photographed all of Pluto’s far south, or small areas near the poles of Europa, Ganymede and Callisto. That ground is drawn plain, in the world’s average colour. Pluto’s far side was seen only from a distance, so it is blurred.');
    add('p', 'Artist’s impression: Europa, Callisto and Titan were mapped in black and white. Their overall colour is measured; how it varies from place to place is estimated from brightness. Titan’s ground is hidden by its haze to the human eye, so it is only faintly seen here.');
    add('p', 'Overall brightness and colour of each planet follow telescope measurements (Mallama and others, 2017), not the tinted colours of common maps. That is why Neptune is pale and Mars is not bright red. Clouds on Jupiter, Saturn, Uranus and Neptune are a still picture: they do not drift.');
    add('h2', 'Real data and pictures');
    add('p', 'Names, positions and sizes of the places marked when looking round a world from space: USGS and IAU Gazetteer of Planetary Nomenclature. Storms on Jupiter and Neptune are marked where the still picture shows them, not where they are today.');
    const all = (await (await fetch('/data/credits.json')).json()) as Credit[], seen = new Set<string>();
    for (const c of [...all, ...CRAFT.map((k) => ({ source: `Ship model ${k.name}, by ${k.by}`, page: k.page, licence: k.licence, note: 'Textures made smaller, parts joined, surfaces less shiny.' })), ...PILOTS.map((p) => ({ source: `Pilot model ${p.name}, by ${p.by}`, page: p.page, licence: p.licence, note: p.note })), { source: `Photos of the ground near a landing on Earth: ${PHOTO_CREDIT}`, page: 'https://cloudless.eox.at', licence: 'CC BY 4.0', note: 'Fetched while landing. Brightness over a few kilometres is matched to NASA’s map, and so is the colour of deserts.' }, { source: 'astronomy-engine by Don Cross: positions, axes, Jupiter’s moons', page: 'https://github.com/cosinekitty/astronomy', licence: 'MIT' }, { source: 'JPL Horizons and satellite elements: Titan’s orbit', page: 'https://ssd.jpl.nasa.gov/horizons/', licence: 'Public domain (NASA/JPL)' },  { source: 'Alpha Centauri: Akeson and others 2021; Kervella and others 2017', page: 'https://arxiv.org/abs/2104.10086', licence: 'Facts cited' }, { source: 'Distant galaxies: Tully 2015, galaxy groups from the 2MASS Redshift Survey', page: 'https://arxiv.org/abs/1503.03134', licence: 'Facts cited' }, { source: 'Arms of the Milky Way: Reid and others 2019', page: 'https://arxiv.org/abs/1910.03357', licence: 'Facts cited' }, { source: 'Sagittarius A* and S2: GRAVITY Collaboration 2022', page: 'https://arxiv.org/abs/2112.07478', licence: 'Facts cited' }, { source: 'Gaia BH1: El-Badry and others 2023', page: 'https://arxiv.org/abs/2209.06833', licence: 'Facts cited' }, { source: 'M87*: Event Horizon Telescope 2019', page: 'https://arxiv.org/abs/1906.11243', licence: 'Facts cited' }, { source: 'Sirius: Bond and others 2017', page: 'https://arxiv.org/abs/1703.10625', licence: 'Facts cited' }, { source: 'Betelgeuse: Montargès and others 2014; Levesque and Massey 2020; Joyce and others 2020', page: 'https://arxiv.org/abs/2006.09837', licence: 'Facts cited' }, { source: 'Alcyone: White and others 2017', page: 'https://arxiv.org/abs/1708.07462', licence: 'Facts cited' }, { source: 'Entry heating: Sutton and Graves 1971, NASA TR R-376', page: 'https://ntrs.nasa.gov/citations/19720003329', licence: 'Public domain (NASA)' }, { source: 'Logbook facts: NASA Science pages, one linked from each entry', page: 'https://science.nasa.gov/solar-system/', licence: 'Public domain (NASA)' }, { source: 'Proxima’s planet: Anglada-Escudé and others 2016', page: 'https://arxiv.org/abs/1609.03449', licence: 'Facts cited' }, { source: 'NASA Planetary Fact Sheets: sizes, masses, brightness, air', page: 'https://nssdc.gsfc.nasa.gov/planetary/planetfact.html', licence: 'Public domain (NASA)' }, { source: 'Landing sound: Futuristic spaceship landing, by Epic Stock Media', page: 'https://epicstockmedia.com', licence: 'Epic Stock Media licence' }, { source: 'Drive sound: Spaceship Ambient SFX, by JCI21', page: 'https://pixabay.com/sound-effects/', licence: 'Terms of its author' }, { source: 'Rock sound: Rock Cinematic, by LordSonny', page: 'https://pixabay.com/sound-effects/', licence: 'Terms of its author' }, { source: 'Gun sound: Scifi Gun Shoot 5, by Floraphonic', page: 'https://pixabay.com/sound-effects/', licence: 'Terms of its author' }, { source: 'Explosion sound: Explosion FX, by SoundReality', page: 'https://pixabay.com/sound-effects/', licence: 'Terms of its author' }, { source: 'three.js', page: 'https://threejs.org', licence: 'MIT' }]) {
      if (seen.has(c.source)) continue; seen.add(c.source);
      const d = add('p', ''), a = document.createElement('a'); a.href = c.page; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = c.source; d.append(c.page ? a : c.source, ` — ${c.licence}.${c.note ? ` ${c.note}` : ''}`);
    }
  }

  /** Seconds the ship's clock has fallen behind one far away. */ private late = 0;
  /** Close to a black hole: what it does to time, and how hard it pulls the ship apart. */
  private gravity(dt: number, ship: Ship, world: World): void {
    const b = body(ship.home), e = el('gravity'), r = len(ship.fromHome(world)), on = b.kind === 'hole' && r < 60 * (arrivalHeight(b) + b.meanRadius) / 15 && !ship.jumping && !this.open; e.style.opacity = on ? '1' : '0'; if (!on) { if (b.kind !== 'hole') this.late = 0; return; }
    const rate = clockRate(b.gm, r, len(ship.velocity)); this.late += (1 - rate) * dt * this.warp;
    const t = `${(r / b.meanRadius).toFixed(1)} horizon radii from the centre\nYour clock runs ${((1 - rate) * 100).toFixed(rate > 0.99 ? 2 : 1)}% slow, ${timeText(this.late)} behind so far${ship.hull.tide > 0.05 ? `\nTide ${ship.hull.tide.toFixed(1)} g` : ''}`; if (e.textContent !== t) e.textContent = t; e.classList.toggle('low', ship.hull.tide > 6);
  }
  /** How much faster time runs. */ warp = 1;

  private project(dir: V3, cam: PerspectiveCamera): { x: number; y: number; ahead: boolean } {
    const v = new Vector3(...unit(dir)).applyQuaternion(cam.quaternion.clone().invert()), t = Math.tan((cam.fov * Math.PI) / 360), z = Math.max(1e-6, Math.abs(v.z));
    return { x: v.x / z / t / cam.aspect, y: v.y / z / t, ahead: v.z < 0 };
  }

  /** Lets messages run out: all there is to do while nobody flies the ship. */
  pass(dt: number): void {
    this.seconds += dt;
    if (this.seconds > this.until || this.open === 'result') this.note.style.opacity = '0';
    if (this.seconds > 25) this.hidePrompt(); if (this.seconds > this.voiceUntil || this.open) el('voice').style.opacity = '0';
    this.tell();
  }

  update(dt: number, ship: Ship, world: World, cam: PerspectiveCamera, target: string, inside: boolean, away: boolean, idle: number, steer: { x: number; y: number } | null): void {
    this.pass(dt);
    const w = innerWidth, h = innerHeight, put = (e: HTMLElement, x: number, y: number) => { e.style.transform = `translate(${((x + 1) * w / 2).toFixed(1)}px, ${((1 - y) * h / 2).toFixed(1)}px)`; };
    const awake = idle < 7 || !!ship.pilot || ship.cruising;

    // Target: a frame when in view, else a pointer at the edge. Under way it stays; otherwise it fades with everything else.
    const b = body(target), to = world.to(target, ship.position), d = len(to), s = this.project(to, cam), px = (world.radius(b) / Math.max(d, world.radius(b)) / Math.tan((cam.fov * Math.PI) / 360)) * h / 2;
    const limX = 0.93, limY = inside ? 0.86 : 0.9, floor = inside ? -0.2 : -0.72, off = !s.ahead || Math.abs(s.x) > limX || s.y > limY || s.y < -0.98;
    let { x, y } = s;
    if (off) { const n = Math.max(Math.abs(x) / limX, y > 0 ? y / limY : y / floor, 1e-3); x /= n; y /= n; if (!s.ahead && Math.abs(x) < limX && y > floor && y < limY) y = floor; [x, y] = this.uncover(x, y); }
    this.mark.style.opacity = awake && px < h * 0.45 && !(away && off) ? '1' : '0'; this.mark.classList.toggle('off', off);
    const size = Math.round(Math.max(22, px * 2 + 14)); this.mark.style.setProperty('--s', `${off ? 10 : size}px`); put(this.mark, x, y); this.mark.classList.toggle('left', x > 0.6);
    this.name.textContent = b.name; const gap = b.kind === 'galaxy' ? d : d - world.radius(b); this.far.textContent = `${distanceText(gap)}, ${lightTimeText(gap)} by light`;

    // Where the ship is really heading, shown while the pilot is flying.
    const v = ship.velocity, p = len(v) > 1e-3 ? this.project(v, cam) : null;
    this.path.style.opacity = p?.ahead && !away && !ship.cruising && idle < 7 ? '1' : '0'; if (p) put(this.path, p.x, p.y);
    this.steer.style.opacity = steer ? '1' : '0'; if (steer) put(this.steer, steer.x * 0.22 * 2 * h / w, -steer.y * 0.22 * 2);
    // Close to another star, say what is measured and what is not.
    const star = [...STARS, ...FAR].find((q) => q.id === ship.nearest.body.id), near = !!star && !ship.jumping && ship.nearest.height < 1.5 * arrivalHeight(star);
    if (near) { this.known.textContent = star.known; this.shown = this.knownId === star.id ? this.shown + dt : 0; this.knownId = star.id; } else this.knownId = '';
    this.known.style.opacity = near && (this.shown < 14 || ('cells' in star! && awake)) && !this.open ? '1' : '0';
    // The instruments show this inside; from outside there are none.
    this.line.style.opacity = !inside && awake ? '1' : '0';
    if (!inside) this.line.textContent = `${speedText(ship.speed)}    ${ship.nearest.body.kind === 'galaxy' ? `${distanceText(len(world.to(ship.nearest.body.id, ship.position)))} from the middle of` : `${distanceText(ship.nearest.height)} above`} ${named(ship.nearest.body)}`;
    this.gravity(dt, ship, world);
  }
}
