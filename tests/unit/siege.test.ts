import { describe, expect, it } from 'vitest';
import { DAMAGE, LEVELS, Raid, REPAIR, type Level } from '../../src/game/raid';
import { HELP, LULL, Siege, WAVES, type Field } from '../../src/game/siege';
import { parse } from '../../src/save';
import { random } from '../../src/ship/material';

const FIELD: Field = { there: false, left: 0, mother: false, driven: 0, lost: false }, HERE = { ...FIELD, there: true }, ORBIT = { travelling: false, open: false, battle: true };
/** Flies the whole battle. `fly` 0: hands off; 1: lines up with a target, shoots in bursts and gets out of the way of shots. */
function battle(seed: number, level: Level, ships: number, fly: 0 | 1, help = false) {
  const r = new Raid(random(seed)), s = new Siege(level); r.level = level; r.join(ships); let hull = 1, t = 0;
  for (; t < 900 && s.stage !== 'saved' && s.stage !== 'failed'; t += 1 / 60) {
    let steer = { x: 0, y: 0 };
    if (fly && r.lock === null && r.aliens.length) { const a = r.aliens[0]; steer = { x: Math.sign(a.x - r.x), y: Math.sign(a.y - r.y) }; }
    if (fly) for (const b of r.bolts) { const k = -b.z / b.vz; if (k > 0 && k < 0.7 && Math.hypot(b.x + b.vx * k - r.x, b.y + b.vy * k - r.y) < 5) steer = { x: r.x > 0 ? -1 : 1, y: 0 }; }
    r.update(1 / 60, steer, ORBIT, true, !!fly && !!r.lock);
    for (const e of r.events.splice(0)) { if (e === 'bolt') hull -= DAMAGE.bolt * LEVELS[level].damage; if (e === 'raider down') { hull = Math.min(1, hull + REPAIR); s.kills++; } }
    if (help && s.busy && (r.wings.some((w) => w.out) || r.aliens.length > 5) && s.call()) r.relieve(HELP.ships);
    hull = Math.min(1, hull + 1 / 60 / 120);
    s.update(1 / 60, { there: true, left: r.aliens.length, mother: r.aliens.some((a) => a.big), driven: r.driven, lost: hull <= 0 });
    for (const e of s.events.splice(0)) if (e === 'wave' || e === 'mother') r.send(s.size, e === 'mother');
  }
  return { s, r, t, hull, driven: r.driven };
}
const many = (level: Level, ships: number, fly: 0 | 1, help = false) => { const all = Array.from({ length: 12 }, (_, i) => battle(i + 1, level, ships, fly, help)), mean = (f: (b: (typeof all)[0]) => number) => all.reduce((a, b) => a + f(b), 0) / all.length; return { won: mean((b) => +(b.s.stage === 'saved')), gold: mean((b) => +(b.s.medal === 'gold')), time: mean((b) => b.t), colony: mean((b) => b.s.colony), driven: mean((b) => b.driven), kills: mean((b) => b.s.kills), hull: mean((b) => b.hull) }; };

describe('the battle over Titan', () => {
  it('begins on arrival, sends one wave after another, and ends when the last is beaten', () => {
    const s = new Siege('easy'), seen: string[] = []; s.update(500, FIELD); expect(s.stage).toBe('fly'); expect(s.colony).toBe(1);
    s.update(0, HERE); for (let i = 0; i < WAVES.easy.length; i++) { s.update(LULL.first, HERE); expect(s.busy).toBe(true); s.update(1, { ...HERE, left: 2 }); s.update(1, HERE); } s.update(LULL.last, HERE); seen.push(...s.events);
    expect(seen).toEqual(['there', 'wave', 'clear', 'wave', 'clear', 'wave', 'clear', 'mother', 'saved']); expect(s.medal).toBe('gold');
  });
  it('is lost with the station or with the ship', () => {
    const s = new Siege('hard'); s.update(0, HERE); s.update(LULL.first, HERE); for (let i = 0; i < 2000; i++) s.update(1, { ...HERE, left: 3 }); expect(s.stage).toBe('failed'); expect(s.events.slice(-3)).toEqual(['half', 'low', 'fallen']);
    const n = new Siege('easy'); n.update(1, { ...HERE, lost: true }); expect(n.events).toEqual(['lost']); expect(n.medal).toBeNull();
  });
  it('is taken up again after the last wave beaten', () => { const s = Siege.again('normal', { wave: 2, colony: 0.1 }); s.update(0, HERE); s.update(LULL.first, HERE); expect(s.wave).toBe(3); expect(s.colony).toBeGreaterThan(0.5); });
  it('can be won at every level, and each is harder than the last', () => {
    const [e, n, h] = (['easy', 'normal', 'hard'] as const).map((l) => many(l, 3, 1, true)); if (process.env.SHOW) console.table({ e, n, h, nAlone: many('normal', 3, 1), hAlone: many('hard', 3, 1), two: many('easy', 2, 1), idle: many('easy', 3, 0), idleHard: many('hard', 3, 0) });
    expect(e.won).toBeGreaterThan(0.9); expect(n.won).toBeGreaterThan(0.6); expect(h.won).toBeGreaterThan(0.2); expect(h.colony).toBeLessThan(e.colony);
  });
  it('wingmen shoot raiders down, but do not win gold alone', () => { const r = battle(1, 'easy', 3, 0); expect(r.r.tally.raiders).toBe(0); expect(r.s.wave).toBeGreaterThan(1); expect(many('easy', 3, 0).gold).toBeLessThan(0.2); });
  it('wingmen keep out of the player’s line of fire, and leave when the ship breaks off', () => {
    const r = new Raid(random(4)); r.join(3); for (let i = 0; i < 1200; i++) { r.update(1 / 60, { x: Math.sin(i / 60), y: 0 }, ORBIT); if (i > 300) for (const w of r.wings) expect(Math.hypot(w.x - r.x, w.y - r.y)).toBeGreaterThan(5); }
    for (const w of r.wings) w.life = 0.01; r.send(6); for (let i = 0; i < 6000 && !r.driven; i++) r.update(1 / 60, { x: 0, y: 0 }, ORBIT); const gone = r.wings.find((w) => w.out)!; expect(r.events).toContain('wing out'); for (let i = 0; i < 600; i++) r.update(1 / 60, { x: 0, y: 0 }, ORBIT); expect(gone.away).toBe(true);
  });
  it('raiders of the battle stay for it, and go when it is over', () => { const r = new Raid(random(2)); r.send(3, true); for (let i = 0; i < 3600; i++) r.update(1 / 60, { x: 0, y: 0 }, ORBIT); expect(r.aliens).toHaveLength(4); for (let i = 0; i < 1800; i++) r.update(1 / 60, { x: 0, y: 0 }, { travelling: false, open: false }); expect(r.aliens).toHaveLength(0); });
  it('keeps the best result', () => expect(parse('{"version":1,"missions":{"titan":"gold","rescue":"silver"}}').missions).toEqual({ titan: 'gold', rescue: 'silver' }));
});
