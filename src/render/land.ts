import { dot, unit, type V3 } from '../math/vec';
import { decode } from './decode';

const W = 1024, H = 512;
/** Where Earth is dry, from the same map that tells its surface where to shine like water. About 40 km fine. */
export class DryLand {
  /** Middle of every patch of land that has land all round it, and so is well away from the shore. */
  private readonly inland: V3[] = [];
  private readonly safe = new Uint8Array(W * H);
  /** `wet` holds the share of water, 0 to 255, from north to south and from longitude 180 west. */
  constructor(private readonly wet: Uint8Array) {
    const land = (i: number, j: number) => wet[Math.min(H - 1, Math.max(0, j)) * W + ((i + W) % W)] < 40;
    for (let j = 1; j < H - 1; j++) for (let i = 0; i < W; i++) {
      let all = true; for (let b = -1; all && b <= 1; b++) for (let a = -1; all && a <= 1; a++) all = land(i + a, j + b);
      if (all) { this.safe[j * W + i] = 1; const lat = Math.PI * (0.5 - (j + 0.5) / H), lon = 2 * Math.PI * ((i + 0.5) / W - 0.5); this.inland.push([Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)]); }
    }
  }
  static async load(url: string): Promise<DryLand> {
    const r = await fetch(url); if (!r.ok) throw new Error(`Missing ${url}. Run: npm run assets`);
    const image = await decode(await r.blob(), false), c = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!; c.drawImage(image, 0, 0, W, H); image.close();
    const p = c.getImageData(0, 0, W, H).data, wet = new Uint8Array(W * H); for (let i = 0; i < wet.length; i++) wet[i] = p[i * 4]; return new DryLand(wet);
  }
  /** Whether a place is dry: a direction from the centre, body axes. */
  at(d: V3): boolean { return this.wet[this.cell(d)] < 100; }
  private cell(d: V3): number { const [x, y, z] = unit(d), i = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 0.5) * W) % W, j = Math.min(H - 1, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, z))) / Math.PI) * H)); return j * W + i; }
  /** The nearest place well inland, or null if this is one. */
  nearest(d: V3): V3 | null {
    if (this.safe[this.cell(d)]) return null;
    const u = unit(d); let best: V3 | null = null, most = -1;
    for (const p of this.inland) { const c = dot(p, u); if (c > most) { most = c; best = p; } }
    return best;
  }
}
