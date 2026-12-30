import { describe, expect, it } from 'vitest';
import { BLADES, reading } from '../../src/ship/gauge';
import { BOOST, BOOST_TIME } from '../../src/sim/ship';

describe('the boost dial', () => {
  const at = (boost: number, boosting = false, surge = 0) => reading({ boost, boosting, surge });
  it('lights blades as the store fills, and never says 100% before it is ready', () => {
    expect(at(0)).toMatchObject({ mode: 'filling', lit: 0, big: '0%' }); expect(at(0.5)).toMatchObject({ lit: BLADES / 2, big: '50%' });
    expect(at(0.9999)).toMatchObject({ mode: 'filling', lit: BLADES - 1, big: '99%' }); expect(at(1)).toMatchObject({ mode: 'ready', lit: BLADES, part: 0, big: 'B' });
  });
  it('counts down the seconds and shows the speed that is felt', () => {
    expect(at(1, true)).toMatchObject({ mode: 'running', lit: BLADES, big: BOOST_TIME.toFixed(1), small: 'Speed ×1.0' });
    expect(at(0.5, true, 1)).toMatchObject({ big: (BOOST_TIME / 2).toFixed(1), small: `Speed ×${BOOST}` });
  });
});
