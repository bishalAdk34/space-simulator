import { body, type BodyData } from '../data/bodies';
import { angle, cross, dot, len, sub, unit } from '../math/vec';
import { bottomless } from '../sim/hull';
import { arrivalHeight, cruiseFloor, JUMP_MIN, LANDABLE, landReach, type Ship, type World } from '../sim/ship';
import type { Command } from '../ship/input';
import { distanceText, speedText } from '../text';

export interface Choice { key: string; text: string; command: Command }
/** Buttons worth offering now: the few things that move the trip along. */
export function choices(ship: Ship, w: World, target: string): Choice[] {
  const t = body(target), name = t.id === 'moon' || t.id === 'sun' ? `the ${t.name}` : t.name, list: Choice = { key: 'Tab', text: 'Choose where', command: 'list' };
  if (ship.jumping || ship.charge > 0 || ship.hull.lost) return [];
  if (ship.landed) return [{ key: 'N', text: ship.floating ? 'Climb to orbit' : 'Take off', command: 'land' }, list];
  if (ship.grounding) return [{ key: 'N', text: ship.pilot!.stage === 'climb' ? 'Stop climbing' : bottomless(ship.nearest.body) ? 'Stop going down' : 'Stop landing', command: 'land' }];
  if (ship.pilot) return [{ key: 'G', text: 'Stop autopilot', command: 'auto' }];
  if (ship.liningUp) return [{ key: 'C', text: 'Cancel', command: 'cruise' }];
  if (ship.cruising) return [...(ship.noJump(target, w) ? [] : [{ key: 'J', text: `Jump to ${name}`, command: 'jump' as const }]), { key: 'C', text: 'Stop here', command: 'cruise' }];
  const b = ship.nearest.body, land: Choice[] = LANDABLE.has(b.id) && ship.home === b.id && ship.nearest.height < landReach(b) ? [{ key: 'N', text: bottomless(b) ? `Float over ${b.name}` : `Land on ${b.id === 'moon' ? 'the ' : ''}${b.name}`, command: 'land' }] : [];
  if (ship.home === target && ship.nearest.height < landReach(t)) return [...land, list];
  return [{ key: 'C', text: `Cruise to ${name}`, command: 'cruise' }, { key: 'G', text: 'Autopilot', command: 'auto' }, ...land, list];
}

const called = (b: BodyData): string => (b.id === 'moon' || b.id === 'sun' ? `the ${b.name}` : b.name);
/** How a landing or take-off is going. */
function groundText(ship: Ship, w: World): string {
  const p = ship.pilot!, height = distanceText(ship.nearest.height), r = ship.fromHome(w), v = sub(ship.velocity, cross(w.spin(ship.home), r)), up = unit(r), sinks = -dot(v, up);
  if (p.stage === 'lower') return bottomless(ship.nearest.body) ? `Going down to the cloud tops. ${height} above them` : (p.away ?? 0) > 15 ? `Flying to dry land, ${distanceText(p.away!)} off. ${height} up` : `Going down on the drive. ${height} to the ground`;
  if (p.next) return `Climbing away from ${called(ship.nearest.body)}, then on to ${called(body(p.next.target))}. ${height} up`;
  if (p.stage === 'climb') return `Climbing to orbit. ${height} up`;
  if (p.level && (p.away ?? 0) > 0.05) return `Flying to flat ground, ${distanceText(p.away!)} off. ${height} up`;
  return p.level ? `Landing. ${height} up, sinking at ${Math.max(0, sinks * 1000).toFixed(sinks < 0.01 ? 1 : 0)} m/s` : `Braking. ${speedText(len(v))} over the ground, ${height} up`;
}

/** The next step for a pilot flying to `target` by hand, or null when there is nothing to say. */
export function nextStep(ship: Ship, w: World, target: string): string | null {
  if (ship.landed) return ship.landed === target ? null : 'Press N to take off first';
  if (ship.grounding) return groundText(ship, w);
  if (ship.pilot || ship.jumping || ship.hull.lost) return null;
  const t = body(target), name = t.id === 'moon' || t.id === 'sun' ? `the ${t.name}` : t.name, to = w.to(target, ship.position), left = len(to) - w.radius(t), near = ship.home === target && left < arrivalHeight(t) * 1.5;
  if (ship.liningUp) return `Turning to ${name}. Cruise starts by itself`;
  if (near) return ship.cruising ? `You are there. Press C to go into orbit round ${name}` : null;
  const b = ship.nearest.body, floor = cruiseFloor(b);
  if (ship.mustClimb) return `Press C to climb away from ${called(b)} and cruise to ${name}`;
  if (!ship.cruising && ship.nearest.height < floor) return `Too low to cruise. Turn away from ${called(b)}, then hold W until ${distanceText(floor)}`;
  if (!ship.cruising) return `Press C to cruise to ${name}`;
  // `course` goes round whatever stands in the way, so following it is always safe.
  const way_ = ship.course(target, w), round = angle(way_, to) > 0.1 ? `, round ${b.name} first` : '', [x, y, z] = ship.inShip(way_), off = Math.atan2(Math.hypot(x, y), z) * 180 / Math.PI;
  if (off > 6 && !ship.holding) {
    const side = Math.abs(x) > 0.35 * Math.abs(y) || (z < 0 && Math.abs(y) < 0.2), tall = Math.abs(y) > 0.35 * Math.abs(x), way = [side ? (x < 0 ? '← left' : 'right →') : '', tall ? (y > 0 ? '↑ up' : '↓ down') : ''].filter(Boolean).join(' and ');
    return `Turn ${way} for ${name}${round}, ${Math.round(off)}° to go`;
  }
  if (len(to) >= JUMP_MIN && !round) {
    if (ship.charge > 0) return null;
    const no = ship.noJump(target, w);
    // The jump needs clear space, so close to a world cruise comes first.
    if (no !== 'low') return `On course for ${name}. Press J to jump`;
    return `On course for ${name}. Fly on, away from ${b.name}, then jump`;
  }
  return `On course for ${name}${round}. ${distanceText(left)} to go`;
}
