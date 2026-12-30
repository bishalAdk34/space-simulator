import { describe, expect, it } from 'vitest';
import { Blockade, GOLD, LEGS, LULL, wave, WAVES, type Around } from '../../src/game/blockade';
import { DAMAGE, LANE, LEVELS, Raid, REPAIR, type Level } from '../../src/game/raid';
import { parse } from '../../src/save';
import { random } from '../../src/ship/material';

const DT = 1 / 60, IDLE: Around = { deep: false, there: false, left: 0, lost: false }, HOLD = { travelling: true, open: true, battle: true, planned: true };
/** Flies one trip after another. The pilot lines up with a target, shoots, and moves away from what is about to hit; without `fly` the hands stay off. */
function run(seed: number, level: Level, fly = true) {
  const r = new Raid(random(seed)), b = new Blockade(level); r.level = level; let hull = 1, t = 0; const took: number[] = [], hurt = LEGS.map(() => 0);
  for (; t < 1500 && !b.over; t += DT) {
    let x = 0, y = 0;
    if (fly) {
      for (const o of [...r.rocks.filter((k) => k.threat).map((k) => ({ ...k, s: k.size })), ...r.bolts.map((k) => ({ ...k, s: 0.5 })), ...r.aliens.filter((a) => a.dive === 'in').map((a) => ({ ...a, vz: a.vz!, s: 3 }))]) {
        const k = -o.z / o.vz; if (k < 0 || k > 0.9) continue; const dx = r.x - (o.x + o.vx * k), dy = r.y - (o.y + o.vy * k), d = Math.hypot(dx, dy) || 0.01, need = o.s + 4; if (d < need) { x += (dx / d + (Math.abs(dx) < 0.3 ? (r.x > 0 ? -1 : 1) : 0)) * (need - d); y += (dy / d) * (need - d); }
      }
      if (!x && !y && !r.lock && r.aliens.length) { const a = r.aliens.reduce((p, q) => (Math.abs(q.x - r.x) < Math.abs(p.x - r.x) ? q : p)); x = Math.sign(a.x - r.x); y = Math.sign(a.y - r.y) * 0.6; }
      const l = Math.max(1, Math.hypot(x, y)); x /= l; y /= l;
    }
    r.update(DT, { x, y }, { ...HOLD, battle: b.stage === 'fight' }, true, fly && !!r.lock);
    for (const e of r.events.splice(0)) { if (e === 'bolt' || e === 'rock') { hull -= DAMAGE[e] * LEVELS[level].damage; b.hits++; hurt[b.leg]++; } if (e === 'raider down') hull = Math.min(1, hull + REPAIR); }
    hull = Math.min(1, hull + DT / 120);
    b.update(DT, { deep: true, there: b.stage === 'clear', left: r.aliens.filter((a) => a.post).length, lost: hull <= 0 });
    for (const e of b.events.splice(0)) { if (e === 'wave' || e === 'mother') { const w = b.now; r.send(w.raiders, w.mother, w.darts, w.guns); } if (e === 'port' || e === 'won') { hull = 1; took.push(t); } }
  }
  return { b, r, t, took, hurt };
}
const many = (level: Level, fly = true) => { const all = Array.from({ length: 12 }, (_, i) => run(i + 1, level, fly)), mean = (f: (a: (typeof all)[0]) => number) => +(all.reduce((s, a) => s + f(a), 0) / all.length).toFixed(2); return { won: mean((a) => +(a.b.stage === 'won')), gold: mean((a) => +(a.b.medal === 'gold')), legs: mean((a) => a.b.leg), time: mean((a) => a.t), hits: mean((a) => a.b.hits), first: mean((a) => a.hurt[0]), last: mean((a) => a.hurt[3]) }; };

describe('running the blockade', () => {
  it('strikes once on every trip, wave after wave, and ends at the last stop', () => {
    const b = new Blockade('easy'), seen: string[] = []; b.update(99, IDLE); expect(b.stage).toBe('fly'); // nothing happens in orbit
    for (const l of LEGS) {
      b.update(LULL.quiet, { ...IDLE, deep: true }); for (let i = 0; i < l.waves.length; i++) { b.update(LULL.next, IDLE); expect(b.busy).toBe(true); b.update(1, { ...IDLE, left: 2, there: true }); expect(b.busy).toBe(true); b.update(1, IDLE); } b.update(LULL.last, IDLE);
      expect(b.stage).toBe('clear'); b.update(1, { ...IDLE, there: true }); seen.push(...b.events.splice(0));
    }
    expect(seen.filter((e) => e === 'ambush')).toHaveLength(LEGS.length); expect(seen.at(-1)).toBe('won'); expect(b.beaten).toBe(WAVES); expect(b.medal).toBe('gold');
  });
  it('gets harder from trip to trip and from level to level', () => {
    const might = (l: Level) => LEGS.map((g) => g.waves.reduce((s, w) => { const k = wave(w, l); return s + k.raiders + k.darts * 0.8 + k.guns * 3 + (k.mother ? 16 : 0); }, 0)); for (const l of ['easy', 'normal', 'hard'] as const) { const m = might(l); expect([...m].sort((a, b) => a - b)).toEqual(m); }
    expect(might('hard')[3]).toBeGreaterThan(might('normal')[3]); expect(might('normal')[3]).toBeGreaterThan(might('easy')[3]);
  });
  it('is taken up again from the last stop, for silver at best', () => { const b = Blockade.again('normal', { leg: 2, hits: 4, kills: 9, losses: 0 }); expect(b.trip.to).toBe('saturn'); b.leg = 3; b.stage = 'clear'; b.update(1, { ...IDLE, there: true }); expect(b.medal).toBe('silver'); const n = new Blockade('easy'); n.update(1, { ...IDLE, lost: true }); expect(n.events).toEqual(['lost']); expect(n.medal).toBeNull(); });
  it('can be won at every level, but not with hands off', () => {
    const e = many('easy'), n = many('normal'), h = many('hard'), idle = many('easy', false); if (process.env.SHOW) console.table({ e, n, h, idle });
    expect(e.won).toBeGreaterThan(0.9); expect(n.won).toBeGreaterThan(0.6); expect(h.won).toBeGreaterThan(0.2); expect(e.last).toBeGreaterThan(e.first); expect(idle.won).toBe(0); expect(e.gold).toBeGreaterThan(0.3); expect(h.gold).toBeLessThan(0.9);
  }, 60000);
  it('a dart dives at the ship: it hits one that stays, and misses one that moves', () => {
    const dive = (move: number) => { const r = new Raid(random(3)); r.send(0, false, 1); let hits = 0, dives = 0; for (let t = 0; t < 16; t += DT) { r.bolts = []; const inn = r.aliens.some((a) => a.dive === 'in' && a.z > -260); r.update(DT, { x: inn ? move : 0, y: 0 }, { travelling: false, open: false, battle: true }); for (const e of r.events.splice(0)) { if (e === 'rock') hits++; if (e === 'dive') dives++; } } return { hits, dives }; };
    expect(dive(0)).toEqual({ hits: 1, dives: 1 }); const away = dive(1); expect(away.hits).toBe(0); expect(away.dives).toBeGreaterThan(0);
  });
  it('a heavy ship’s row leaves room to slip through', () => { const r = new Raid(random(5)); r.send(0, false, 0, 1); for (let t = 0; t < 30 && r.bolts.length < 5; t += DT) r.update(DT, { x: 0, y: 0 }, { travelling: false, open: false, battle: true }); expect(r.bolts).toHaveLength(5); const at = r.bolts.map((b) => { const k = -b.z / b.vz; return [b.x + b.vx * k, b.y + b.vy * k]; }); for (let i = 1; i < 5; i++) expect(Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1])).toBeGreaterThan(7); expect(LANE.x).toBeGreaterThan(20); });
  it('no raiders come by chance on a planned trip, but rocks do', () => { const r = new Raid(random(7)); for (let t = 0; t < 60; t += DT) { r.update(DT, { x: 0, y: 0 }, { travelling: true, open: true, planned: true }); expect(r.aliens).toHaveLength(0); } expect(r.time).toBeGreaterThan(50); });
  it('keeps the best result', () => { expect(parse('{"version":1,"missions":{"blockade":"gold"}}').missions).toEqual({ blockade: 'gold' }); expect(GOLD.hits.hard).toBeGreaterThan(0); });
});
