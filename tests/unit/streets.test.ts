import { describe, expect, it } from 'vitest';
import { BOMB, FIELD, Ground, HOUSES, type Moves } from '../../src/game/ground';
import type { Level } from '../../src/game/raid';
import { step } from '../../src/game/hero';
import { Shouts } from '../../src/game/shouts';
import { random } from '../../src/ship/material';

const IDLE: Moves = { x: 0, ahead: 0, run: false, jump: false, fire: false, scope: false };
/** Fights the whole battle: hands off; shooting from one spot; or on the move, out of the way of bombs and beasts, backing off when badly hurt, with calls for help or without. */
function battle(seed: number, level: Level, play: false | 'stands' | 'alone' | 'helped', each?: (g: Ground) => void) {
  const g = new Ground(level, random(seed)); g.land(1); g.leave(FIELD); let t = 0, fled = 0;
  for (; t < 600 && g.stage === 'fight'; t += 1 / 30) {
    const h = g.hero, m = { ...IDLE };
    if (play) {
      const foes = g.walkers.filter((w) => w.kind === 'foe' && !w.down), to = foes.sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0] ?? { x: 0, z: 34 }, d = Math.hypot(to.x - h.x, to.z - h.z);
      const want = Math.atan2(h.x - to.x, h.z - to.z), by = Math.atan2(Math.sin(want - h.yaw), Math.cos(want - h.yaw)); h.yaw += Math.max(-0.09, Math.min(0.09, by)); h.pitch = -0.03;
      m.ahead = d > 25 ? 1 : 0; m.run = d > 45; m.x = play === 'stands' ? 0 : Math.sin(t * 2.2) > 0 ? 1 : -1; m.fire = !!g.lock && t % 1.4 < 0.8;
      if (play !== 'stands') {
        const s = Math.sin(h.yaw), c = Math.cos(h.yaw), away = (o: { x: number; z: number }) => { const x = h.x - o.x, z = h.z - o.z, l = Math.hypot(x, z) || 1; m.x = (c * x - s * z) / l; m.ahead = (-s * x - c * z) / l; m.run = true; m.fire = false; };
        const bomb = g.bombs.find((b) => Math.hypot(b.x - h.x, b.z - h.z) < BOMB.reach + 1 && b.age > 0.5); if (h.life < 0.35) fled = 3; fled -= 1 / 30;
        if (bomb) away(bomb); else if (fled > 0 && foes.length) away(to); else if (foes[0]?.beast && d < 6) { away(to); m.run = false; m.fire = !!g.lock; }
        if (play === 'helped' && g.left > 5) g.call();
      }
    }
    g.update(1 / 30, m); each?.(g); g.events.length = 0;
  }
  return { g, t };
}
/** A foot on the ground stays put while the body passes over it. */
const slide = (x: number, ahead: number, run: boolean) => { const g = new Ground('easy', random(2)); g.walkers = []; g.leave(FIELD); let worst = 0, was: { k: number; x: number; z: number; p: number } | null = null; for (let i = 0; i < 400; i++) { const px = g.hero.x, pz = g.hero.z; g.update(1 / 60, { ...IDLE, x, ahead, run }); const gone = Math.hypot(g.hero.x - px, g.hero.z - pz), s = step(g.hero.phase / 2 % 1, gone * 60); if (was && s.down && s.k > was.k && i > 90) worst = Math.max(worst, Math.abs(s.ahead - was.p + gone)); was = s.down ? { k: s.k, x: g.hero.x, z: g.hero.z, p: s.ahead } : null; } return { worst, g }; };
describe('the battle on the ground', () => {
  it.each([[1, 0, false], [-1, 0, false], [0, 1, true], [0, -1, false], [1, 1, true]])('feet do not slide going %d %d', (x, a, run) => { expect(slide(x, a, run).worst).toBeLessThan(0.004); });
  it('goes left on left, right on right, wherever the hero looks', () => { for (const yaw of [0, 1, 2.5, -2]) for (const x of [1, -1]) { const g = new Ground('easy', random(2)); g.leave({ x: 0, z: 120 }); g.hero.yaw = yaw; const { x: a, z: b } = g.hero; for (let i = 0; i < 30; i++) g.update(1 / 60, { ...IDLE, x }); expect(((g.hero.x - a) * Math.cos(yaw) - (g.hero.z - b) * Math.sin(yaw)) * x).toBeGreaterThan(0.8); expect(Math.abs((g.hero.x - a) * Math.sin(yaw) + (g.hero.z - b) * Math.cos(yaw))).toBeLessThan(0.05); } });
  it('one scoped round brings down an easy invader far away', () => { const g = new Ground('easy', random(2)); g.leave({ x: 100, z: 60 }); g.land(1); g.stage = 'fight'; const h = g.hero; Object.assign(h, { x: 100, z: 60, yaw: 0 }); const foe = { ...g.walkers[0], kind: 'foe' as const, x: 100, y: 0, z: -20, life: 3, pace: 0, down: 0, aim: null, wait: 99 }; g.walkers = [foe]; for (let i = 0; i < 30; i++) g.update(1 / 60, { ...IDLE, scope: true }); for (let i = 0; i < 60 && !foe.down; i++) { const e = g.eye(), d = Math.hypot(foe.x - e.x, foe.z - e.z); h.yaw = Math.atan2(e.x - foe.x, e.z - foe.z); h.pitch = Math.atan2(1.2 - e.y, d); g.update(1 / 60, { ...IDLE, scope: true, fire: i === 0 }); } expect(foe.down).toBeGreaterThan(0); });
  it.each([['easy', 4], ['normal', 3], ['hard', 1]] as const)('can be won on %s by someone who moves and calls for help', (level, least) => { expect([1, 2, 3, 4, 5].map((s) => battle(s, level, 'helped')).filter(({ g }) => g.stage === 'won').length).toBeGreaterThanOrEqual(least); }, 30000);
  it.each(['easy', 'normal', 'hard'] as const)('is lost on %s by standing still, shooting or not', (level) => { for (const s of [1, 2, 3]) { expect(battle(s, level, 'stands').g.stage).toBe('lost'); expect(battle(s, level, false).g.stage).toBe('lost'); } }, 30000);
  it('keeps everyone out of the houses and on the ground', () => {
    let broken = 0, deep = 0, low = 0;
    battle(7, 'normal', 'helped', (g) => { for (const w of [...g.walkers.filter((k) => !k.down), g.hero]) { if (!Number.isFinite(w.x + w.y + w.z + w.yaw)) broken++; low = Math.min(low, w.y); for (const [x, z, r] of HOUSES) deep = Math.max(deep, r - Math.hypot(w.x - x, w.z - z)); } const e = g.eye(); for (const [x, z, r] of HOUSES) deep = Math.max(deep, r - Math.hypot(e.x - x, e.z - z)); });
    expect(broken).toBe(0); expect(low).toBe(0); expect(deep).toBeLessThan(0.3);
  });
  it('people reach the shelter while the battle is in the air, and none of it counts yet', () => {
    const g = new Ground('normal', random(3)); for (let i = 0; i < 1800; i++) g.update(1 / 30, IDLE); expect(g.stage).toBe('watch'); expect(g.saved).toBeGreaterThan(10); expect(g.colony).toBe(1); expect(g.lost).toBe(0);
  });
  it('people are told to get inside, and no line comes twice running', () => { const g = new Ground('normal', random(5)), s = new Shouts(random(6)); g.land(1); g.leave({ x: 0, z: 40 }); const all: string[] = []; for (let i = 0; i < 60 * 30; i++) { g.update(1 / 30, IDLE); g.hero.life = 1; const k = s.update(1 / 30, g, null); if (k) { expect(k.loud).toBeGreaterThan(0); expect(k.loud).toBeLessThanOrEqual(1); all.push(k.text); } } expect(all.some((t) => /inside|dome/.test(t))).toBe(true); expect(all.length).toBeGreaterThan(6); expect(all.length).toBeLessThan(25); all.forEach((t, i) => { if (i) expect(t).not.toBe(all[i - 1]); }); });
  it('a jump floats long and comes down again', () => { const g = new Ground('easy', random(1)); g.leave(FIELD); let t = 0, top = 0; g.update(0.01, { ...IDLE, jump: true }); while (g.hero.y > 0) { g.update(0.01, IDLE); t += 0.01; top = Math.max(top, g.hero.y); } expect(top).toBeCloseTo(2.31, 1); expect(t).toBeCloseTo(3.7, 1); });
});
