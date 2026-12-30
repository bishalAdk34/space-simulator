import { body } from '../data/bodies';
import { entry, LOGGED } from '../data/log';
import type { Level } from '../game/raid';
import type { Trip } from '../save';
import { FAR } from '../data/deep';
import { STARS } from '../data/destinations';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };

/** The logbook: every destination down the side, and what has been learnt about the chosen one. */
export function drawLog(panel: HTMLElement, log: Readonly<Record<string, string>>, chosen: string, trips: readonly Trip[] = []): void {
  const found = LOGGED.filter((id) => log[id]).length, side = make('nav'), page = make('article');
  side.append(make('h2', `Logbook, ${found} of ${LOGGED.length}`));
  const scores = make('button', 'Trip scores'); if (chosen === 'trips') scores.setAttribute('aria-current', 'true');
  scores.addEventListener('click', () => { drawLog(panel, log, 'trips', trips); panel.querySelector<HTMLElement>('[aria-current]')?.focus(); }); side.append(scores);
  for (const id of LOGGED) {
    const b = make('button', body(id).name, log[id] ? '' : 'blank'); b.disabled = !log[id];
    if (id === chosen && log[id]) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', () => { drawLog(panel, log, id, trips); panel.querySelector<HTMLElement>('[aria-current]')?.focus(); });
    side.append(b);
  }
  if (chosen === 'trips') {
    const best = Math.max(0, ...trips.map((t) => t.score)), table = make('table'), head = make('tr'), END = { arrived: 'arrived', stopped: 'stopped on the way', lost: 'ship lost' };
    page.append(make('h2', trips.length ? `Best trip: ${best.toLocaleString('en')} points` : 'No trips yet'), make('p', 'Raider 100, asteroid shot 20, close one dodged 5.', 'dim'));
    for (const t of ['To', 'Score', 'Raiders', 'Rocks', 'Dodged', 'How it ended']) head.append(make('th', t)); table.append(head);
    for (const t of trips) { const row = make('tr', '', t.score === best && best > 0 ? 'best' : ''); for (const v of [body(t.to).name, t.score.toLocaleString('en'), t.raiders, t.rocks, t.dodged, END[t.end]]) row.append(make('td', String(v))); table.append(row); }
    if (trips.length) page.append(table);
  } else if (!log[chosen]) {
    page.append(make('h2', found ? 'Choose an entry' : 'Nothing written yet'), make('p', 'Fly to a world, settle in a low orbit and press X. The instruments take four readings, and the entry is written here.'));
  } else {
    const e = entry(chosen), table = make('dl'), from = make('p', 'Sources: ', 'from');
    page.append(make('h2', body(chosen).name), make('p', `Read from orbit on ${new Date(log[chosen]).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, 'dim'));
    for (const [k, v] of e.readings) table.append(make('dt', k), make('dd', v));
    page.append(table, ...e.facts.map((f) => make('p', f)));
    const star = [...STARS, ...FAR].find((s) => s.id === chosen); if (star) page.append(make('p', star.known, 'dim'));
    e.sources.forEach((s, i) => { const a = make('a', s.name); a.href = s.url; a.target = '_blank'; a.rel = 'noreferrer'; from.append(...(i ? [', ', a] : [a])); });
    page.append(from);
  }
  panel.replaceChildren(side, page);
}

export interface Result { title: string; text: string; rows: readonly (readonly [name: string, value: string, /** Good enough for gold. */ good: boolean])[]; buttons: { text: string; act: () => void }[] }
/** How a mission ended, and what to do next. */
export function drawResult(panel: HTMLElement, r: Result): void {
  const list = make('dl'), row = make('div', '', 'row'); for (const [k, v, good] of r.rows) list.append(make('dt', k), make('dd', good ? `${v}  ✓` : v));
  r.buttons.forEach((b, i) => { const e = make('button', b.text, i ? '' : 'main'); e.addEventListener('click', b.act); row.append(e); });
  panel.replaceChildren(make('h2', r.title), make('p', r.text), ...(r.rows.length ? [list] : []), row);
}

export interface Choices { quality: string; level: Level; muted: boolean; action: boolean; kept: boolean }
export function drawSettings(panel: HTMLElement, now: Choices, on: { quality(q: 'low' | 'medium' | 'high'): void; level(l: Level): void; sound(): void; action(): void; restart(): void; /** Null when already there. */ home: (() => void) | null }): void {
  const row = (name: string, ...parts: HTMLElement[]) => { const r = make('div', '', 'row'), b = make('span'); b.append(...parts); r.append(make('span', name), b); return r; };
  const pick = (['low', 'medium', 'high'] as const).map((q) => { const b = make('button', q[0].toUpperCase() + q.slice(1)); b.setAttribute('aria-pressed', String(q === now.quality)); b.addEventListener('click', () => on.quality(q)); return b; });
  const levels = (['easy', 'normal', 'hard'] as const).map((l) => { const b = make('button', l[0].toUpperCase() + l.slice(1)); b.setAttribute('aria-pressed', String(l === now.level)); b.addEventListener('click', () => on.level(l)); return b; });
  const sound = make('button', now.muted ? 'Off' : 'On'); sound.addEventListener('click', on.sound);
  const action = make('button', now.action ? 'On' : 'Off'); action.addEventListener('click', on.action);
  const again = make('button', 'Erase logbook and place'); let sure = false;
  again.addEventListener('click', () => { if (!sure) { sure = true; again.textContent = 'Press again to erase for good'; return; } on.restart(); });
  const away = make('button', 'Home screen'), home = on.home; if (home) away.addEventListener('click', home);
  panel.replaceChildren(make('h2', 'Settings'), ...(home ? [row('Leave this flight', away)] : []), row('Picture quality', ...pick), make('p', 'Changing it reloads the game and brings you back to your last orbit.', 'dim'), row('Asteroids and aliens on the way', action), ...(now.action ? [row('Difficulty', ...levels)] : []), row('Sound', sound), row('Start over', again),
    make('p', now.kept ? 'Your place and logbook are saved in this browser as you fly.' : 'This browser refuses to store anything, so nothing will be saved.', 'dim'));
}
