import { describe, expect, it } from 'vitest';
import { DAMAGE, LANE, LEVELS, Raid, REPAIR, type Level } from '../../src/game/raid';
import { random } from '../../src/ship/material';

const GO = { travelling: true, open: true }, STILL = { x: 0, y: 0 };
type Pilot = (r: Raid) => { x: number; y: number };
function trip(seed: number, seconds: number, fly: Pilot, dt = 1 / 60, fire = false, level: Level = 'hard') {
  const r = new Raid(random(seed)), n = { rock: 0, bolt: 0, aliens: 0, fire: 0 };
  r.level = level;
  for (let t = 0; t < seconds; t += dt) { r.update(dt, fly(r), GO, true, fire); for (const e of r.events.splice(0)) if (e in n) n[e as keyof typeof n]++; }
  return { r, n };
}
/** Slides away from whatever is about to hit, as a player would. */
const careful: Pilot = (r) => {
  let x = -r.x * 0.01, y = -r.y * 0.01;
  for (const o of [...r.rocks.map((k) => ({ ...k, s: k.size })), ...r.bolts.map((k) => ({ ...k, s: 0.5 }))]) {
    const t = -o.z / o.vz; if (t < 0 || t > 1.6) continue;
    const dx = r.x - (o.x + o.vx * t), dy = r.y - (o.y + o.vy * t), d = Math.hypot(dx, dy) || 1e-3, need = o.s + 5;
    if (d < need) { const w = (need - d) / need / (0.2 + t); x += (dx / d) * w; y += (dy / d) * w; }
  }
  const l = Math.hypot(x, y); return l < 0.15 ? STILL : { x: x / l, y: y / l };
};

/** A beginner: sees only what is close, one key at a time, a third of a second late, and looks away now and then. */
const beginner = (seed: number): Pilot => {
  const rnd = random(seed + 500), late: { x: number; y: number }[] = []; let away = 0;
  return (r) => {
    if (away > 0) away -= 1 / 60; else if (rnd() < 0.004) away = 1.2;
    let want = STILL as { x: number; y: number };
    if (away <= 0) for (const o of [...r.rocks.filter((k) => k.threat), ...r.bolts]) { const t = -o.z / o.vz; if (t < 0 || t > 1.8) continue; const dx = r.x - (o.x + o.vx * t), dy = r.y - (o.y + o.vy * t); want = Math.abs(dx) > Math.abs(dy) ? { x: (Math.abs(r.x) > 24 ? -r.x : dx) > 0 ? 1 : -1, y: 0 } : { x: 0, y: (Math.abs(r.y) > 15 ? -r.y : dy) > 0 ? 1 : -1 }; break; }
    late.push(want); return late.length > 20 ? late.shift()! : STILL;
  };
};
/** Share of 65-second trips survived, and hull left on average. */
function chances(level: Level, pilot: (seed: number) => Pilot, fire = false) {
  let alive = 0, left = 0; const N = 40;
  for (let s = 1; s <= N; s++) {
    const r = new Raid(random(s)), fly = pilot(s); r.level = level; let hull = 1;
    for (let t = 0; t < 65 && hull > 0; t += 1 / 60) { r.update(1 / 60, fly(r), GO, true, fire); hull = Math.min(1, hull + 1 / 60 / 120); for (const e of r.events.splice(0)) { if (e === 'rock' || e === 'bolt') hull -= DAMAGE[e] * LEVELS[level].damage; if (e === 'raider down') hull = Math.min(1, hull + REPAIR); } }
    if (hull > 0) { alive++; left += hull; }
  }
  return { alive: alive / N, left: left / Math.max(1, alive) };
}

describe('raid', () => {
  it('a beginner gets to the Moon on easy, and each level is harder than the last', () => {
    const [e, n, h] = (['easy', 'normal', 'hard'] as const).map((l) => chances(l, beginner));
    expect(e.alive).toBeGreaterThan(0.95); expect(n.alive).toBeGreaterThan(0.6); expect(n.alive).toBeLessThanOrEqual(e.alive); expect(h.alive).toBeLessThan(n.alive);
  });
  it('the pilot can move the guns from one target to the next', () => {
    const { r } = trip(3, 17, careful); expect(r.aliens.length).toBe(2); expect(r.next()).toBe(true); const a = r.picked; expect(r.next()).toBe(true); r.update(1 / 60, STILL, GO); const first = r.lock; r.next(); r.update(1 / 60, STILL, GO); expect(r.lock).not.toBe(first); expect(a).not.toBeNull();
    const l = r.picked!; r.aliens = r.aliens.filter((k) => k !== l); r.rocks = r.rocks.filter((k) => k !== l); r.update(1 / 60, STILL, GO); expect(r.picked).toBeNull();
  });
  it('sitting still gets hit; dodging mostly does not', () => {
    let still = 0, safe = 0;
    for (let s = 1; s <= 8; s++) { const a = trip(s, 60, () => STILL).n, b = trip(s, 60, careful).n; still += a.rock + a.bolt; safe += b.rock + b.bolt; }
    expect(still / 8).toBeGreaterThan(6); expect(safe / 8).toBeLessThan(3);
  });
  it('aliens come, shoot and leave', () => { const { r, n } = trip(3, 24, careful); expect(n.aliens).toBe(1); expect(n.fire).toBeGreaterThan(5); for (let i = 0; i < 1200; i++) r.update(1 / 60, STILL, { travelling: true, open: false }); expect(r.aliens).toHaveLength(0); });
  it('stays in its lane and comes back to the middle after the trip', () => {
    const { r } = trip(2, 5, () => ({ x: 1, y: 1 })); expect(r.x).toBe(LANE.x); expect(r.y).toBe(LANE.y);
    for (let i = 0; i < 600; i++) r.update(1 / 60, STILL, { travelling: false, open: false }); expect(Math.hypot(r.x, r.y)).toBeLessThan(0.5); expect(r.power).toBe(0);
  });
  it('left, right, up and down go the right way', () => { expect(trip(1, 1, () => ({ x: 1, y: 0 })).r.x).toBeGreaterThan(5); expect(trip(1, 1, () => ({ x: -1, y: 0 })).r.x).toBeLessThan(-5); expect(trip(1, 1, () => ({ x: 0, y: 1 })).r.y).toBeGreaterThan(5); });
  it('nothing fast slips through at a low frame rate', () => { const a = trip(5, 60, () => STILL, 1 / 60).n.rock, b = trip(5, 60, () => STILL, 1 / 12).n.rock; expect(b).toBeGreaterThan(a * 0.5); });
  it('guns bring raiders down for a pilot who lines up, and not for one who never moves', () => {
    const hunt: Pilot = (r) => { const a = r.aliens.find((k) => k.age > 1); if (!a) return careful(r); const x = (a.x - r.x) / 8, y = (a.y - r.y) / 8, l = Math.max(1, Math.hypot(x, y)); return { x: x / l, y: y / l }; };
    let hits = 0, idle = 0; for (let s = 1; s <= 6; s++) { hits += trip(s, 60, hunt, 1 / 60, true).r.tally.raiders; idle += trip(s, 60, () => STILL, 1 / 60, true).r.tally.raiders; }
    expect(hits / 6).toBeGreaterThan(2.5); expect(idle).toBeLessThan(hits * 0.8);
  });
  it('a raider brought down blows up once, and the fire goes out', () => {
    const r = new Raid(random(1)), dead = { x: 0, y: 0, z: -100, age: 5, seat: 0, wait: 99, leaving: false, roll: 0, vx: 0, vy: 0, life: 1, hurt: 0 };
    r.update(1 / 60, STILL, GO); r.aliens = [dead]; let downs = 0, most = 0;
    for (let i = 0; i < 60; i++) { r.update(1 / 60, STILL, GO, true, true); downs += r.events.splice(0).filter((e) => e === 'raider down').length; most = Math.max(most, r.bursts.filter((b) => b.blast).length); }
    expect(downs).toBe(1); expect(most).toBe(1); for (let i = 0; i < 180; i++) r.update(1 / 60, STILL, { travelling: false, open: false }); expect(r.bursts).toHaveLength(0);
  });
  it('a rock still on its way when the drive stops strikes with a knock, not in silence, and does no harm', () => {
    const rock = { x: 0, y: 0, z: -100, vx: 0, vy: 0, vz: 150, size: 4, shape: 0, turn: 0, rate: 0, ax: 0, ay: 0, threat: false, life: 9 }, r = new Raid(random(1)), seen: string[] = [];
    r.update(1 / 60, STILL, GO); r.rocks = [{ ...rock }]; for (let i = 0; i < 90; i++) { r.update(1 / 60, STILL, { travelling: false, open: false }); seen.push(...r.events.splice(0)); }
    expect(seen.filter((e) => e === 'knock')).toHaveLength(1); expect(seen).not.toContain('rock'); expect(r.rocks).toHaveLength(0);
  });
  it('two rocks close together are both felt, but only the first does harm', () => {
    const rock = (z: number) => ({ x: 0, y: 0, z, vx: 0, vy: 0, vz: 150, size: 4, shape: 0, turn: 0, rate: 0, ax: 0, ay: 0, threat: false, life: 9 }), r = new Raid(random(1)), seen: string[] = [];
    r.rocks = [rock(-60), rock(-90)]; for (let i = 0; i < 60; i++) { r.update(1 / 60, STILL, GO); seen.push(...r.events.splice(0)); }
    expect(seen.filter((e) => e === 'rock' || e === 'knock')).toEqual(['rock', 'knock']);
  });
  it('counts points', () => { const { r } = trip(4, 60, careful, 1 / 60, true), t = r.tally; expect(t.rocks).toBeGreaterThan(0); expect(t.score).toBe(t.raiders * 100 + t.rocks * 20 + t.dodged * 5); });
  it('shots leave from the guns of the ship, left and right in turn', () => {
    const r = new Raid(); r.gun = [2, -0.3, 1]; const seen: number[] = [];
    for (let i = 0; i < 60; i++) { const n = r.shot.count; r.update(1 / 60, { x: 0, y: 0 }, { travelling: true, open: false }, true, true); if (r.shot.count === n) continue; const o = r.shots.at(-1)!, t = o.age; seen.push(r.shot.side); expect(r.shot.age).toBe(0); expect(o.x - o.vx * t).toBeCloseTo(r.shot.side * 2, 6); expect(o.y - o.vy * t).toBeCloseTo(-0.3, 6); expect(o.z - o.vz * t).toBeCloseTo(1, 6); }
    expect(seen.length).toBeGreaterThan(5); seen.slice(1).forEach((v, i) => expect(v).toBe(-seen[i]));
  });
  it('shots do not slip through at a low frame rate', () => { const a = trip(4, 60, careful, 1 / 60, true).r.tally.rocks, b = trip(4, 60, careful, 1 / 12, true).r.tally.rocks; expect(b).toBeGreaterThan(a * 0.4); });
  it('guns overheat when held and cool again', () => { const { r } = trip(1, 3.5, () => STILL, 1 / 60, true); let hot = r.hot; for (let i = 0; i < 300 && !hot; i++) { r.update(1 / 60, STILL, GO, true, true); hot = r.hot; } expect(hot).toBe(true); for (let i = 0; i < 180; i++) r.update(1 / 60, STILL, GO); expect(r.hot).toBe(false); expect(r.heat).toBeLessThan(0.1); });
  it('switched off there is nothing to dodge', () => { const r = new Raid(random(1)); for (let i = 0; i < 3000; i++) r.update(1 / 60, STILL, GO, false); expect(r.rocks.length + r.aliens.length + r.bolts.length).toBe(0); expect(r.power).toBeGreaterThan(0.99); });
});
