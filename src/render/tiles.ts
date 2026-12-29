import { decode } from './decode';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, RGFormat, SRGBColorSpace, Texture, Vector2, Vector4, type WebGLRenderer } from 'three';

/** Only the channels a map really uses are kept on the graphics card. */
export const FORMAT = { 1: RedFormat, 2: RGFormat, 4: RGBAFormat } as const;

const N = 8, SIZE = 512;
const mod = (a: number, b: number) => ((a % b) + b) % b;

/**
 * Close-up imagery. Holds the 8 x 8 tiles around the point below the camera in one wrapping texture and swaps
 * tiles as the camera moves, so 500 m imagery costs the same memory anywhere on the globe.
 */
export class TileWindow {
  readonly uniforms;
  loaded = 0;
  private readonly texture: DataTexture;
  private readonly ready = new Uint8Array(N * N);
  private readonly readyTexture = new DataTexture(this.ready, N, N, RedFormat);
  /** The same as `ready`, for shaders that have no texture to spare. */
  private readonly packed = Array.from({ length: (N * N) / 4 }, () => new Vector4());
  private readonly slots = new Array<string>(N * N).fill('');
  private readonly uploads: { slot: number; key: string; image: ImageBitmap }[] = [];
  private index: DataView | null = null;
  private cols = 0;
  private rows = 0;
  private busy = 0;

  constructor(private readonly url: string, channels: 1 | 2 | 4, colour: boolean, anisotropy: number) {
    const format = FORMAT[channels];
    this.texture = new DataTexture(null, N * SIZE, N * SIZE, format);
    this.texture.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
    this.texture.wrapS = this.texture.wrapT = RepeatWrapping;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = anisotropy;
    this.texture.source.dataReady = false; // reserve memory only; tiles fill it
    this.texture.needsUpdate = true;
    this.readyTexture.minFilter = this.readyTexture.magFilter = NearestFilter;
    this.readyTexture.needsUpdate = true;
    this.uniforms = { map: { value: this.texture }, ready: { value: this.readyTexture }, packed: { value: this.packed }, frame: { value: new Vector4(0, 0, 1, 1) } };
    void this.open();
  }

  private async bytes(from: number, length: number): Promise<ArrayBuffer> {
    const r = await fetch(this.url, { headers: { Range: `bytes=${from}-${from + length - 1}` } });
    if (r.status !== 206) throw new Error(`${this.url}: server must support byte ranges (got ${r.status})`);
    return r.arrayBuffer();
  }

  private async open(): Promise<void> {
    const head = new DataView(await this.bytes(0, 12));
    if (head.getUint32(0, false) !== 0x54494c31) throw new Error(`${this.url}: not a tile pack. Run: npm run assets`);
    this.cols = head.getUint32(4, true); this.rows = head.getUint32(8, true);
    this.index = new DataView(await this.bytes(12, this.cols * this.rows * 8));
  }

  /** Centres the window on map position u, v (v = 0 at the south pole) and uploads what has arrived. */
  update(renderer: WebGLRenderer, u: number, v: number): void {
    if (!this.index) return;
    const x0 = Math.round(mod(u, 1) * this.cols) - N / 2, y0 = Math.min(this.rows - N, Math.max(0, Math.round((1 - v) * this.rows) - N / 2));
    this.uniforms.frame.value.set(x0, y0, this.cols, this.rows);
    const want: { d: number; x: number; y: number }[] = [];
    for (let y = y0; y < y0 + N; y++) for (let x = x0; x < x0 + N; x++) want.push({ x, y, d: Math.hypot(x + 0.5 - x0 - N / 2, y + 0.5 - y0 - N / 2) });
    want.sort((a, b) => a.d - b.d);
    let changed = false;
    for (const { x, y } of want) {
      const slot = mod(y, N) * N + mod(x, N), key = `${mod(x, this.cols)},${y}`;
      if (this.slots[slot] === key) continue;
      if (this.ready[slot]) { this.ready[slot] = 0; changed = true; }
      if (this.busy >= 6) continue;
      this.slots[slot] = key;
      void this.fetchTile(slot, key, mod(x, this.cols), y);
    }
    for (let i = 0; i < 2 && this.uploads.length; i++) {
      const t = this.uploads.shift()!;
      if (this.slots[t.slot] === t.key) {
        const src = new Texture(t.image);
        src.format = this.texture.format; src.colorSpace = this.texture.colorSpace; src.generateMipmaps = false; src.minFilter = LinearFilter; src.flipY = false;
        this.texture.generateMipmaps = i === 1 || !this.uploads.length; // rebuild smaller sizes once per frame
        renderer.copyTextureToTexture(src, this.texture, null, new Vector2((t.slot % N) * SIZE, Math.floor(t.slot / N) * SIZE));
        this.texture.generateMipmaps = true;
        src.dispose();
        this.ready[t.slot] = 1;
        this.loaded++;
        changed = true;
      }
      t.image.close();
    }
    let k = 0;
    for (let i = 0; i < this.ready.length; i++) if (this.ready[i] > 0 && this.ready[i] < 255) { this.ready[i] = Math.min(255, this.ready[i] + 20); k++; } // fade in over a few frames
    if (changed || k) { this.readyTexture.needsUpdate = true; this.ready.forEach((r, i) => this.packed[i >> 2].setComponent(i & 3, r / 255)); }
  }

  get idle(): boolean { return !!this.index && !this.busy && !this.uploads.length && this.ready.every((r) => r === 255); }

  private async fetchTile(slot: number, key: string, x: number, y: number): Promise<void> {
    this.busy++;
    try {
      const o = (y * this.cols + x) * 8, data = await this.bytes(this.index!.getUint32(o, true), this.index!.getUint32(o + 4, true));
      const image = await decode(new Blob([data], { type: 'image/jpeg' }), false);
      this.uploads.push({ slot, key, image });
    } catch (e) {
      console.warn(`${this.url}: map square ${key} did not load and will be asked for again.`, e);
      if (this.slots[slot] === key) setTimeout(() => { if (this.slots[slot] === key) this.slots[slot] = ''; }, 3000);
    } finally { this.busy--; }
  }

  dispose(): void { this.texture.dispose(); this.readyTexture.dispose(); this.slots.fill(''); this.uploads.forEach((t) => t.image.close()); this.uploads.length = 0; }
}

/** GLSL: blends tiles over the global map. `w` says how much of the result came from tiles. */
const TILE = (ready: string, lookup: string): string => /* glsl */ `
  vec4 tile(sampler2D map, ${ready}, vec4 frame, vec2 uv, vec2 dx, vec2 dy, out float w) {
    vec2 t = vec2(uv.x * frame.z, (1.0 - uv.y) * frame.w);
    t.x -= frame.z * floor((t.x - frame.x) / frame.z);
    vec2 rel = t - frame.xy, edge = min(rel, 8.0 - rel);
    vec2 gx = vec2(dx.x * frame.z, -dx.y * frame.w), gy = vec2(dy.x * frame.z, -dy.y * frame.w);
    float size = 512.0 * sqrt(min(dot(gx, gx), dot(gy, gy)));
    w = clamp(2.0 * min(edge.x, edge.y), 0.0, 1.0) * (1.0 - smoothstep(4.0, 9.0, size));
    if (w <= 0.0) return vec4(0.0);
    ivec2 c = ivec2(mod(floor(t), 8.0)); w *= ${lookup};
    return textureGrad(map, t / 8.0, gx / 8.0, gy / 8.0);
  }`;
export const TILES_GLSL = TILE('sampler2D ready', 'texelFetch(ready, c, 0).r');
/** The same, told by numbers instead of a texture which tiles are there. */
export const PACKED_TILES_GLSL = TILE(`vec4 ready[${(N * N) / 4}]`, 'ready[(c.y * 8 + c.x) >> 2][c.x & 3]');
