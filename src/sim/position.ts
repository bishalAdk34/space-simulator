import { add, sub, type V3 } from '../math/vec';

/**
 * A place in the universe: a fixed anchor plus an offset, both float64 km in ICRF/J2000 axes.
 * One double would step by about 16 m at 10 light years and 1 km at Betelgeuse. Two things that
 * share an anchor are subtracted by offset only, so nearby geometry stays exact however far out it is.
 */
export interface Position {
  readonly anchor: V3;
  readonly offset: V3;
}

export const SOL: V3 = [0, 0, 0];
export const at = (offset: V3, anchor: V3 = SOL): Position => ({ anchor, offset });

/** Vector from `from` to `to`, in km. */
export function relative(to: Position, from: Position): V3 {
  const local = sub(to.offset, from.offset);
  return to.anchor === from.anchor ? local : add(sub(to.anchor, from.anchor), local);
}

export const move = (p: Position, d: V3): Position => ({ anchor: p.anchor, offset: add(p.offset, d) });

/** Same place, measured from another anchor. Used when crossing between star systems. */
export const rebase = (p: Position, anchor: V3): Position => ({
  anchor,
  offset: add(sub(p.anchor, anchor), p.offset),
});
