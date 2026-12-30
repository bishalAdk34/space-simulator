import { describe, expect, it } from 'vitest';
import { type Clips, type Gait, pose } from '../../src/game/horde';

const CLIPS: Clips = { run: [0, 21], aim: [21, 31], air: [52, 2], death: [54, 29] }, ROWS = 83;
const who = { down: 0, y: 0, pace: 3, went: 0, own: 0.4, aim: null };
describe('the invaders on foot', () => {
  it('never ask for a pose outside their clips', () => {
    for (const s of [who, { ...who, pace: 0 }, { ...who, y: 3 }, { ...who, down: 0.01 }, { ...who, down: 8.9 }]) { const g: Gait = { into: 'aim', mix: 0 }; for (let i = 0; i < 200; i++) { const [a, b, k] = pose({ ...s, went: i * 0.31 }, g, 0.03, i * 0.03, CLIPS), [from, n] = CLIPS[g.into]!; expect(a).toBeGreaterThanOrEqual(0); expect(Math.ceil(a)).toBeLessThan(21); expect(b).toBeGreaterThanOrEqual(from); expect(Math.ceil(b)).toBeLessThan(from + n); expect(Math.ceil(b)).toBeLessThan(ROWS); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThanOrEqual(1); } }
  });
  it('run, stop to aim, and stay down once they fall', () => {
    const g: Gait = { into: 'air', mix: 1 }; for (let i = 0; i < 20; i++) pose(who, g, 0.03, 0, CLIPS); expect(g.mix).toBe(0);
    for (let i = 0; i < 20; i++) pose({ ...who, pace: 0 }, g, 0.03, 0, CLIPS); expect(g).toEqual({ into: 'aim', mix: 1 });
    let r = pose({ ...who, down: 0.1 }, g, 0.03, 0, CLIPS); expect(g.into).toBe('death'); r = pose({ ...who, down: 5 }, g, 0.2, 0, CLIPS); expect(r[1]).toBeGreaterThan(81.9); expect(r[2]).toBe(1);
  });
});
