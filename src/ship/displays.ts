import { BODIES, body } from '../data/bodies';
import { FAR } from '../data/deep';
import { STARS } from '../data/destinations';
import { angle, cross, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import { orbitOf } from '../sim/orbit';
import type { Ship, World } from '../sim/ship';
import { HULL_LIMIT } from '../sim/hull';
import { distanceText, lightTimeText, speedText, timeText } from '../text';

export const W = 512, H = 384;
const AMBER = '#e6a23c', WHITE = '#e9e2d0', DIM = '#7d6231';
export interface Readout { ship: Ship; world: World; target: string; time: number; warp: number }
type Ctx = OffscreenCanvasRenderingContext2D;

function clear(k: Ctx, title: string): void {
  k.setTransform(1, 0, 0, 1, 0, 0);
  k.fillStyle = '#060504'; k.fillRect(0, 0, W, H);
  k.font = '600 20px "Segoe UI", system-ui, sans-serif'; k.fillStyle = DIM; k.textAlign = 'left'; k.textBaseline = 'alphabetic';
  k.fillText(title, 18, 30);
  k.lineWidth = 2; k.strokeStyle = DIM;
}
const text = (k: Ctx, s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = 'left') => { k.font = `500 ${size}px "Segoe UI", system-ui, sans-serif`; k.fillStyle = colour; k.textAlign = align; k.fillText(s, x, y); };

/** Attitude over the nearest world: horizon, pitch ladder, and where the ship is really going. */
export function attitude(k: Ctx, { ship, world }: Readout): void {
  clear(k, '');
  const up = unit(ship.fromHome(world)), [ux, uy, uz] = ship.inShip(up), pitch = Math.asin(Math.max(-1, Math.min(1, uz))), roll = Math.atan2(ux, uy), S = 380 / 60, cx = W / 2, cy = H / 2; // px per degree
  k.save(); k.beginPath(); k.rect(0, 0, W, H); k.clip();
  k.translate(cx, cy); k.rotate(roll); k.translate(0, (pitch * 180 / Math.PI) * S);
  k.fillStyle = '#2a1c0a'; k.fillRect(-900, 0, 1800, 1800);
  k.strokeStyle = AMBER; k.lineWidth = 3; k.beginPath(); k.moveTo(-900, 0); k.lineTo(900, 0); k.stroke();
  k.lineWidth = 2; k.strokeStyle = DIM;
  for (let d = -90; d <= 90; d += 10) { if (!d) continue; const w = d % 30 ? 42 : 80, y = -d * S; k.beginPath(); k.moveTo(-w, y); k.lineTo(w, y); k.stroke(); if (d % 30 === 0) { text(k, String(Math.abs(d)), w + 10, y + 7, 20, DIM); } }
  k.restore();
  const v = ship.cruising ? ship.forward : ship.velocity, l = len(v);
  if (l > 1e-4) { // path marker
    const [x, y, z] = ship.inShip(mul(v, 1 / l)), mark = z >= 0, f = mark ? 1 : -1, q = Math.atan2(Math.hypot(x, y), z * f) * 180 / Math.PI * S, n = Math.hypot(x, y) || 1, px = cx + Math.max(-225, Math.min(225, (f * x / n) * q)), py = cy - Math.max(-160, Math.min(160, (f * y / n) * q));
    k.strokeStyle = WHITE; k.lineWidth = 3; k.beginPath(); k.arc(px, py, 11, 0, 7); k.stroke(); k.beginPath();
    if (mark) { k.moveTo(px - 24, py); k.lineTo(px - 11, py); k.moveTo(px + 11, py); k.lineTo(px + 24, py); k.moveTo(px, py - 11); k.lineTo(px, py - 22); } else { k.moveTo(px - 8, py - 8); k.lineTo(px + 8, py + 8); k.moveTo(px + 8, py - 8); k.lineTo(px - 8, py + 8); }
    k.stroke();
  }
  k.strokeStyle = WHITE; k.lineWidth = 4; k.beginPath(); k.moveTo(cx - 70, cy); k.lineTo(cx - 26, cy); k.lineTo(cx - 26, cy + 12); k.moveTo(cx + 70, cy); k.lineTo(cx + 26, cy); k.lineTo(cx + 26, cy + 12); k.stroke();
  const north = world.states.get(ship.home)!.axes.z, f = ship.forward, flat = sub(f, mul(up, dot(f, up))), n = sub(north, mul(up, dot(north, up)));
  const head = len(flat) > 1e-3 && len(n) > 1e-3 ? (Math.atan2(dot(cross(flat, n), up), dot(flat, n)) * 180 / Math.PI + 360) % 360 : 0;
  k.fillStyle = '#060504'; k.fillRect(cx - 48, 8, 96, 36); text(k, `${String(Math.round(head) % 360).padStart(3, '0')}°`, cx, 35, 26, AMBER, 'center');
  text(k, 'ATTITUDE', 18, 30, 18, DIM); text(k, body(ship.home).name.toUpperCase(), W - 18, 30, 18, DIM, 'right');
  text(k, `PITCH ${(pitch * 180 / Math.PI).toFixed(0)}°`, 18, H - 16, 20, AMBER); text(k, `ROLL ${Math.round((roll * 180) / Math.PI) || 0}°`, W - 18, H - 16, 20, AMBER, 'right');
}

/** The free-fall path about the ruling body, to scale. */
export function orbit(k: Ctx, { ship, world }: Readout): void {
  const home = body(ship.home), R = world.radius(home); clear(k, 'ORBIT');
  text(k, home.name.toUpperCase(), W - 18, 30, 18, DIM, 'right');
  if (ship.jumping) { text(k, 'JUMP', W / 2, H / 2 - 6, 40, AMBER, 'center'); text(k, 'between the stars', W / 2, H / 2 + 28, 20, DIM, 'center'); return; }
  if (ship.cruising) { text(k, 'CRUISE', W / 2, H / 2 - 6, 40, AMBER, 'center'); text(k, 'no orbit while the drive is on', W / 2, H / 2 + 28, 20, DIM, 'center'); return; }
  const r = ship.fromHome(world), o = orbitOf(r, ship.velocity, home.gm), far = Number.isFinite(o.high) ? o.high : Math.max(len(r) * 1.4, 4 * R), s = 116 / Math.max(far, R), cx = W / 2 + (Number.isFinite(o.high) ? ((o.high - o.low) / 2) * s : 0), cy = 178;
  k.fillStyle = '#2a1c0a'; k.strokeStyle = AMBER; k.beginPath(); k.arc(cx, cy, Math.max(3, R * s), 0, 7); k.fill(); k.lineWidth = 2; k.stroke();
  k.strokeStyle = WHITE; k.lineWidth = 2.5; k.beginPath();
  let pen = false;
  for (let i = 0; i <= 180; i++) { const a = -Math.PI + (i * Math.PI) / 90, d = o.semiLatus / (1 + o.eccentricity * Math.cos(a)); if (d <= 0 || d > far * 1.5) { pen = false; continue; } const x = cx + d * Math.cos(a) * s, y = cy - d * Math.sin(a) * s; if (pen) k.lineTo(x, y); else k.moveTo(x, y); pen = true; }
  k.stroke();
  const x = cx + dot(r, o.toLow) * s, y = cy - dot(r, o.ahead) * s; k.fillStyle = WHITE; k.beginPath(); k.arc(x, y, 7, 0, 7); k.fill();
  const low = o.low - R;
  const big = low >= 1e6 ? 18 : 25; // long numbers beside a star
  text(k, 'LOW', 18, H - 44, 17, DIM); text(k, low < 0 ? 'hits ground' : distanceText(low), 18, H - 17, big, low < 0 ? WHITE : AMBER);
  text(k, 'HIGH', W / 2, H - 44, 17, DIM, 'center'); text(k, Number.isFinite(o.high) ? distanceText(o.high - R) : 'escaping', W / 2, H - 17, big, AMBER, 'center');
  text(k, 'PERIOD', W - 18, H - 44, 17, DIM, 'right'); text(k, Number.isFinite(o.period) ? timeText(o.period) : 'none', W - 18, H - 17, big, AMBER, 'right');
}

/** Speed, target and drive. */
export function travel(k: Ctx, { ship, world, target }: Readout): void {
  clear(k, 'SPEED'); const t = body(target), to = world.to(target, ship.position), d = len(to) - world.radius(t);
  text(k, ship.jumping ? 'jump drive' : ship.cruising ? 'cruise drive' : `about ${body(ship.home).name}`, W - 18, 30, 18, DIM, 'right');
  text(k, speedText(ship.speed), 18, 82, 46, WHITE);
  k.strokeStyle = DIM; k.beginPath(); k.moveTo(18, 104); k.lineTo(W - 18, 104); k.stroke();
  text(k, 'TARGET', 18, 134, 18, DIM); text(k, t.name, 18, 172, 34, AMBER);
  text(k, ship.pilot ? { align: 'aligning', travel: 'on the way', charge: 'charging jump', jump: 'jumping', lower: 'going down', descend: ship.pilot.level ? 'landing' : 'braking', climb: 'climbing' }[ship.pilot.stage] : `${(angle(ship.forward, to) * 180 / Math.PI).toFixed(0)}° off nose`, W - 18, 172, 22, ship.pilot ? WHITE : DIM, 'right');
  text(k, 'DISTANCE', 18, 212, 18, DIM); text(k, distanceText(d), 18, 244, 28, AMBER);
  text(k, 'LIGHT TIME', W - 18, 212, 18, DIM, 'right'); text(k, lightTimeText(d), W - 18, 244, 28, AMBER, 'right');
  k.strokeStyle = DIM; k.beginPath(); k.moveTo(18, 262); k.lineTo(W - 18, 262); k.stroke();
  const bar = (label: string, y: number, v: number) => { text(k, label, 18, y + 14, 18, DIM); k.strokeStyle = DIM; k.lineWidth = 2; k.strokeRect(126, y, W - 144, 16); k.fillStyle = AMBER; k.fillRect(129, y + 3, (W - 150) * Math.min(1, v), 10); };
  bar('ENGINE', 276, ship.out.main); bar('JETS', 302, Math.max(ship.out.side, ship.out.turn)); if (ship.charge > 0 || ship.jumping) bar('JUMP', 328, ship.jumping ? 1 : ship.charge); else bar('CRUISE', 328, ship.cruising ? ship.lever : 0);
  if (ship.hull.sound < 0.995) bar('HULL', 354, ship.hull.sound); else bar('HEAT', 354, ship.hull.skin / HULL_LIMIT);
}

export const LAMPS = [['ASSIST', 'HOLD'], ['CRUISE', 'AUTO'], ['LOW', 'GROUND'], ['WARP', 'HEAT']] as const;
export type Lamp = (typeof LAMPS)[number][number];

/** Annunciator: a block of small windows that light up when something is on or wrong. */
export function lamps(k: Ctx, on: Set<Lamp>, side: 0 | 1): void {
  k.fillStyle = '#050505'; k.fillRect(0, 0, 256, 256);
  LAMPS.slice(side * 2, side * 2 + 2).flat().forEach((n, i) => {
    const y = i * 64 + 4, lit = on.has(n), warn = n === 'LOW' || n === 'GROUND' || n === 'HEAT';
    k.fillStyle = lit ? (warn ? WHITE : '#a86f1f') : '#17130c'; k.fillRect(5, y, 246, 56);
    k.font = '700 34px "Segoe UI", system-ui, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = lit ? '#120c03' : '#3b3120'; k.fillText(n, 128, y + 30);
  });
  k.textBaseline = 'alphabetic';
}

/** Everywhere the ship can go. */
export const TARGETS = [...BODIES, ...STARS, ...FAR];
export const nextTarget = (id: string, step: number): string => { const i = TARGETS.findIndex((b) => b.id === id); return TARGETS[(i + step + TARGETS.length) % TARGETS.length].id; };
export type { V3 };
