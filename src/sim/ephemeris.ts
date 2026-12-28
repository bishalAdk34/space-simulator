import { Body, HelioVector, JupiterMoons, MakeTime, RotateVector, Rotation_EQD_EQJ, RotationAxis, SiderealTime, Vector, type AstroTime } from 'astronomy-engine';
import { add, cross, unit, type V3 } from '../math/vec';
import { AU_KM, DEG } from './units';

const PLANETS: Record<string, Body> = {
  sun: Body.Sun, mercury: Body.Mercury, venus: Body.Venus, earth: Body.Earth, moon: Body.Moon, mars: Body.Mars,
  jupiter: Body.Jupiter, saturn: Body.Saturn, uranus: Body.Uranus, neptune: Body.Neptune, pluto: Body.Pluto,
};
const GALILEAN = ['io', 'europa', 'ganymede', 'callisto'] as const;

/** Body-fixed axes in J2000 coordinates: x at latitude 0 longitude 0, z along the north pole. */
export interface Axes { x: V3; y: V3; z: V3 }
export interface BodyState { position: V3; axes: Axes }

const km = (v: { x: number; y: number; z: number }): V3 => [v.x * AU_KM, v.y * AU_KM, v.z * AU_KM];

/** Greenwich from true sidereal time. RotationAxis gives Earth's spin from a mean pole, up to a degree out. */
function earthAxes(t: AstroTime): Axes {
  const toJ2000 = Rotation_EQD_EQJ(t), a = SiderealTime(t) * 15 * DEG;
  const turn = (x: number, y: number, z: number): V3 => { const v = RotateVector(toJ2000, new Vector(x, y, z, t)); return [v.x, v.y, v.z]; };
  const x = turn(Math.cos(a), Math.sin(a), 0), z = turn(0, 0, 1);
  return { x, y: cross(z, x), z };
}

function planetAxes(b: Body, t: AstroTime): Axes {
  if (b === Body.Earth) return earthAxes(t);
  const a = RotationAxis(b, t);
  const z: V3 = [a.north.x, a.north.y, a.north.z];
  // IAU convention: spin is measured from the point where the equator rises through the J2000 equator.
  const node = unit(cross([0, 0, 1], z)), side = cross(z, node);
  const c = Math.cos(a.spin * DEG), s = Math.sin(a.spin * DEG);
  const x: V3 = [node[0] * c + side[0] * s, node[1] * c + side[1] * s, node[2] * c + side[2] * s];
  return { x, y: cross(z, x), z };
}

/**
 * Titan as an ellipse that slowly turns, measured from the plane its orbit circles in (the Laplace plane).
 * JPL's printed mean elements (https://ssd.jpl.nasa.gov/sats/elem/) say they are not meant for positions, and put Titan on the wrong
 * side of Saturn. So size, tilt and turning rates are theirs, and the angles are fitted to JPL Horizons positions (target 606,
 * every 37 days, 2000 to 2050). Largest error in those 50 years: 0.04 degrees. `lon` is mean longitude at 2000-01-01.5 TDB.
 */
const TITAN = { a: 1221900, e: 0.028687, peri: 160.9436, lon: 12.63273, incl: 0.3, node: 48.1921, perDay: 22.57697608, periYears: 346.68, nodeYears: 687.37, poleRa: 35.4865, poleDec: 83.9068 };
export function titanOrbit(tt: number): { r: V3; normal: V3 } {
  const k = TITAN, yr = tt / 365.25, w = (k.peri + (360 * yr) / k.periYears) * DEG, node = (k.node - (360 * yr) / k.nodeYears) * DEG, i = k.incl * DEG;
  const M = (k.lon + k.perDay * tt) * DEG - w - node;
  let E = M; for (let n = 0; n < 6; n++) E = M + k.e * Math.sin(E);
  const x = k.a * (Math.cos(E) - k.e), y = k.a * Math.sqrt(1 - k.e * k.e) * Math.sin(E);
  const ra = k.poleRa * DEG, dec = k.poleDec * DEG, z: V3 = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], ux: V3 = [-Math.sin(ra), Math.cos(ra), 0], uy = cross(z, ux);
  const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(i), si = Math.sin(i);
  const p = x * cw - y * sw, q = x * sw + y * cw, X = p * cn - q * ci * sn, Y = p * sn + q * ci * cn, Z = q * si;
  const turn = (a: number, b: number, c: number): V3 => [0, 1, 2].map((j) => ux[j] * a + uy[j] * b + z[j] * c) as unknown as V3;
  return { r: turn(X, Y, Z), normal: turn(si * sn, -si * cn, ci) };
}

/** Heliocentric J2000 positions in km, and orientations, for every body astronomy-engine covers. */
export function solarSystem(date: Date): Map<string, BodyState> {
  const t = MakeTime(date), out = new Map<string, BodyState>();
  for (const [id, b] of Object.entries(PLANETS)) out.set(id, { position: km(HelioVector(b, t)), axes: planetAxes(b, t) });
  const jupiter = out.get('jupiter')!, moons = JupiterMoons(t);
  for (const id of GALILEAN) {
    const m = moons[id], rel = km(m);
    // Tidally locked: the prime meridian faces Jupiter, and the pole is normal to the orbit.
    const x = unit([-rel[0], -rel[1], -rel[2]]);
    const z = unit(cross(rel, [m.vx, m.vy, m.vz]));
    out.set(id, { position: add(jupiter.position, rel), axes: { x, y: cross(z, x), z } });
  }
  const t6 = titanOrbit(t.tt), x = unit([-t6.r[0], -t6.r[1], -t6.r[2]]); // also locked
  out.set('titan', { position: add(out.get('saturn')!.position, t6.r), axes: { x, y: cross(t6.normal, x), z: t6.normal } });
  return out;
}
