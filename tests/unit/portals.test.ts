import { describe, expect, it } from 'vitest';
import { BOMB, DOOR, FIELD, Ground, type Moves, RULES, SQUAD } from '../../src/game/ground';
import { OPENS, SHUTS, width } from '../../src/game/portal';
import { Raid } from '../../src/game/raid';
import { HELP, Siege } from '../../src/game/siege';
import { random } from '../../src/ship/material';
import { blips } from '../../src/ship/radar';

const IDLE: Moves = { x: 0, ahead: 0, run: false, jump: false, fire: false, scope: false }, DT = 1 / 30, ORBIT = { travelling: false, open: false, battle: true };
const begin = (level: 'easy' | 'normal' | 'hard' = 'normal') => { const g = new Ground(level, random(3)); g.land(1); g.leave(FIELD); return g; };
const run = (g: Ground, s: number, each?: () => void) => { const seen: string[] = []; for (let t = 0; t < s; t += DT) { g.hero.life = 1; g.update(DT, IDLE); seen.push(...g.events.splice(0)); each?.(); } return seen; };
const foes = (g: Ground) => g.walkers.filter((w) => w.kind === 'foe' && !w.down);

describe('portals in the streets', () => {
  it('open first, then let every invader and beast of the wave through at their own place, and close', () => {
    const g = begin(); while (!g.portals.length) run(g, DT); const n = g.portals.length, all = RULES.normal.waves[0] + n * RULES.normal.beasts, spots = g.portals.map((p) => ({ ...p })); expect(g.left).toBe(all); expect(n).toBeGreaterThan(1);
    const met = new Set<unknown>(); let wrong = 0; const seen = run(g, 14, () => { for (const w of foes(g)) if (!met.has(w)) { met.add(w); if (!spots.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < 4) || w.y) wrong++; } });
    expect(seen.filter((e) => e === 'tear')).toHaveLength(n); expect(met.size).toBe(all); expect(wrong).toBe(0); expect(g.portals).toHaveLength(0);
  });
  it('let nobody through before they are open', () => { const g = begin(); while (!g.portals.length) run(g, DT); const n = foes(g).length; run(g, OPENS - 0.1); expect(foes(g).length).toBe(n); });
  it('grow, stay and shrink to nothing', () => { expect(width(0, -1)).toBe(0); expect(width(OPENS, -1)).toBeCloseTo(1); expect(width(99, -1)).toBeCloseTo(1); expect(width(99, SHUTS)).toBe(0); });
  it('are shown on the round map', () => { const g = begin(); while (!g.portals.length) run(g, DT); run(g, 0.5); expect(blips(g).filter((b) => b.kind === 'portal').length).toBeGreaterThan(0); });
});
describe('calling for help on the ground', () => {
  it('brings soldiers down beside the hero, who follow and fight', () => {
    const g = begin(); run(g, 2.5); const calls = g.calls; expect(g.call()).toBe(true); expect(g.calls).toBe(calls - 1); expect(run(g, 11)).toContain('troops'); expect(g.troops).toBeGreaterThan(SQUAD.size / 2);
    g.walkers = g.walkers.filter((w) => w.kind !== 'foe'); g.portals = []; Object.assign(g.hero, { x: 0, z: 40 }); g.wave = 0; for (let i = 0; i < 300; i++) { g.walkers = g.walkers.filter((w) => w.kind !== 'foe'); g.portals = []; g.bombs = []; g.update(DT, IDLE); } for (const w of g.walkers) if (w.squad !== undefined && !w.down) expect(Math.hypot(w.x - g.hero.x, w.z - g.hero.z)).toBeLessThan(16);
  });
  it('works only so often, with a wait between two calls, and only while there is a fight', () => {
    const w = new Ground('normal', random(1)); expect(w.call()).toBe(false); const g = begin(); run(g, 1); let n = 0; for (let t = 0; t < 200; t += DT) { g.hero.life = 1; g.colony = 1; if (g.stage === 'fight' && g.call()) { n++; expect(g.call()).toBe(false); } g.update(DT, IDLE); } expect(n).toBe(RULES.normal.calls);
  });
});
describe('danger on the ground', () => {
  it('bombs are seen coming, hurt whoever stays and miss whoever leaves the ring', () => {
    for (const stays of [true, false]) { const g = begin(); run(g, 1); g.walkers = []; g.portals = []; Object.assign(g.hero, { x: 100, z: 60, life: 1 }); g.sky.duels.length = 0; g.bombs = [{ x: 100, z: 60, age: 0 }]; let hurt = 0; if (!stays) g.hero.x += BOMB.reach + 1; for (let t = 0; t < BOMB.falls + 0.2; t += DT) { g.walkers = []; g.update(DT, IDLE); hurt += g.events.splice(0).filter((e) => e === 'hurt').length; } expect(hurt).toBe(stays ? 1 : 0); expect(g.hero.life < 0.7).toBe(stays); }
  });
  it('fewer raiders overhead drop fewer bombs', () => { const count = (left: number) => { const g = begin(); run(g, 3); let n = 0; for (let t = 0; t < 60; t += DT) { g.hero.life = 1; g.colony = 1; g.sky.duels.forEach((d, i) => { if (i >= left) Object.assign(d, { gone: 0, prey: true, lost: 'front', pause: 99 }); }); g.update(DT, IDLE); n += g.events.splice(0).filter((e) => e === 'falling').length; } return n; }; expect(count(5)).toBeGreaterThan(count(1) * 2); expect(count(0)).toBe(0); });
  it('invaders at the door of the shelter wear the station down', () => { const g = begin(); run(g, 1); g.walkers = [{ ...g.walkers[0], kind: 'foe', x: DOOR.x, z: DOOR.z + 2, y: 0, life: 99, wait: 99, down: 0, goal: null }]; const was = g.colony; const seen = run(g, 3, () => { g.walkers = g.walkers.filter((w) => w.kind === 'foe'); }); expect(g.colony).toBeLessThan(was); expect(seen).toContain('breach'); });
});
describe('portals and help in the air', () => {
  it('raiders come out of a portal, which closes behind the last of them', () => {
    const r = new Raid(random(5)); r.send(4); expect(r.gates).toHaveLength(1); const g = r.gates[0]; for (const a of r.aliens) expect([a.x, a.y, a.z]).toEqual([g.x, g.y, g.z]); expect(r.aliens.every((a) => a.age <= -OPENS)).toBe(true);
    for (let i = 0; i < 60 * 6; i++) r.update(1 / 60, { x: 0, y: 0 }, ORBIT); expect(r.gates).toHaveLength(0); expect(r.aliens).toHaveLength(4); expect(r.aliens.every((a) => a.age > 0)).toBe(true); r.send(2, true); expect(r.gates).toHaveLength(2);
  });
  it('fresh ships take the places of those driven off, and the rest are patched up', () => {
    const r = new Raid(random(5)); r.join(3); r.wings[1].out = true; r.wings[0].life = 0.2; expect(r.relieve(2)).toBe(2); expect(r.wings).toHaveLength(4); expect(r.wings.every((w) => !w.out && w.life === 1)).toBe(true); r.relieve(2); expect(r.wings).toHaveLength(5); expect(r.relieve(2)).toBe(0);
  });
  it('can be called only in the battle, a few times, with a rest between', () => { const s = new Siege('normal'), F = { there: true, left: 1, mother: false, driven: 0, lost: false }; expect(s.call()).toBe(false); s.update(0, F); expect(s.call()).toBe(true); expect(s.call()).toBe(false); s.update(HELP.rest, F); expect(s.call()).toBe(true); s.update(HELP.rest, F); expect(s.call()).toBe(false); });
});
