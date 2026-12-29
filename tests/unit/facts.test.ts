import { describe, expect, it } from 'vitest';
import { counted, facts, nextFact, weight } from '../../src/data/facts';
import { entry, LOGGED } from '../../src/data/log';

describe('facts on arrival', () => {
  it.each([...LOGGED])('%s: has some, and every number is in the logbook with its source', (id) => {
    const e = entry(id), known = [...e.facts, ...e.readings.flat()].join(' '); expect(facts(id).length).toBeGreaterThan(0);
    for (const [big, rest] of facts(id)) { expect(big.length).toBeLessThan(20); for (const n of `${big} ${rest}`.match(/[\d,.]*\d/g) ?? []) expect(known.match(/[\d,.]*\d/g)).toContain(n); }
  });
  it('tells something new the second time, then starts again', () => { const a = nextFact('moon'), b = nextFact('moon'); expect(b).not.toEqual(a); expect(nextFact('moon')).toEqual(a); });
  it('weighs people', () => { expect(weight('moon')).toBeCloseTo(11.6, 0); expect(weight('earth')).toBeCloseTo(70, 0); });
  it('counts up in the same style', () => { expect(counted('3,870 km', 0.5)).toBe('1,935 km'); expect(counted('9.9 hours', 0.5)).toMatch(/^\d\.\d hours$/); expect(counted('−179 °C', 0)).toBe('−0 °C'); expect(counted('15 to 25 km', 0.5)).toBe('15 to 25 km'); expect(counted('West', 0)).toBe('West'); expect(counted('99.8%', 1)).toBe('99.8%'); });
});
