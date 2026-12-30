import { describe, expect, it } from 'vitest';
import { body } from '../../src/data/bodies';
import { STARS } from '../../src/data/destinations';
import { entry, LOGGED } from '../../src/data/log';
import { add, mul, unit, type V3 } from '../../src/math/vec';
import { parse } from '../../src/save';
import { TARGETS } from '../../src/ship/displays';
import { Clock } from '../../src/sim/clock';
import { LocalWorld } from '../../src/sim/galaxy';
import { noScan, READING, Scan } from '../../src/sim/scan';
import { arrivalHeight, Ship } from '../../src/sim/ship';
import { galaxy } from './catalogue';

function orbit(id: string, height: number) {
  const s = new Ship(), w: LocalWorld = new LocalWorld(new Clock(Date.parse('2026-12-28T12:00:00Z')), galaxy, () => s.position, (b) => b.equatorialRadius, () => 0), p = w.position(id);
  s.put({ anchor: p.anchor, offset: add(p.offset, mul(unit([0.3, 0.2, 1] as V3), body(id).equatorialRadius + height)) }, w);
  return { s, w };
}

describe('logbook', () => {
  it('has an entry for every place one can choose', () => expect([...LOGGED].sort()).toEqual(TARGETS.map((t) => t.id).sort()));
  it.each([...LOGGED])('%s: four readings, facts and sources', (id) => {
    const e = entry(id); expect(e.readings).toHaveLength(4); expect(e.facts.length).toBeGreaterThan(0); expect(e.sources.length).toBeGreaterThan(0);
    for (const s of e.sources) expect(s.url).toMatch(/^https:\/\//);
  });
  it('gives the temperature the star is drawn with', () => { for (const s of STARS) expect(entry(s.id).readings[2][1].replace(',', '')).toContain(String(s.teff)); });
  it.each([...LOGGED])('%s: can be scanned from where the autopilot stops', (id) => { const { s, w } = orbit(id, arrivalHeight(body(id))); expect(s.home).toBe(id); expect(noScan(s, w)).toBeNull(); });
  it('can be scanned at the start, 408 km over Earth', () => { const { s, w } = orbit('earth', 408); expect(noScan(s, w)).toBeNull(); });
  it('needs a real orbit', () => {
    const { s, w } = orbit('earth', 408); s.velocity = [0, 0, 0]; expect(noScan(s, w)).toBe('orbit');
    const far = orbit('earth', 60000); expect(noScan(far.s, far.w)).toBe('high');
  });
  it('takes four readings, and breaks off when the orbit is left', () => {
    const { s, w } = orbit('earth', 408), scan = new Scan(), got: unknown[] = []; scan.start('earth');
    for (let t = 0; t < READING * 4 + 1; t += 0.1) { const g = scan.update(0.1, s, w, 4); if (g !== null) got.push(g); }
    expect(got).toEqual([0, 1, 2, 3]); expect(scan.target).toBeNull();
    scan.start('earth'); s.velocity = [0, 0, 0]; expect(scan.update(0.1, s, w, 4)).toBe('broken');
  });
});

describe('saved games', () => {
  it('flies the CL505 at first, and in place of a ship that is gone', () => { expect(parse(null).craft).toBe('cl505'); expect(parse(JSON.stringify({ version: 1, craft: 'scout' })).craft).toBe('cl505'); expect(parse(JSON.stringify({ version: 1, craft: 'airfighter' })).craft).toBe('airfighter'); });
  const good = { version: 1, missions: { rescue: 'silver' }, log: { moon: '2026-12-28T12:00:00.000Z' }, berth: { home: 'moon', r: [2000, 0, 0], v: [0, 1.5, 0], q: [0, 0, 0, 1] }, trips: [{ to: 'mars', end: 'arrived', score: 340, raiders: 2, rocks: 5, dodged: 8, at: '2026-12-28T12:00:00.000Z' }], target: 'mars', ahead: 5000, assist: false, muted: true, level: 'normal', craft: 'cl505', pilot: 'jungle-jim', action: false, quality: 'high' };
  it('come back whole', () => expect(parse(JSON.stringify(good))).toEqual(good));
  it('damage is dropped piece by piece', () => {
    const d = parse(JSON.stringify({ ...good, log: { ...good.log, vulcan: '2026-01-01', mars: 'x' }, berth: { ...good.berth, r: [null, 0, 0] }, trips: [{ ...good.trips[0], score: 'many' }, good.trips[0], null], target: '<b>', pilot: 'nobody', ahead: -1, quality: 'ultra' }));
    expect(d.log).toEqual(good.log); expect(d.berth).toBeNull(); expect(d.trips).toEqual(good.trips); expect(d.target).toBe('moon'); expect(d.pilot).toBe('classic'); expect(d.ahead).toBe(0); expect(d.quality).toBe('medium'); expect(d.muted).toBe(true);
  });
  it.each([null, '', '{', '[]', 'null', '7', '{"version":2}'])('%s starts afresh', (t) => expect(parse(t).berth).toBeNull());
});
