import { describe, expect, it } from 'vitest';
import { LINES, Shouts } from '../../src/game/shouts';
import { BITE, FIELD, Ground, type Moves, RULES, type Walker } from '../../src/game/ground';
import { type Clips, type Gait, pose } from '../../src/game/horde';
import { random } from '../../src/ship/material';

const IDLE: Moves = { x: 0, ahead: 0, run: false, jump: false, fire: false, scope: false };
/** The hero in the open, and one beast some metres in front. */
function meet(away: number, change: Partial<Walker> = {}) {
  const g = new Ground('normal', random(2)); g.leave({ x: 100, z: 60 }); g.stage = 'fight'; Object.assign(g.hero, { x: 100, z: 40, yaw: 0 });
  const beast: Walker = { ...g.walkers[0], kind: 'foe', beast: true, x: 100, y: 0, z: 40 - away, life: 4, pace: 0, down: 0, aim: null, goal: null, wait: 0, ...change }; g.walkers = [beast]; return { g, beast };
}
describe('the beasts', () => {
  it.each(['easy', 'normal', 'hard'] as const)('come out of every craft along with the invaders on %s, and never shoot', (level) => {
    const g = new Ground(level, random(4)); g.land(1); g.leave(FIELD); let most = 0, men = 0; const crafts = Math.ceil(RULES[level].waves[0] / 4);
    for (let i = 0; i < 30 * 16; i++) { g.update(1 / 30, IDLE); if (g.wave !== 1) continue; const foes = g.walkers.filter((w) => w.kind === 'foe'); most = Math.max(most, foes.filter((w) => w.beast).length); men = Math.max(men, foes.filter((w) => !w.beast).length); expect(foes.every((w) => !w.beast || w.burst === 0)).toBe(true); }
    expect(most).toBeGreaterThan(0); expect(most).toBeLessThanOrEqual(crafts * RULES[level].beasts); expect(men).toBeGreaterThan(0);
  });
  it('run up to the hero and bite, once for each bite', () => {
    const { g } = meet(20); let bites = 0, hurts = 0, t = 0; for (; t < 5 && !hurts; t += 1 / 60) { g.update(1 / 60, IDLE); for (const e of g.events.splice(0)) { if (e === 'snarl') bites++; if (e === 'hurt') hurts++; } }
    expect(hurts).toBe(1); expect(bites).toBe(1); expect(t).toBeGreaterThan(2); expect(g.hero.life).toBeCloseTo(1 - RULES.normal.bolt * BITE.bolts, 5);
    for (let i = 0; i < 50; i++) g.update(1 / 60, IDLE); expect(g.events.filter((e) => e === 'hurt')).toHaveLength(0);
  });
  it('miss whoever steps back in time', () => { const { g } = meet(2.3); g.update(1 / 60, IDLE); expect(g.events).toContain('snarl'); g.hero.z += 1.5; for (let i = 0; i < 40; i++) g.update(1 / 60, IDLE); expect(g.events).not.toContain('hurt'); });
  it('take far more hits than an invader, and come in packs', () => { for (const r of Object.values(RULES)) { expect(r.hide).toBeGreaterThanOrEqual(r.life * 1.5); expect(r.beasts).toBeGreaterThanOrEqual(3); } const g = new Ground('normal', random(4)); g.land(1); g.leave(FIELD); let seen: Walker | undefined; for (let i = 0; i < 480 && !seen; i++) { g.update(1 / 30, IDLE); seen = g.walkers.find((w) => w.beast); } expect(seen?.life).toBe(RULES.normal.hide); });
  it('are called out when they come from behind, but not from in front', () => {
    const heard = (yaw: number) => { const { g } = meet(10), s = new Shouts(() => 0.5), said: string[] = []; g.hero.yaw = yaw; for (let i = 0; i < 20; i++) { const t = s.update(1 / 60, g, null); if (t) said.push(t.text); } return said.filter((t) => (LINES.behind as readonly string[]).includes(t)); };
    expect(heard(0)).toHaveLength(0); expect(heard(Math.PI)).toHaveLength(1);
  });
  it('cannot bite through the hull of the ship', () => { const { g } = meet(2.3); g.update(1 / 60, IDLE); g.hero.out = false; for (let i = 0; i < 40; i++) g.update(1 / 60, IDLE); expect(g.hero.life).toBe(1); });
  it('show the hero which side the bite came from, wherever the hero looks', () => {
    for (const [yaw, side] of [[0, 0], [Math.PI / 2, Math.PI / 2], [-Math.PI / 2, -Math.PI / 2], [Math.PI, Math.PI]]) { const { g } = meet(2.2); g.hero.yaw = yaw; for (let i = 0; i < 40; i++) g.update(1 / 60, IDLE); expect(g.events).toContain('hurt'); expect(Math.cos(g.struckFrom - side)).toBeGreaterThan(0.99); }
  });
  it('bite the people of the station too', () => { const { g } = meet(60), folk: Walker = { ...g.walkers[0], kind: 'folk', beast: false, x: 100, z: -23, life: 2, goal: { x: 100, z: -23 } }; g.walkers.push(folk); for (let i = 0; i < 120 && !folk.down; i++) g.update(1 / 60, IDLE); expect(folk.down).toBeGreaterThan(0); expect(g.lost).toBe(1); });
  it('fall to the rifle and count', () => { const { g, beast } = meet(18); for (let i = 0; i < 200 && !beast.down; i++) g.update(1 / 60, { ...IDLE, fire: true }); expect(beast.down).toBeGreaterThan(0); expect(g.kills).toBe(1); });
  it('show the bite while it lasts, inside its clip', () => {
    const clips: Clips = { run: [0, 17], aim: [17, 51], bite: [68, 21], air: [89, 2], death: [91, 13] }, g: Gait = { into: 'aim', mix: 0 }, w = { down: 0, y: 0, pace: 0, went: 0, own: 0.4, aim: null };
    for (let t = 0; t < BITE.lasts; t += 0.03) { const r = pose({ ...w, bite: t }, g, 0.03, t, clips); expect(g.into).toBe('bite'); expect(r[1]).toBeGreaterThanOrEqual(68); expect(Math.ceil(r[1])).toBeLessThan(89); }
    pose({ ...w, bite: BITE.lasts }, g, 0.03, 0, clips); expect(g.into).toBe('aim');
  });
});
