import { ClampToEdgeWrapping, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, Vector3, Vector4, type WebGLRenderer } from 'three';
import { decode } from './decode';

/** Satellite photos of the Earth without clouds, 10 m to a pixel, as squares of longitude and latitude. See the credits. */
const SOURCE = (z: number, x: number, y: number): string => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/WGS84/${z}/${y}/${x}.jpg`;
/** How the makers ask to be named. */
export const PHOTO_CREDIT = 'Sentinel-2 cloudless 2016 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016)';
/** Levels of detail, coarse to fine: pixels of about 150, 38 and 10 m. Each is fetched only below its height, km, so that a ship in orbit leaves the server alone. */
const LEVELS = [{ z: 9, from: 150 }, { z: 11, from: 110 }, { z: 13, from: 50 }];
const N = 8, SIZE = 256, SLOTS = N * N, AT_ONCE = 8;
/** Seconds to wait after a square could not be had. */
const PAUSE = 20;
/** Squares a second a ship may cross and still have them fetched: faster, they would be gone before they came. */
const FASTEST = 1.5;
const mod = (a: number, b: number): number => ((a % b) + b) % b;

/** Which squares of a level surround a map position (v = 0 at the south pole), nearest first, and where in them the position lies. */
export function around(z: number, u: number, v: number): { x0: number; y0: number; at: [number, number]; squares: { x: number; y: number; slot: number }[] } {
  const rows = 2 ** z, cols = rows * 2, fx = mod(u, 1) * cols, fy = (1 - v) * rows, x0 = Math.round(fx) - N / 2, y0 = Math.min(rows - N, Math.max(0, Math.round(fy) - N / 2)), squares: { x: number; y: number; slot: number; d: number }[] = [];
  for (let y = y0; y < y0 + N; y++) for (let x = x0; x < x0 + N; x++) squares.push({ x: mod(x, cols), y, slot: mod(y, N) * N + mod(x, N), d: Math.hypot(x + 0.5 - fx, y + 0.5 - fy) });
  return { x0, y0, at: [fx - x0, fy - y0], squares: squares.sort((a, b) => a.d - b.d) };
}

/** Real photos of the ground round a ship that comes down to Earth, fetched as it goes. Without a connection the map in the game does instead. */
export class Photos {
  readonly uniforms;
  private readonly texture = new DataArrayTexture(null, N * SIZE, N * SIZE, LEVELS.length);
  private readonly ready = new Float32Array(SLOTS * LEVELS.length);
  private readonly slots = new Array<string>(SLOTS * LEVELS.length).fill('');
  private readonly packed = Array.from({ length: (SLOTS * LEVELS.length) / 4 }, () => new Vector4());
  private readonly uploads: { slot: number; key: string; image: ImageBitmap }[] = [];
  private busy = 0;
  private quietUntil = 0;
  private told = false;
  private last = { u: 0, v: 0, t: 0, pace: 0 };

  constructor(anisotropy: number) {
    const t = this.texture;
    t.format = RGBAFormat; t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.wrapR = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
    t.source.dataReady = false; t.needsUpdate = true; // reserve memory only
    this.uniforms = { uPhoto: { value: t }, uPhotoReady: { value: this.packed }, uPhotoAt: { value: LEVELS.map(() => new Vector4()) }, uPhotoOn: { value: 0 } };
  }

  /** True once photos can be seen. */
  get shown(): boolean { return this.uniforms.uPhotoOn.value > 0; }
  get idle(): boolean { return !this.busy && !this.uploads.length; }

  update(renderer: WebGLRenderer, u: number, v: number, height: number): void {
    const now = performance.now(), l0 = this.last, gone = Math.max(Math.abs(mod(u - l0.u + 0.5, 1) - 0.5) * 2, Math.abs(v - l0.v)), dt = Math.max(1e-3, (now - l0.t) / 1000), pace = l0.pace + (Math.min(gone / dt, 1) - l0.pace) * Math.min(1, dt * 4); this.last = { u, v, t: now, pace };
    LEVELS.forEach((l, k) => {
      const { x0, y0, at, squares } = around(l.z, u, v); this.uniforms.uPhotoAt.value[k].set(at[0], at[1], mod(x0, N), mod(y0, N));
      for (const { x, y, slot } of squares) {
        const s = k * SLOTS + slot, key = `${l.z}/${x}/${y}`; if (this.slots[s] === key) continue;
        this.ready[s] = 0; this.slots[s] = '';
        if (height > l.from || this.busy >= AT_ONCE || pace * 2 ** l.z > FASTEST || now < this.quietUntil) continue;
        this.slots[s] = key; void this.fetchSquare(s, key, l.z, x, y);
      }
    });
    for (let i = 0; i < 3 && this.uploads.length; i++) {
      const t = this.uploads.shift()!;
      if (this.slots[t.slot] === t.key) {
        const src = new Texture(t.image), q = t.slot % SLOTS; src.format = RGBAFormat; src.colorSpace = SRGBColorSpace; src.generateMipmaps = false; src.minFilter = LinearFilter; src.flipY = false;
        this.texture.generateMipmaps = i === 2 || !this.uploads.length; // smaller sizes once a frame
        renderer.copyTextureToTexture(src, this.texture, null, new Vector3((q % N) * SIZE, Math.floor(q / N) * SIZE, Math.floor(t.slot / SLOTS)));
        this.texture.generateMipmaps = true; src.dispose(); this.ready[t.slot] = 0.02;
      }
      t.image.close();
    }
    let on = 0;
    for (let i = 0; i < this.ready.length; i++) { if (this.ready[i] > 0) { this.ready[i] = Math.min(1, this.ready[i] + 0.05); if (i < SLOTS) on = 1; } this.packed[i >> 2].setComponent(i & 3, this.ready[i]); }
    this.uniforms.uPhotoOn.value = on;
  }

  private async fetchSquare(slot: number, key: string, z: number, x: number, y: number): Promise<void> {
    this.busy++;
    try {
      const r = await fetch(SOURCE(z, x, y), { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(`answer ${r.status}`);
      this.uploads.push({ slot, key, image: await decode(await r.blob(), false) });
    } catch (e) {
      if (!this.told) { this.told = true; console.info('Satellite photos cannot be had now, so the ground is drawn from the map in the game.', e); }
      this.quietUntil = performance.now() + PAUSE * 1000; if (this.slots[slot] === key) this.slots[slot] = '';
    } finally { this.busy--; }
  }
}

/**
 * GLSL: looks the photos up. The Earth's shader matches their brightness over a few km to the map's, so that nothing jumps on the way down. `uUp` is the place under the camera.
 */
export const PHOTO_GLSL = /* glsl */ `
  uniform mediump sampler2DArray uPhoto; uniform vec4 uPhotoReady[${(SLOTS * LEVELS.length) / 4}], uPhotoAt[${LEVELS.length}]; uniform float uPhotoOn; uniform vec3 uUp;
  /** Map position from the place under the camera, turned from it rather than found from scratch, or metres would be lost. */
  vec2 fromHere(vec3 p) {
    float f0 = length(uUp.xy), f1 = length(p.xy);
    return vec2(atan(uUp.x * p.y - uUp.y * p.x, dot(uUp.xy, p.xy)) / 6.28318531, atan(p.z * f0 - uUp.z * f1, f0 * f1 + uUp.z * p.z) / 3.14159265);
  }
  vec4 photo(int k, vec2 off, vec2 dx, vec2 dy, float rows, float blur) {
    vec2 size = vec2(2.0 * rows, -rows), rel = uPhotoAt[k].xy + off * size, edge = min(rel, 8.0 - rel), gx = dx * size, gy = dy * size;
    float w = clamp(2.0 * min(edge.x, edge.y), 0.0, 1.0) * (1.0 - smoothstep(6.0, 14.0, ${SIZE}.0 * sqrt(min(dot(gx, gx), dot(gy, gy)))));
    if (w <= 0.0) return vec4(0.0);
    vec2 t = uPhotoAt[k].zw + rel; ivec2 c = ivec2(mod(floor(t), 8.0)); int i = k * ${SLOTS} + c.y * 8 + c.x;
    w *= uPhotoReady[i >> 2][i & 3]; if (w <= 0.0) return vec4(0.0);
    return vec4(blur > 0.0 ? textureLod(uPhoto, vec3(t / 8.0, float(k)), blur).rgb : textureGrad(uPhoto, vec3(t / 8.0, float(k)), gx / 8.0, gy / 8.0).rgb, w);
  }`;
/** Rows of squares in each level, for the shader. */
export const PHOTO_ROWS = LEVELS.map((l) => (2 ** l.z).toFixed(1));
