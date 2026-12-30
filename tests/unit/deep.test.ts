import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { body } from '../../src/data/bodies';
import { ALL_GALAXIES, FAR, GALAXIES, HOLES, MILKY_AXES, tipped } from '../../src/data/deep';
import { parseStars, starPosition } from '../../src/data/stars';
import { add, angle, dot, fromRaDec, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { homely, outside } from '../../src/render/deep';
import { roundVolume } from '../../src/render/galaxy';
import { Clock } from '../../src/sim/clock';
import { LocalWorld, yearOf } from '../../src/sim/galaxy';
import { apparentMag } from '../../src/sim/photometry';
import { at } from '../../src/sim/position';
import { clockRate, holeOrbit, horizon, shadowAngle, SHADOW, tideRadius, trace } from '../../src/sim/relativity';
import { arrivalHeight, cruiseFloor, HANDS_OFF, Ship } from '../../src/sim/ship';
import { AU_KM, C_KM_S, DEG, LY_KM, PC_KM } from '../../src/sim/units';
import { galaxy } from './catalogue';

const T = Date.parse('2026-12-28T12:00:00Z');
function setup(near: string, out: V3, height: number) {
  const clock = new Clock(T), s = new Ship(), w: LocalWorld = new LocalWorld(clock, galaxy, () => s.position, (b) => b.equatorialRadius, () => 0), p = w.position(near);
  s.put(at(add(p.offset, mul(unit(out), body(near).equatorialRadius + height)), p.anchor), w);
  const step = (dt = 1 / 60) => { const a = w.states.get(s.home)!.position; clock.advance(dt); s.position = { anchor: s.position.anchor, offset: add(s.position.offset, sub(w.states.get(s.home)!.position, a)) }; s.step(dt, clock.warp, HANDS_OFF, w); };
  return { clock, s, w, step };
}

describe('light near a black hole', () => {
  it('has the horizon where Schwarzschild puts it', () => { expect(horizon(body('sun').gm)).toBeCloseTo(2.953, 2); expect(body('m87hole').meanRadius / AU_KM).toBeCloseTo(128.3, 0); });
  it.each([2, 5, 15, 200, 3000])('is swallowed exactly inside the shadow, from %f horizon radii', (d) => {
    const edge = shadowAngle(d); for (const step of [0.1, 12 / 72]) { expect(trace(d, edge * 0.995, step)).toBeNull(); expect(trace(d, Math.min(3.1, edge * 1.005), step)).not.toBeNull(); }
  });
  it('bends by 4GM/bc² when it passes far out, twice Newton’s value', () => {
    // An eye far away, a ray passing at 1000 radii: the whole bend is 2 / 1000 radians.
    const d = 1e6, b = 1000, off = Math.asin(b / d * Math.sqrt(1 - 1 / d)); expect((off - trace(d, off)!) / (2 / b)).toBeCloseTo(1, 1);
    expect(((2 * horizon(body('sun').gm)) / body('sun').meanRadius / DEG) * 3600).toBeCloseTo(1.75, 1); // Eddington 1919
  });
  it('gives M87* and Sagittarius A* the shadows that telescopes measured', () => { // across, in millionths of an arcsecond; the rings seen are 42 and 51.8 wide, about a tenth wider
    const across = (id: string) => { const h = HOLES.find((k) => k.id === id)!; return ((2 * SHADOW * h.meanRadius) / (h.sky[2] * PC_KM) / DEG) * 3600e6; };
    expect(across('m87hole')).toBeGreaterThan(36); expect(across('m87hole')).toBeLessThan(43); expect(across('sgra')).toBeGreaterThan(48); expect(across('sgra')).toBeLessThan(54);
  });
  it('slows clocks: on a circular orbit by the square root of 1 - 1.5 / r', () => { const { gm, meanRadius: R } = body('sgra'); for (const r of [4, 15, 100]) expect(clockRate(gm, r * R, holeOrbit(gm, r * R))).toBeCloseTo(Math.sqrt(1 - 1.5 / r), 6); });
});

describe('stars round black holes', () => {
  it('S2 swings past at the measured distance and speed (GRAVITY 2018: 120 AU, over 7,650 km/s)', () => {
    const rel = (t: number) => { const s = galaxy.states('sgra', t); return sub(s.get('s2')!.position, s.get('sgra')!.position); };
    const t0 = T - (yearOf(T) - 2018.3789) * 365.25 * 864e5; expect(len(rel(t0)) / AU_KM).toBeCloseTo(119.5, -1);
    expect(len(sub(rel(t0 + 36e5), rel(t0 - 36e5))) / 7200).toBeGreaterThan(7500); expect(len(sub(rel(t0 + 36e5), rel(t0 - 36e5))) / 7200).toBeLessThan(7900);
  });
  it.each([['sgra', 's2', 16.0455 * 365.25], ['gaiabh1', 'bh1star', 185.59]])('the period of %s’s star follows from the masses', (h, s, days) => {
    const P = days * 86400, gm = body(h).gm + body(s).gm; let most = 0, least = Infinity; for (let k = 0; k < 2000; k++) { const q = galaxy.states(h, T + (k / 2000) * P * 1000), r = len(sub(q.get(s)!.position, q.get(h)!.position)); most = Math.max(most, r); least = Math.min(least, r); }
    const a = (most + least) / 2; expect((2 * Math.PI * Math.sqrt(a ** 3 / gm)) / P).toBeGreaterThan(0.98); expect((2 * Math.PI * Math.sqrt(a ** 3 / gm)) / P).toBeLessThan(1.02);
  });
});

describe('galaxies', () => {
  it('look from the Sun as bright as they are measured to be', () => { for (const [id, v] of [['andromeda', 3.4], ['triangulum', 5.7], ['whirlpool', 8.4], ['sombrero', 8], ['m87', 8.6], ['lmc', 0.4]] as const) { const g = GALAXIES.find((k) => k.id === id)!; expect(Math.abs(apparentMag(g.shape.absMag, g.sky[2]) - v), id).toBeLessThan(0.6); } }); // some light is lost to dust on the way
  it('are tipped as seen: Andromeda nearly edge-on, its long axis to the north-east, its near side to the north-west', () => {
    const d = fromRaDec(10.6847, 41.269), { x, y, z } = tipped(10.6847, 41.269, 77, 38, 128); expect(Math.abs(angle(z, mul(d, -1)) / DEG - 77)).toBeLessThan(0.01); expect(Math.abs(dot(x, z)) + Math.abs(dot(x, y))).toBeLessThan(1e-9);
    expect(x[2]).toBeGreaterThan(0); const near = unit(sub(mul(d, -1), mul(z, dot(z, mul(d, -1))))), sky = sub(near, mul(d, dot(near, d))); expect(sky[2]).toBeGreaterThan(0);
  });
  it('the Sun lies in the flat of the Milky Way, on its x axis, as the arms are counted from', () => { const c = GALAXIES[0], s = mul(fromRaDec(c.sky[0], c.sky[1]), -c.sky[2]); expect(dot(s, MILKY_AXES.x)).toBeGreaterThan(8270); expect(Math.abs(dot(s, MILKY_AXES.z))).toBeLessThan(30); });
  it('our own sky holds near home only, and is a long exposure only outside', () => {
    expect(homely(0)).toBe(1); expect(homely(480)).toBe(1); expect(homely(8277)).toBe(0); const g = GALAXIES[0], R = g.equatorialRadius;
    expect(outside(g, mul(g.axes.x, 0.54 * R))).toBe(0); expect(outside(g, mul(g.axes.z, 2.5 * R))).toBe(1);
  });
  it('the round part’s light adds up', () => { const plain = roundVolume(1, 1e-3 + 100, 2.5, 1, false); expect(plain / ((4 * Math.PI) / 3)).toBeCloseTo(1, 1); }); // Plummer's ball: (1 + r^2)^-2.5
  it.runIf(existsSync('public/data/galaxies.bin'))('the catalogue crowds round M87, in the Virgo Cluster', () => {
    const f = readFileSync('public/data/galaxies.bin'), c = parseStars(f.buffer.slice(f.byteOffset, f.byteOffset + f.length) as ArrayBuffer), m = GALAXIES.find((g) => g.id === 'm87')!, v = mul(fromRaDec(m.sky[0], m.sky[1]), 16.8);
    const within = (p: V3) => { let n = 0; for (let i = 0; i < c.real; i++) if (len(sub(starPosition(c, i), p)) < 2) n++; return n; }; expect(c.real).toBeGreaterThan(42000); expect(within(v)).toBeGreaterThan(80); expect(within(mul(v, -1))).toBeLessThan(20);
  });
});

describe('flying there', () => {
  it.each([...FAR.map((b) => ['earth', b.id]), ['earth', 's2'], ['andromeda', 'm87hole'], ['sgra', 's2'], ['s2', 'sgra'], ['m87', 'earth'], ['gaiabh1', 'bh1star'], ['milkyway', 'andromeda'], ['sgra', 'earth']])('%s to %s: arrives in one piece', (from, to) => {
    const { s, w, step } = setup(from, [0.2, -1, 0.4], from === 'earth' ? 20000 : arrivalHeight(body(from))); s.goTo(to); const seen: string[] = []; let t = 0;
    while (s.pilot && t < 300) { step(1 / 30); t += 1 / 30; for (const e of s.events.splice(0)) seen.push(e.kind); }
    expect(seen.at(-1)).toBe('arrived'); expect(s.home).toBe(to); expect(s.hull.lost).toBeNull(); expect(s.hull.sound).toBeGreaterThan(0.99); expect(Math.abs(s.nearest.height / arrivalHeight(body(to)) - 1)).toBeLessThan(0.06); expect(t).toBeLessThan(200);
    for (let i = 0; i < 600; i++) step(1 / 30); expect(Math.abs((len(w.to(to, s.position)) - body(to).meanRadius) / arrivalHeight(body(to)) - 1)).toBeLessThan(0.08); expect(s.hull.sound).toBeGreaterThan(0.99);
  }, 60000);
  it('the Milky Way is reached above its disc', () => { const { s, w, step } = setup('earth', [0.2, -1, 0.4], 20000); s.goTo('milkyway'); for (let i = 0; i < 9000 && s.pilot; i++) step(1 / 30); const up = dot(unit(mul(w.to('milkyway', s.position), -1)), MILKY_AXES.z); expect(up).toBeGreaterThan(0.6); });
  it('a small black hole tears a ship apart; a giant one lets it fall to the horizon', () => {
    const fall = (id: string, r: number, dt: number) => { const q = setup(id, [1, 0, 0], r); q.s.assist = false; q.s.velocity = [0, 0, 0]; for (let i = 0; i < 40000 && !q.s.hull.lost; i++) q.step(dt); return q.s.hull.lost; };
    expect(fall('gaiabh1', 0.98 * tideRadius(body('gaiabh1'), 12), 1 / 240)).toMatch(/tide|hole/); expect(fall('sgra', 2 * body('sgra').meanRadius, 0.1)).toBe('hole');
  });
  it('no orbit holds inside three horizon radii, and those outside do', () => {
    const hold = (r: number) => { const b = body('sgra'), q = setup('sgra', [1, 0, 0], (r - 1) * b.meanRadius); q.s.assist = false; q.s.velocity = mul(q.s.velocity, 0.995); let low = Infinity; for (let i = 0; i < 60000 && !q.s.hull.lost; i++) { q.step(0.1); low = Math.min(low, len(q.s.fromHome(q.w)) / b.meanRadius); } return low; };
    expect(hold(8)).toBeGreaterThan(7); expect(hold(2.8)).toBeLessThan(1.1); expect(cruiseFloor(body('sgra')) / body('sgra').meanRadius).toBeCloseTo(2, 5);
  }, 30000);
  it('every place has its own name and line of what is known', () => { expect(new Set(FAR.map((b) => b.name)).size).toBe(FAR.length); for (const b of FAR) expect(b.known.length).toBeGreaterThan(40); expect(ALL_GALAXIES.every((g) => g.sky[2] * PC_KM > 1e4 * LY_KM)).toBe(true); expect(C_KM_S).toBeGreaterThan(0); });
});
