import { describe, expect, it } from 'vitest';
import { Ground, RULES, type Craft, type Moves } from '../../src/game/ground';
import { Sky } from '../../src/game/sky';
import { random } from '../../src/ship/material';

const IDLE: Moves = { x: 0, ahead: 0, run: false, jump: false, fire: false, scope: false }, DT = 1 / 60;
/** On foot in the open, launcher in hand, with nobody about. */
const ready = () => { const g = new Ground('normal', random(4)); g.land(1); g.leave({ x: 0, z: 120 }); g.walkers = []; g.arm('rocket'); g.update(DT, IDLE); g.events.length = 0; return g; };
const look = (g: Ground, c: Craft) => { const p = g.spot(c), e = g.eye(); if (!p) return; g.hero.yaw = Math.atan2(e.x - p.x, e.z - p.z); g.hero.pitch = Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)); };
const tear = (g: Ground, load = 9) => { const p = { x: 20, y: 3.2, z: 80, age: 3, load, let: 99, beasts: 2, life: RULES.normal.gate, hurt: 0, shut: -1 }; g.portals = [p]; return p; };

describe('rockets', () => {
  it('crack a portal and, after enough of them, destroy it with everyone still behind it', () => {
    const g = ready(), d = tear(g); let t = 0; const seen: string[] = [];
    for (; t < 20 && !g.closed; t += DT) { look(g, d); g.hero.life = 1; g.update(DT, { ...IDLE, fire: g.hero.hold === 1 && Math.floor(t * 4) % 2 === 0 }); seen.push(...g.events.splice(0)); }
    expect(seen.filter((e) => e === 'crack')).toHaveLength(RULES.normal.gate - 1); expect(seen).toContain('portal down'); expect(g.aboard).toBe(9); expect(g.kills).toBe(0); expect(g.left).toBe(0);
    for (let i = 0; i < 90; i++) g.update(DT, IDLE); expect(g.portals).toHaveLength(0);
  });
  it('bring down the raiders of the duels overhead, which then fall and are replaced', () => {
    let hits = 0; for (const i of [0, 1, 2, 3, 4]) {
      const g = ready(), d = g.sky.duels[i]; g.portals = []; d.until = 1e9; for (let t = 0; t < 14 && !g.downed; t += DT) { g.portals = []; look(g, d); g.hero.life = 1; g.update(DT, { ...IDLE, fire: g.hero.hold === 1 && Math.floor(t * 4) % 2 === 0 }); }
      if (!g.downed) continue; hits++; expect(g.sky.wrecks.some((w) => w.foe)).toBe(true);
    }
    expect(hits).toBeGreaterThanOrEqual(4);
  });
  it('fly one for each pull of the trigger, and only when loaded', () => {
    const g = ready(); g.hero.pitch = 1; let n = 0; const run = (s: number, fire: boolean) => { for (let t = 0; t < s; t += DT) { g.update(DT, { ...IDLE, fire }); n += g.events.splice(0).filter((e) => e === 'launch').length; } };
    run(4, true); expect(n).toBe(1); run(0.1, false); run(0.1, true); expect(n).toBe(2); run(0.1, false); run(1, true); expect(n).toBe(2);
  });
  it('burst on the ground among invaders', () => {
    const g = ready(), h = g.hero; Object.assign(h, { yaw: 0, pitch: -0.1 }); g.update(DT, IDLE); g.sky.duels.length = 0; g.portals = [];
    const e = g.eye(), far = e.y / Math.sin(0.1), foe = { kind: 'foe' as const, x: e.x + 2, y: 0, z: e.z - far, vy: 0, yaw: 0, pace: 0, went: 0, life: 4, hurt: 0, down: 0, wait: 99, burst: 0, aim: null, goal: null, own: 0.5 }; g.walkers = [foe];
    g.update(DT, { ...IDLE, fire: true }); for (let t = 0; t < 2 && !g.kills; t += DT) g.update(DT, IDLE); expect(g.kills).toBe(1); expect(g.rockets).toHaveLength(0);
  });
  it('leave the rifle as it was, and nothing fires on changing over', () => { const g = ready(); expect(g.arm('rifle')).toBe(true); expect(g.arm('rifle')).toBe(false); g.update(DT, { ...IDLE, fire: true }); expect(g.shots.some((s) => s.mine)).toBe(true); g.arm(); g.update(DT, { ...IDLE, fire: true }); expect(g.rockets).toHaveLength(0); });
});
describe('the sky', () => {
  it('goes on by itself without filling up', () => { const s = new Sky(random(1)); let booms = 0, most = 0; for (let t = 0; t < 300; t += 1 / 30) { s.update(1 / 30, () => booms++); most = Math.max(most, s.wrecks.length); for (const d of s.duels) { const p = s.raider(d); if (p) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); } } expect(booms).toBeGreaterThan(40); expect(most).toBeLessThan(8); });
});
