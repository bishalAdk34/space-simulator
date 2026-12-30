import { describe, expect, it } from 'vitest';
import { AIR, beside, BLAST, lit, PLACES, RADIO, Rescue, step, WALK, type Around } from '../../src/game/rescue';
import { angle, type V3 } from '../../src/math/vec';
import { parse } from '../../src/save';

const FAR: Around = { moon: false, earth: false, landed: false, gap: Infinity, blow: 0, lost: false }, R = 1737.4;
const down = (gap: number): Around => ({ ...FAR, moon: true, landed: true, gap });
const at = (lat: number, lon: number): V3 => { const r = Math.PI / 180; return [Math.cos(lat * r) * Math.cos(lon * r), Math.cos(lat * r) * Math.sin(lon * r), Math.sin(lat * r)]; };

describe('the rescue', () => {
  it('goes from the call to coming home', () => {
    const m = new Rescue(); m.update(60, FAR); expect(m.stage).toBe('fly');
    m.update(1, { ...FAR, moon: true }); expect(m.stage).toBe('search');
    m.update(1, down(60)); expect(m.stage).toBe('walk');
    m.update(20, down(3)); expect(m.stage).toBe('home'); expect(m.spare).toBeCloseTo(1 - 82 / AIR);
    m.update(500, FAR); expect(m.stage).toBe('home'); // on board there is air enough
    m.update(1, { ...FAR, earth: true }); expect(m.stage).toBe('saved'); expect(m.medal).toBe('gold');
    expect(m.events).toEqual(['near', 'seen', 'aboard', 'saved']);
  });
  it('ends when the air does, and warns before', () => {
    const m = new Rescue(); for (let i = 0; i < AIR + 1; i++) m.update(1, FAR);
    expect(m.events).toEqual(['half', 'low', 'faint', 'silent']); expect(m.stage).toBe('failed'); expect(m.medal).toBeNull();
  });
  it('only calls a landing too far away once, and lets the ship try again', () => {
    const m = new Rescue(); m.update(1, { ...FAR, moon: true }); for (let i = 0; i < 5; i++) m.update(1, down(WALK + 50));
    expect(m.events).toEqual(['near', 'far']); m.update(1, { ...FAR, moon: true }); m.update(1, down(100)); expect(m.stage).toBe('walk');
  });
  it('costs air to land on top of them', () => { const m = new Rescue(); m.stage = 'search'; m.update(0, down(BLAST - 5)); expect(m.events).toEqual(['blast']); expect(m.air).toBeCloseTo(0.9); });
  it('leaves them behind if the ship lifts off', () => { const m = new Rescue(); m.stage = 'search'; m.update(0, down(60)); m.update(1, { ...FAR, moon: true, gap: 60 }); expect(m.stage).toBe('search'); expect(m.events).toContain('left'); });
  it('hurts them when the ship is hit on the way home, and only then', () => {
    const m = new Rescue(); m.update(1, { ...FAR, blow: 0.4 }); expect(m.health).toBe(1);
    m.stage = 'home'; m.spare = 0.6; m.update(1, { ...FAR, blow: 0.4 }); expect(m.health).toBeCloseTo(0.6); m.update(1, { ...FAR, earth: true }); expect(m.medal).toBe('silver');
    const n = new Rescue(); n.stage = 'home'; n.update(1, { ...FAR, blow: 1 }); expect(n.events).toEqual(['died']);
  });
  it('fails with the ship, and starts again with air enough', () => {
    const m = new Rescue(); m.update(1, { ...FAR, lost: true }); expect(m.events).toEqual(['lost']);
    expect(Rescue.again({ air: 0.1, aboard: false, spare: 0 })).toMatchObject({ stage: 'search', air: 0.5 }); expect(Rescue.again({ air: 0.6, aboard: true, spare: 0.4 })).toMatchObject({ stage: 'home', spare: 0.4 });
  });
});

describe('the place', () => {
  it('has the Sun well up wherever the Sun stands', () => {
    for (let lon = -180; lon < 180; lon += 3) for (const lat of [-1.5, 1.5]) { const sun = at(lat, lon), high = 90 - angle(lit(sun).at, sun) * 180 / Math.PI; expect(high).toBeGreaterThan(12); expect(high).toBeLessThan(65); }
  });
  it('measures steps over the ground in metres', () => {
    const a = at(17, 59), b = beside(a, [0, 0, 1], 60, R); expect(angle(a, b) * R * 1000).toBeCloseTo(60, 3);
    const c = step(b, a, 20, R); expect(angle(a, c) * R * 1000).toBeCloseTo(40, 3); expect(step(b, a, 100, R)).toBe(a);
  });
  it('is named in the call', () => { expect(RADIO.call).toContain('PLACE'); expect(new Set(PLACES.map((p) => p[0])).size).toBe(PLACES.length); });
});

it('keeps the best result, and nothing that makes no sense', () => {
  expect(parse('{"version":1,"missions":{"rescue":"gold"}}').missions).toEqual({ rescue: 'gold' });
  expect(parse('{"version":1,"missions":{"rescue":"platinum","x":"gold"}}').missions).toEqual({}); expect(parse('{"version":1}').missions).toEqual({});
});
