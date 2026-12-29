import { body } from '../../src/data/bodies';
import { add, cross, dot, len, mul, sub, unit, type V3 } from '../../src/math/vec';
import { Clock } from '../../src/sim/clock';
import { LocalWorld } from '../../src/sim/galaxy';
import { at, move } from '../../src/sim/position';
import { HANDS_OFF, Ship, type Controls, type World } from '../../src/sim/ship';
import { galaxy } from './catalogue';

export const T = Date.parse('2026-12-28T12:00:00Z');
/** The ship in orbit over ground whose height, km, is `hills` of the direction from the centre. With `over`, a place in the world's own axes, the ship starts there and `hills` is asked in those axes too. */
export function setup(id: string, up: V3, height: number, hills: (up: V3) => number = () => 0, over?: V3) {
  const clock = new Clock(T), s = new Ship(), b = body(id), axes = () => clock.states.get(id)!.axes, own = (d: V3): V3 => (over ? [dot(d, axes().x), dot(d, axes().y), dot(d, axes().z)] : d);
  if (over) up = add(add(mul(axes().x, over[0]), mul(axes().y, over[1])), mul(axes().z, over[2]));
  const w: World = new LocalWorld(clock, galaxy, () => s.position, (q) => q.equatorialRadius, (q) => (q === id ? hills(own(unit(sub(s.place, clock.states.get(id)!.position)))) : 0));
  s.position = at(add(clock.states.get(id)!.position, mul(unit(up), b.equatorialRadius + height))); s.put(s.position, w);
  const run = (seconds: number, c: Controls = HANDS_OFF, dt = 1 / 60, until?: () => boolean) => {
    for (let t = 0; t < seconds; t += dt) { const before = clock.states.get(s.home)!.position; clock.advance(dt); s.position = move(s.position, sub(clock.states.get(s.home)!.position, before)); s.step(dt, clock.warp, c, w); if (until?.()) return t; }
    return seconds;
  };
  const tilt = () => dot(s.axis(0, 1, 0), unit(s.fromHome(w)));
  const slip = () => len(sub(s.velocity, cross(w.spin(s.home), s.fromHome(w))));
  return { clock, w, s, run, tilt, slip };
}
export const push = (x: number, y: number, z: number): Controls => ({ push: [x, y, z], turn: [0, 0, 0] });
