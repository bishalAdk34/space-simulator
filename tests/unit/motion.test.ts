import { describe, expect, it } from 'vitest';
import { LANE, PUSH, Raid, TOP } from '../../src/game/raid';
import { Motion } from '../../src/ship/motion';
import { random } from '../../src/ship/material';
import { MAIN } from '../../src/sim/ship';
import { len, sub } from '../../src/math/vec';
import { setup } from './orbiter';

const GO = { travelling: true, open: false };
/** Holds a direction for some seconds and notes the motion of every frame. */
const slide = (r: Raid, x: number, seconds: number, dt = 1 / 60) => { const seen: { x: number; v: number; a: number }[] = []; for (let t = 0; t < seconds - 1e-9; t += dt) { r.update(dt, { x, y: 0 }, GO); seen.push({ x: r.x, v: r.vx, a: r.ax }); } return seen; };

describe('weight of the ship', () => {
  it('thrust builds up rather than starting at once, and stays within what there is', () => {
    const s = slide(new Raid(random(1)), 1, 0.5); expect(s[0].a).toBeLessThan(PUSH * 0.4); expect(s[0].a).toBeGreaterThan(0);
    for (let i = 1; i < s.length; i++) { expect(Math.abs(s[i].a)).toBeLessThanOrEqual(PUSH); expect(s[i].v).toBeLessThan(TOP * 1.05); }
  });
  it('drifts on when the key is let go, then stops', () => {
    const r = new Raid(random(1)); slide(r, 1, 0.3); const x = r.x; slide(r, 0, 0.1); expect(r.vx).toBeGreaterThan(5); slide(r, 0, 1.5); expect(r.x - x).toBeGreaterThan(2); expect(Math.abs(r.vx)).toBeLessThan(0.1);
  });
  it.each([1 / 144, 1 / 60, 1 / 20])('brakes before the edge of the lane instead of hitting it, frames of %f s', (dt) => {
    const r = new Raid(random(1)), s = slide(r, 1, 3, dt), at = s.findIndex((k) => k.x === LANE.x); expect(at).toBeGreaterThan(0); expect(s[at - 1].v).toBeLessThan(6);
    const q = new Raid(random(1)); slide(q, 1, 0.75, dt); const free = slide(q, 0, 2, dt), hit = free.findIndex((k) => k.x === LANE.x); if (hit > 0) expect(free[hit - 1].v).toBeLessThan(6);
  });
  it('the hull leans into a push, swings past level when it ends, and comes to rest', () => {
    const m = new Motion(), run = (s: number, p: number[], v: number[]) => { let low = 9, high = -9; for (let i = 0; i < s * 60; i++) { m.update(1 / 60, p, v); low = Math.min(low, m.roll); high = Math.max(high, m.roll); } return { low, high }; };
    m.update(1 / 60, [1, 0, 0], [0, 0]); expect(Math.abs(m.roll)).toBeLessThan(0.01); // heavy: hardly moved after one frame
    run(1, [1, 0, 0], [0.5, 0]); expect(m.roll).toBeLessThan(-0.2); expect(run(3, [0, 0, 0], [0, 0]).high).toBeGreaterThan(0.01); expect(m.moving).toBe(false);
  });
  it('swings the same at any frame rate', () => {
    const at = (fps: number) => { const m = new Motion(); for (let i = 0; i < fps * 0.5; i++) m.update(1 / fps, [1, 1, 1], [1, 1]); return [m.roll, m.pitch, m.yaw, ...m.offset]; };
    const a = at(120), b = at(20); a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 3)); expect(a.every(Number.isFinite)).toBe(true);
  });
  it('the main engine builds up and dies away, and the speed it gave stays', () => {
    const { s, run } = setup('earth', [1, 0, 0], 4e5), W = { push: [0, 0, 1] as [number, number, number], turn: [0, 0, 0] as [number, number, number] };
    run(1 / 60, W); expect(s.out.main).toBeGreaterThan(0); expect(s.out.main).toBeLessThan(0.3); run(1, W); expect(s.out.main).toBeCloseTo(1, 1); expect(s.kick[2]).toBeCloseTo(1, 1);
    const v = s.velocity; run(1 / 60); expect(s.out.main).toBeGreaterThan(0.5); run(2); expect(s.out.main).toBe(0); expect(len(sub(s.velocity, v))).toBeGreaterThan(MAIN * 0.05);
  });
});
