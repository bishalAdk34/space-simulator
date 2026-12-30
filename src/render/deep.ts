import type { Object3D, WebGLRenderer } from 'three';
import { ALL_GALAXIES, HOLES, type GalaxyBody, type HoleBody } from '../data/deep';
import { parseStars, type StarCatalogue } from '../data/stars';
import { dot, len, mul, type V3 } from '../math/vec';
import { blackBody } from '../sim/colour';
import { starLux } from '../sim/photometry';
import { relative, type Position } from '../sim/position';
import { PC_KM } from '../sim/units';
import { GalaxyView } from './galaxy';
import { BodyPoints, StarField, type PointUniforms } from './stars';

/** How much farther than in our own sky the eyes open between the galaxies: as a camera left open for minutes. */
const LONG = 32;
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far the picture of our sky still holds: it was taken from the Sun. 1 at home, 0 from 5,000 light years on. */
export const homely = (parsecs: number): number => 1 - ease(500, 1500, parsecs);
/** 0 inside a galaxy, 1 well outside it. `eye` runs from its middle, km. */
export function outside(g: GalaxyBody, eye: V3): number { const up = dot(eye, g.axes.z), R = g.equatorialRadius, across = Math.sqrt(Math.max(0, len(eye) ** 2 - up * up)); return ease(0.7, 1.5, Math.hypot(across / R, up / (g.shape.round === 1 ? 1 : 0.45) / R)); }

/** Made-up stars round a black hole, always the same: far more of them the closer in, as counted at the centre of our galaxy. */
export function swarm(count: number, parsecs: number): StarCatalogue {
  let seed = 20180514; const next = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const position = new Float32Array(count * 3), mag = new Float32Array(count), bv = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = parsecs * next() ** (1 / 1.6), z = 2 * next() - 1, a = 2 * Math.PI * next(), s = Math.sqrt(1 - z * z);
    position.set([r * s * Math.cos(a), r * s * Math.sin(a), r * z], i * 3); mag[i] = 5 * Math.log10(parsecs / 3) + 4.5 - 8 * next() ** 5; bv[i] = next() < 0.3 ? -0.2 + 0.2 * next() : 0.7 + 0.9 * next();
  }
  return { real: count, total: count, position, mag, bv };
}

/** All that lies beyond the stars of the catalogue: our own galaxy as it looks from elsewhere, other galaxies, and stars round black holes. */
export class DeepSky {
  readonly objects: Object3D[] = [];
  /** 1 while the sky as seen from the Sun still holds. */ home = 1;
  /** How far out between the galaxies the camera is, 0 to 1. */ deep = 0;
  /** The black hole nearest to the camera, and the way to it, km. */ hole: { body: HoleBody; rel: V3; d: number } | null = null;
  /** The galaxies' own light at the ship: where most of it comes from, and how much, lux. */ glow: { dir: V3; lux: number } = { dir: [0, 0, 1], lux: 0 };
  private readonly views: GalaxyView[] = [];
  private readonly points: BodyPoints;
  private readonly swarms = new Map<string, StarField>();
  private field: StarField | null = null;
  private built = false;
  private readonly fade = { value: 0 };
  private readonly tint = blackBody(5200);

  constructor(private readonly renderer: WebGLRenderer, private readonly quality: { size: number; steps: number }, private readonly shared: PointUniforms, private readonly add: (o: Object3D, order: number) => void, private readonly where: (id: string) => Position) {
    this.points = new BodyPoints(ALL_GALAXIES.length, shared); this.keep(this.points.points, 0.6);
  }
  private keep(o: Object3D, order: number): void { this.objects.push(o); this.add(o, order); }

  /** Makes ready what is only wanted far from home: when the first long trip starts, not when the game does. */
  prepare(): void {
    if (this.built) return; this.built = true;
    for (const g of ALL_GALAXIES) { const v = new GalaxyView(this.renderer, g, this.quality.size, this.quality.steps, this.shared.uExposure); this.views.push(v); this.keep(v.mesh, 0.5); }
    for (const h of HOLES) if (h.swarm) { const s = new StarField(swarm(h.swarm.count, h.swarm.parsecs), this.shared); s.near.visible = false; this.swarms.set(h.id, s); this.keep(s.near, 0.8); }
    void this.load();
  }
  /** 43,000 real galaxies at their real places. The game runs without them. */
  private async load(): Promise<void> {
    try {
      const r = await fetch('/data/galaxies.bin'); if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error('Missing /data/galaxies.bin. Run: node scripts/galaxies.mjs');
      this.field = new StarField(parseStars(await r.arrayBuffer()), this.shared, [], this.fade); this.field.near.visible = this.home < 1; this.keep(this.field.near, 0.7);
    } catch (e) { console.warn('No distant galaxies', e); }
  }

  /** `pixel` is the size of one, radians. */
  update(at: Position, sun: Position, pixel: number): void {
    const out = relative(at, sun), pc = len(out) / PC_KM; this.home = homely(pc); this.deep = 1; this.hole = null; this.glow = { dir: [0, 0, 1], lux: 0 };
    if (pc > 1) this.prepare();
    for (const body of HOLES) { const rel = relative(this.where(body.id), at), d = len(rel); if (!this.hole || d / body.equatorialRadius < this.hole.d / this.hole.body.equatorialRadius) this.hole = { body, rel, d }; }
    const far = 1 - this.home, dots: Parameters<BodyPoints['set']>[0] = [];
    ALL_GALAXIES.forEach((g, i) => {
      const rel = relative(this.where(g.id), at), d = len(rel), view = this.views[i]; this.deep = Math.min(this.deep, outside(g, mul(rel, -1)));
      const shown = !!view && far > 0 && (2 * g.equatorialRadius) / d / pixel > 3, lux = starLux(g.shape.absMag, Math.max(d, 0.5 * g.equatorialRadius)); if (view) { view.mesh.visible = shown; if (shown) view.place(mul(rel, -1), far); }
      if (lux > this.glow.lux) this.glow = { dir: mul(rel, 1 / d), lux };
      if (!shown && far > 0) dots.push({ dir: mul(rel, 1 / d), lux: lux * far, colour: this.tint });
    });
    this.deep *= far; this.points.set(dots); this.points.points.visible = true; this.fade.value = far;
    if (this.field) { this.field.near.visible = far > 0; this.field.setObserver(mul(out, 1e-6 / PC_KM)); }
    for (const [id, s] of this.swarms) { const rel = relative(at, this.where(id)), h = HOLES.find((k) => k.id === id)!; s.near.visible = len(rel) < h.swarm!.parsecs * 200 * PC_KM; if (s.near.visible) s.setObserver(mul(rel, 1 / PC_KM)); }
  }
  /** How far to open the eyes for the sky, against the usual. */
  get open(): number { const h = this.hole; return LONG ** this.deep * (h ? h.body.open ** (1 - ease(3.5, 5.5, Math.log10(h.d / h.body.equatorialRadius))) : 1); }
}
