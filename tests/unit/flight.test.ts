import { describe, expect, it } from 'vitest';
import { len, sub } from '../../src/math/vec';
import { Pace } from '../../src/pace';
import { Clock } from '../../src/sim/clock';
import { solarSystem } from '../../src/sim/ephemeris';
import { meter } from '../../src/sim/exposure';

const T = Date.parse('2026-12-28T12:00:00Z');

describe('clock', () => {
  it('stays on the true path between the moments it works out', () => {
    const c = new Clock(T);
    for (let i = 0; i < 100; i++) c.advance(0.173);
    const truth = solarSystem(new Date(c.time));
    for (const id of ['earth', 'moon']) expect(len(sub(c.states.get(id)!.position, truth.get(id)!.position))).toBeLessThan(0.002); // 2 m
    expect(len(sub(c.states.get('earth')!.axes.x, truth.get('earth')!.axes.x))).toBeLessThan(1e-6);
  });
  it('does not jump when it moves to the next stretch, or when time is sped up', () => {
    const c = new Clock(T);
    let last = c.states.get('moon')!.position, seen = 0;
    for (let i = 0; i < 1500; i++) {
      if (i === 700) c.warp = 100;
      c.advance(1 / 60);
      const p = c.states.get('moon')!.position, v = len(sub(p, last)) * 60 / c.warp;
      last = p; seen++;
      expect(v).toBeGreaterThan(25); expect(v).toBeLessThan(35); // Earth's 30 km/s give or take the Moon's 1
    }
    expect(seen).toBe(1500);
  });
});

describe('light meter', () => {
  it('leaves night darker on screen than day', () => {
    const shown = (l: number) => l * meter(1, [{ solidAngle: 1, luminance: l }]);
    expect(shown(1e4)).toBeCloseTo(0.55, 2);
    expect(shown(0.05)).toBeCloseTo(0.275, 2);
  });
});

describe('resolution keeper', () => {
  const run = (p: Pace, dt: number, n: number) => { for (let i = 0; i < n; i++) p.frame(dt); };
  it('steps down when slow, holds when fast, and ignores loading pauses', () => {
    const p = new Pace();
    run(p, 1 / 60, 200); expect(p.scale).toBe(1);
    run(p, 0.5, 100); expect(p.scale).toBe(1);
    run(p, 1 / 40, 40); expect(p.scale).toBeLessThan(1);
    p.reset(); expect(p.scale).toBe(1);
  });
  it('tries full size again later', () => {
    const p = new Pace();
    run(p, 1 / 40, 40); run(p, 1 / 60, 60 * 12); expect(p.scale).toBe(1);
  });
});
