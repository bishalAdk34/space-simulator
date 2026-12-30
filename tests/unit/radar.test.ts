import { describe, expect, it } from 'vitest';
import { Ground, type Walker } from '../../src/game/ground';
import { blips, RANGE } from '../../src/ship/radar';
import { random } from '../../src/ship/material';

/** The hero in the open looking along -z, and one walker beside them. */
function scene(x: number, z: number, yaw = 0, change: Partial<Walker> = {}) {
  const g = new Ground('normal', random(2)); g.leave({ x: 100, z: 60 }); Object.assign(g.hero, { x: 100, z: 40, yaw });
  g.walkers = [{ ...g.walkers[0], kind: 'foe', x: 100 + x, z: 40 + z, down: 0, ...change }]; return blips(g);
}
const foe = (all: ReturnType<typeof blips>) => all.find((b) => b.kind === 'foe')!;
describe('the radar', () => {
  it('puts what is ahead at the top and what is to the right on the right', () => {
    expect(foe(scene(0, -30))).toMatchObject({ ahead: 0.5, far: false }); expect(foe(scene(30, 0)).x).toBeCloseTo(0.5); expect(foe(scene(0, 30)).ahead).toBeCloseTo(-0.5);
  });
  it('turns with the hero, the same way as the walking does', () => {
    for (const yaw of [0.4, 1.7, -2.2]) { const s = Math.sin(yaw), c = Math.cos(yaw), b = foe(scene(-s * 24 + c * 12, -c * 24 - s * 12, yaw)); expect(b.ahead).toBeCloseTo(24 / RANGE); expect(b.x).toBeCloseTo(12 / RANGE); }
  });
  it('keeps far enemies on the rim, and leaves far people out', () => {
    const b = foe(scene(-300, 0)); expect(b.far).toBe(true); expect(b.x).toBeCloseTo(-1); expect(scene(-300, 0, 0, { kind: 'folk' }).some((k) => k.kind === 'folk')).toBe(false);
  });
  it('tells beasts from invaders, draws them last, and forgets the fallen', () => {
    const kinds = scene(5, 5, 0, { beast: true }).map((b) => b.kind); expect(kinds).toEqual(['door', 'ship', 'beast']); expect(scene(5, 5, 0, { down: 1 }).map((b) => b.kind)).toEqual(['door', 'ship']);
  });
});
