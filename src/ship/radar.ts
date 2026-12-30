import { DOOR, type Ground, type Spot } from '../game/ground';

/** How far the radar sees, metres. Past that, enemies, the ship and the shelter wait on the rim. */
export const RANGE = 60;
export type Blip = { kind: 'folk' | 'door' | 'ship' | 'foe' | 'beast' | 'mate' | 'portal'; /** From the middle: to the right and ahead, 1 at the rim. */ x: number; ahead: number; /** Farther off than the radar sees. */ far: boolean };
const ORDER = ['folk', 'mate', 'door', 'ship', 'portal', 'foe', 'beast'];

/** Everything round the hero, turned so that ahead is up. What matters most comes last, to be drawn on top. */
export function blips(g: Pick<Ground, 'hero' | 'walkers' | 'ship'> & Partial<Pick<Ground, 'portals'>>): Blip[] {
  const h = g.hero, s = Math.sin(h.yaw), c = Math.cos(h.yaw), all: Blip[] = [];
  const put = (kind: Blip['kind'], at: Spot) => {
    const x = (at.x - h.x) / RANGE, z = (at.z - h.z) / RANGE, l = Math.hypot(x, z), far = l > 1; if (far && kind === 'folk') return;
    const k = far ? 1 / l : 1; all.push({ kind, x: (c * x - s * z) * k, ahead: (-s * x - c * z) * k, far });
  };
  for (const w of g.walkers) if (!w.down) put(w.kind === 'foe' ? (w.beast ? 'beast' : 'foe') : w.squad === undefined ? 'folk' : 'mate', w);
  for (const p of g.portals ?? []) if (p.age > 0 && p.shut < 0) put('portal', p);
  put('door', DOOR); if (g.ship) put('ship', g.ship);
  return all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}

const COLOURS = { folk: '#7fd069', door: '#4fd8e8', ship: '#ffffff', foe: '#ff4a2e', beast: '#ff4a2e', mate: '#59b4ff', portal: '#43ff8c' };
/** The round map in the corner while on foot. Each kind has its own shape as well as its colour. */
export class Radar {
  private readonly canvas = document.getElementById('radar') as HTMLCanvasElement; private readonly pen = this.canvas.getContext('2d')!;
  show(all: Blip[] | null): void {
    this.canvas.style.opacity = all ? '1' : '0'; if (!all) return;
    const p = this.pen, size = this.canvas.clientWidth, dots = Math.min(2, devicePixelRatio || 1), wide = Math.round(size * dots), mid = size / 2, r = mid - 9;
    if (this.canvas.width !== wide) this.canvas.width = this.canvas.height = wide;
    p.setTransform(dots, 0, 0, dots, 0, 0); p.clearRect(0, 0, size, size); p.translate(mid, mid);
    const ring = (at: number) => { p.beginPath(); p.arc(0, 0, at, 0, Math.PI * 2); };
    ring(mid - 1); p.fillStyle = '#0d0c0ac8'; p.fill(); p.lineWidth = 1.5; p.strokeStyle = '#6b6048'; p.stroke(); ring(r / 2); p.lineWidth = 1; p.strokeStyle = '#6b604880'; p.stroke();
    p.beginPath(); p.moveTo(0, 0); p.arc(0, 0, r, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6); p.closePath(); p.fillStyle = '#e2dccb1c'; p.fill(); // what lies in view
    for (const b of all) {
      const x = b.x * r, y = -b.ahead * r; p.globalAlpha = b.far ? 0.75 : 1; p.fillStyle = p.strokeStyle = COLOURS[b.kind]; p.beginPath();
      if (b.kind === 'beast') { p.moveTo(x, y - 7); p.lineTo(x + 6.5, y + 5); p.lineTo(x - 6.5, y + 5); p.closePath(); p.fill(); }
      else if (b.kind === 'ship') { p.moveTo(x, y - 6); p.lineTo(x + 5, y); p.lineTo(x, y + 6); p.lineTo(x - 5, y); p.closePath(); p.fill(); }
      else if (b.kind === 'portal') { p.ellipse(x, y, 4, 7, 0, 0, Math.PI * 2); p.lineWidth = 2.5; p.stroke(); }
      else if (b.kind === 'door') { p.arc(x, y, 4.5, 0, Math.PI * 2); p.lineWidth = 2.5; p.stroke(); }
      else { p.arc(x, y, b.kind === 'foe' ? 4 : b.kind === 'mate' ? 3.2 : 2.2, 0, Math.PI * 2); p.fill(); }
    }
    p.globalAlpha = 1; p.fillStyle = '#e0a03c'; p.beginPath(); p.moveTo(0, -7); p.lineTo(5, 5); p.lineTo(0, 2.5); p.lineTo(-5, 5); p.closePath(); p.fill();
  }
}
