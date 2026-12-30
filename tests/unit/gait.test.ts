import { expect, it } from 'vitest';
import { bounce, foot, REACH, STANDS, STEP } from '../../src/game/gait';
import { PACE } from '../../src/game/rescue';

const N = 2000, round = 2 * STEP;
it('a standing foot stays where it is on the ground', () => {
  for (let i = 1; i < N * STANDS - 1; i++) { const p = i / N, h = 0.5 / N; expect((foot(p + h).ahead - foot(p - h).ahead) / (2 * h * round)).toBeCloseTo(-PACE, 6); expect(foot(p).up).toBe(0); }
});
it('the body falls as things fall on the Moon while no foot stands', () => {
  const h = 1e-3; for (let p = 2 * STANDS + 0.01; p < 0.98; p += 0.01) expect((bounce(p + h) - 2 * bounce(p) + bounce(p - h)) / (h * STEP) ** 2).toBeCloseTo(-1.62, 4);
});
it('nothing jumps, and no leg is asked to stretch far', () => {
  for (let i = 0; i < N; i++) { const a = foot(i / N), b = foot(((i + 1) % N) / N); expect(Math.abs(a.ahead - b.ahead)).toBeLessThan(0.01); expect(Math.abs(a.up - b.up)).toBeLessThan(0.01); expect(Math.abs(a.heel - b.heel)).toBeLessThan(0.02); expect(Math.abs(a.ahead)).toBeLessThan(0.55); }
  expect(bounce(0)).toBeCloseTo(0, 9); expect(bounce(1)).toBeCloseTo(0, 9); expect(REACH).toBeGreaterThan(1.4); expect(REACH).toBeLessThan(2.2);
});
