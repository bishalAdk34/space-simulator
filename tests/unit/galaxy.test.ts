import { Vector3 } from 'three';
import { describe, expect, it, test } from 'vitest';
import { body } from '../../src/data/bodies';
import { PAIRS, STARS } from '../../src/data/destinations';
import { starPosition } from '../../src/data/stars';
import { add, angle, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { LocalWorld, pairOffset } from '../../src/sim/galaxy';
import { apparentMag, edgeDarkening, luxFromMag, starLuminance, starLux, sunLuminance } from '../../src/sim/photometry';
import { at, relative, type Position } from '../../src/sim/position';
import { arrivalHeight, CHARGE, cruiseFloor, HANDS_OFF, Ship } from '../../src/sim/ship';
import { DEG, LY_KM, PC_KM } from '../../src/sim/units';
import { cat, galaxy, names } from './catalogue';

const T = Date.parse('2026-12-28T12:00:00Z');
const R = body('earth').equatorialRadius;
function setup(near: string, out: V3, height: number) {
  const clock = new Clock(T), s = new Ship(), w = new LocalWorld(clock, galaxy, () => s.position, (b) => b.equatorialRadius, () => 0), p = w.position(near);
  s.put(at(add(p.offset, mul(unit(out), body(near).equatorialRadius + height)), p.anchor), w);
  const step = (dt = 1 / 60) => { const a = w.states.get(s.home)!.position; clock.advance(dt); s.position = { anchor: s.position.anchor, offset: add(s.position.offset, sub(w.states.get(s.home)!.position, a)) }; s.step(dt, 1, HANDS_OFF, w); };
  return { clock, s, w, step };
}

describe('places', () => {
  test.each([['rigil', 4.32], ['proxima', 4.23], ['sirius', 8.6], ['betelgeuse', 498], ['alcyone', 403]])('%s is %f light years from the Sun', (id, ly) => {
    const { w } = setup('earth', [1, 0, 0], 1000), d = len(relative(w.position(id), w.position('sun'))) / LY_KM;
    expect(Math.abs(d / ly - 1)).toBeLessThan(0.005);
  });
  test('stars drawn as bodies are taken out of the point stars, once each', () => {
    expect(galaxy.taken.length).toBe(STARS.filter((s) => s.hip).length); expect(new Set(galaxy.taken).size).toBe(galaxy.taken.length);
  });
  test('each stands where the catalogue has it in the sky', () => {
    const { w } = setup('earth', [1, 0, 0], 1000);
    for (const s of STARS) if (s.hip) expect(angle(relative(w.position(s.id), w.position('sun')), starPosition(cat, names.find((n) => n.hip === s.hip)!.i)) / DEG * 60).toBeLessThan(1);
  });
  test('Alpha Centauri B stays where ALMA measured it (Akeson 2021 table 3)', () => {
    for (const [year, e, n] of [[2018.7852, -1.931, 4.3952], [2019.53697, -1.5355, 4.9799], [2019.64934, -1.4761, 5.0662]]) {
      const [north, east] = pairOffset(PAIRS.alphacen.orbit, year); // the paper gives A from B, or B from A with the sign turned
      expect(Math.abs(Math.hypot(north, east) - Math.hypot(e, n))).toBeLessThan(0.02);
      expect(Math.abs(Math.abs(east) - Math.abs(e))).toBeLessThan(0.02); expect(Math.sign(east * north)).toBe(-1);
    }
  });
  test('Sirius B stays where Hubble and older plates measured it (Bond 2017)', () => {
    for (const [year, pa, sep] of [[1975.844, 57.02, 11.245], [1979.231, 50.18, 10.517], [1984.1899, 37.75, 8.79]]) {
      const [n, e] = pairOffset(PAIRS.sirius.orbit, year);
      expect(Math.abs(Math.hypot(n, e) - sep)).toBeLessThan(0.1); expect(Math.abs(Math.atan2(e, n) / DEG - pa)).toBeLessThan(0.6);
    }
  });
  test('a pair circles its shared centre, held by its own weight', () => {
    const { w, clock } = setup('sirius', [0, 0, 1], 5e7), a = w.position('sirius').offset, b = w.position('siriusb').offset;
    expect(len(add(mul(a, body('sirius').gm), mul(b, body('siriusb').gm))) / (len(a) * body('sirius').gm)).toBeLessThan(1e-9);
    const h = 30 * 864e5, at_ = (t: number) => { const q = galaxy.states('sirius', t); return sub(q.get('siriusb')!.position, q.get('sirius')!.position); };
    const r = at_(clock.time), pull = mul(add(add(at_(clock.time - h), at_(clock.time + h)), mul(r, -2)), 1 / (h / 1000) ** 2), want = mul(r, -(body('sirius').gm + body('siriusb').gm) / len(r) ** 3);
    expect(len(sub(pull, want)) / len(want)).toBeLessThan(0.03);
  });
});

describe('light', () => {
  test('face brightness follows temperature', () => {
    const face = (id: string) => starLuminance(galaxy.absMag.get(id)!, body(id).equatorialRadius) / sunLuminance(body('sun').equatorialRadius);
    expect(face('rigil')).toBeGreaterThan(0.85); expect(face('rigil')).toBeLessThan(1.15);
    expect(face('toliman')).toBeLessThan(0.75); expect(face('proxima')).toBeLessThan(0.05); expect(face('betelgeuse')).toBeLessThan(0.1);
    expect(face('sirius')).toBeGreaterThan(5); expect(face('siriusb')).toBeGreaterThan(20);
  });
  test('light at a distance matches the magnitude', () => expect(starLux(galaxy.absMag.get('sirius')!, 2.6371 * PC_KM) / luxFromMag(-1.44)).toBeCloseTo(1, 1));
  test('a grey atmosphere gives the Sun close to its measured edge', () => {
    edgeDarkening(5772).forEach((v, i) => expect(Math.abs(v - [0.5, 0.6, 0.75][i])).toBeLessThan(0.15));
    expect(edgeDarkening(9845)[1]).toBeLessThan(edgeDarkening(3600)[1]);
  });
  test('beside Alpha Centauri A, its partner is far brighter than any star at home', () => {
    const { w } = setup('rigil', [1, 0, 0], 1e8), d = len(w.to('toliman', w.position('rigil')));
    expect(apparentMag(galaxy.absMag.get('toliman')!, d / PC_KM)).toBeLessThan(-18);
  });
});

describe('jump', () => {
  it('is refused too near a planet, for near places and with the nose off the mark', () => {
    const { s, w } = setup('earth', [0, 0, 1], 400), aim = (v: V3) => { const d = unit(v); s.attitude.setFromUnitVectors(new Vector3(0, 0, -1), new Vector3(...d)); };
    expect(s.jumpTo('sirius', w)).toBe('low'); expect(s.jumpTo('mars', w)).toBe('close');
    const far = setup('earth', w.to('sirius', s.position), 6 * R); aim(mul(far.w.to('sirius', far.s.position), -1)); far.s.attitude.copy(s.attitude);
    expect(far.s.jumpTo('sirius', far.w)).toBe('nose');
    const behind = setup('earth', mul(w.to('sirius', s.position), -1), 6 * R); expect(behind.s.jumpTo('sirius', behind.w)).toBe('blocked');
  });
  it.each([['earth', 'rigil'], ['earth', 'siriusb'], ['earth', 'betelgeuse'], ['earth', 'alcyone'], ['rigil', 'proxima'], ['betelgeuse', 'earth'], ['alcyone', 'sun'], ['sirius', 'jupiter']])('%s to %s: aims, jumps, slows and arrives in orbit', (from, to) => {
    const { s, w, step } = setup(from, [0.2, -1, 0.4], Math.max(400, 1.5 * cruiseFloor(body(from)), arrivalHeight(body(from)) * 0.5));
    s.goTo(to);
    let t = 0, jumped = 0, last = s.speed, kick = 0, low = Infinity, turnAway = 0; const seen: string[] = [];
    while (s.pilot && t < 240) {
      step(); t += 1 / 60; for (const e of s.events.splice(0)) seen.push(e.kind);
      if (s.jumping) { jumped += 1 / 60; if (last > 0) kick = Math.max(kick, Math.abs(Math.log(s.speed / last))); turnAway = Math.max(turnAway, angle(s.forward, w.to(to, s.position))); }
      last = s.speed; low = Math.min(low, s.nearest.height / s.nearest.body.meanRadius);
    }
    expect(seen).toContain('charge'); expect(seen).toContain('jump'); expect(seen.at(-1)).toBe('arrived');
    expect(jumped).toBeGreaterThan(8); expect(jumped).toBeLessThan(60); expect(t).toBeLessThan(150 + CHARGE);
    expect(kick).toBeLessThan(0.1); expect(low).toBeGreaterThan(0); expect(s.home).toBe(to);
    expect(s.nearest.body.id).toBe(to); expect(Math.abs(s.nearest.height / arrivalHeight(body(to)) - 1)).toBeLessThan(0.05);
  }, 60000);
  it.each([['rigil', 'toliman'], ['sirius', 'siriusb']])('%s to its partner %s goes by cruise, without a jump', (from, to) => {
    const { s, step } = setup(from, [0.2, -1, 0.4], arrivalHeight(body(from)) * 0.5), seen: string[] = []; s.goTo(to);
    for (let t = 0; t < 240 && s.pilot; t += 1 / 60) { step(); for (const e of s.events.splice(0)) seen.push(e.kind); }
    expect(seen).not.toContain('jump'); expect(seen.at(-1)).toBe('arrived'); expect(s.home).toBe(to);
  }, 60000);
  it('can be stopped between the stars, and carried on from there', () => {
    const { s, w, step } = setup('earth', [0.2, -1, 0.4], 40000); s.goTo('betelgeuse');
    while (!s.jumping || len(w.to('sun', s.position)) < 50 * LY_KM) step();
    s.release(); step(); expect(s.jumping).toBe(false); expect(s.cruising).toBe(true);
    expect(len(w.to('sun', s.position)) / LY_KM).toBeGreaterThan(50); expect(Number.isFinite(s.speed)).toBe(true);
    s.goTo('betelgeuse'); for (let i = 0; i < 9000 && s.pilot; i++) step();
    expect(s.home).toBe('betelgeuse');
  });
  it('keeps exact places 500 light years out', () => {
    const { s, w } = setup('betelgeuse', [1, 0, 0], 1e9), p: Position = s.position, q = { anchor: p.anchor, offset: add(p.offset, [0.001, 0, 0]) as V3 };
    expect(relative(q, p)[0]).toBeCloseTo(0.001, 5); expect(w.system).toBe('betelgeuse');
  });
});
