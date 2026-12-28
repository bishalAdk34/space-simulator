import { body } from '../data/bodies';
import { angle, len } from '../math/vec';
import { arrivalHeight, cruiseFloor, JUMP_MIN, type Ship, type World } from '../sim/ship';
import { distanceText } from '../text';

/** The next step for a pilot flying to `target` by hand, or null when there is nothing to say. */
export function nextStep(ship: Ship, w: World, target: string): string | null {
  if (ship.pilot || ship.jumping || ship.hull.lost) return null;
  const t = body(target), name = t.id === 'moon' || t.id === 'sun' ? `the ${t.name}` : t.name, to = w.to(target, ship.position), left = len(to) - w.radius(t), near = ship.home === target && left < arrivalHeight(t) * 1.5;
  if (near) return ship.cruising ? `You are there. Press C to go into orbit round ${name}` : null;
  const b = ship.nearest.body, floor = cruiseFloor(b);
  if (!ship.cruising && ship.nearest.height < floor) return `Too low to cruise. Point the nose up and hold W until ${distanceText(floor)}`;
  // `course` goes round whatever stands in the way, so following it is always safe.
  const way_ = ship.course(target, w), round = angle(way_, to) > 0.1 ? `, round ${b.name} first` : '', [x, y, z] = ship.inShip(way_), off = Math.atan2(Math.hypot(x, y), z) * 180 / Math.PI;
  if (off > 6) {
    const side = Math.abs(x) > 0.35 * Math.abs(y) || (z < 0 && Math.abs(y) < 0.2), tall = Math.abs(y) > 0.35 * Math.abs(x), way = [side ? (x < 0 ? '← left' : 'right →') : '', tall ? (y > 0 ? '↑ up' : '↓ down') : ''].filter(Boolean).join(' and ');
    return `Turn ${way} for ${name}${round}, ${Math.round(off)}° to go`;
  }
  if (len(to) >= JUMP_MIN && !round) {
    if (ship.charge > 0) return null;
    const no = ship.noJump(target, w);
    // The jump needs clear space, so close to a world cruise comes first.
    if (no !== 'low') return `On course for ${name}. Press J to jump`;
    return ship.cruising ? `On course for ${name}. Fly on, away from ${b.name}, then jump` : `On course for ${name}. Press C to cruise away from ${b.name}`;
  }
  return ship.cruising ? `On course for ${name}${round}. ${distanceText(left)} to go` : `On course for ${name}${round}. Press C to cruise`;
}
