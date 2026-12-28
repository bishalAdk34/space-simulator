import {
  DepthTexture, FloatType, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, PerspectiveCamera, Quaternion, RepeatWrapping,
  Scene, SRGBColorSpace, Texture, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, DataTexture, PCFShadowMap,
} from 'three';
import { BODIES, type BodyData } from '../data/bodies';
import { STARS } from '../data/destinations';
import { parseStars, starPosition, type StarCatalogue, type StarName } from '../data/stars';
import { add, angle, dot, len, mul, sub, unit, type V3 } from '../math/vec';
import { LOOKS } from '../data/looks';
import { AIRS, EARTH_AIR, transmittance } from '../sim/atmosphere';
import { Clock } from '../sim/clock';
import { blackBody } from '../sim/colour';
import { Galaxy } from '../sim/galaxy';
import { adapt } from '../sim/exposure';
import { lunarPhase } from '../sim/moonlight';
import { reflectedLux, starLuminance, starLux, sunLuminance, sunLux } from '../sim/photometry';
import { at, relative, type Position } from '../sim/position';
import { sunVisible } from '../sim/shadow';
import { PC_KM } from '../sim/units';
import { develop } from './post';
import { MAX_EXPOSURE } from '../sim/exposure';
import { decode } from './decode';
import { EarthSurface } from './earth';
import { Globe } from './globe';
import { LightMeter } from './meter';
import { MoonHeights, MoonSurface } from './moon';
import { milkyWay } from './sky';
import { BodyPoints, StarField } from './stars';
import { Glare, StarSurface, SunSurface } from './sun';
import { FORMAT } from './tiles';
import { datum, type Depth, type Light, type Surface } from './surface';

interface MapInfo { sizes: Record<string, number>; ext: string; meanLinear: V3; quiet?: number; /** Height of the bands an 8K map is cut into, and of the whole map. */ strip?: number; height?: number }
export type Quality = 'low' | 'medium' | 'high';
export const QUALITY = { low: { steps: 6, samples: 0, ratio: 1, anisotropy: 2 }, medium: { steps: 10, samples: 0, ratio: 1, anisotropy: 4 }, high: { steps: 20, samples: 4, ratio: 2, anisotropy: 8 } } as const;
const FAR = 1e15; // km, about 100 light years
const NEAR = 1e-4; // 10 cm
const luma = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Something drawn in metres over the view of space: the ship. */
export interface Overlay {
  scene: Scene; camera: PerspectiveCamera;
  /** Light added by the window glass to the view behind it. */ glass: Scene;
  light(l: { exposure: number; sun: V3; sunLux: V3; fill: V3; fillLux: V3 }): void;
  /** Set when the Sun has moved relative to the ship; cleared once shadows are redrawn. */ shadowsStale: boolean;
  /** Things close to the ship, lit in screen brightness: drawn after exposure has been judged, so they do not sway it. */ near: { scene: Scene; visible: boolean };
}

export interface Seen { body: BodyData; rel: V3; distance: number; altitude: number; pixels: number }

async function image(url: string): Promise<ImageBitmap> {
  const r = await fetch(url);
  if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw new Error(`Missing ${url}. Run: npm run assets`);
  return decode(await r.blob(), true);
}

export class Universe {
  readonly renderer: WebGLRenderer;
  readonly camera = new PerspectiveCamera(50, 1, NEAR, FAR);
  position: Position = at([0, 0, 0]);
  exposure = 1;
  /** Set to a number to hold exposure still, as a camera on manual. */
  manualExposure: number | null = null;
  seen: Seen[] = [];
  readonly clock = new Clock(Date.now());

  /** 0 to 1: how far the sky is opened up while travelling, as if the eyes were fully used to the dark. */
  glowing = 0;
  private readonly uSky = { value: 1 };
  private readonly shared = { uExposure: { value: 1 }, uPixel: { value: new Vector2() }, uMask: { value: null as Texture | null }, uMaskSize: { value: new Vector2(1, 1) } };
  readonly galaxy: Galaxy;
  /** Colour of each star's light, against the Sun's as white. */
  private readonly tint = new Map<string, V3>([['sun', [1, 1, 1]]]);
  /** The star that lights the ship now, and the next brightest. */
  private lamps: [Seen, Seen] | [] = [];
  overlay: Overlay | null = null;
  private readonly cabin: WebGLRenderTarget;
  private readonly cabinSize = { value: new Vector2(1, 1) };
  private readonly blank = new DataTexture(new Uint8Array(4), 1, 1);
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly output = new Scene();
  private readonly globes = new Map<string, Surface>();
  private readonly glare: Glare;
  private readonly lightMeter: LightMeter;
  private readonly depthMode: Depth;
  private readonly linearFloat: boolean;
  /** Maps still on their way. */
  private loading = 0;
  private readonly level = new Map<string, string>();
  private readonly field: StarField;
  private readonly pointBodies: BodyPoints;
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(canvas: HTMLCanvasElement, readonly stars: StarCatalogue, readonly names: StarName[], private readonly maps: Record<string, MapInfo>, sky: ImageBitmap, skyMax: number, readonly quality: Quality, private readonly fineClouds: boolean) {
    // Reversed depth is faster and finer; logarithmic depth is the fallback where the GPU lacks it.
    const reversed = !!document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_clip_control');
    this.renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, reversedDepthBuffer: reversed, logarithmicDepthBuffer: !reversed, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthTexture: new DepthTexture(4, 4, FloatType), samples: QUALITY[quality].samples });
    const caps = this.renderer.capabilities;
    this.depthMode = caps.reversedDepthBuffer ? 'reversed' : caps.logarithmicDepthBuffer ? 'log' : 'normal';
    this.linearFloat = this.renderer.extensions.has('OES_texture_float_linear');
    this.galaxy = new Galaxy(stars, names);
    this.field = new StarField(stars, { ...this.shared, uExposure: this.uSky }, this.galaxy.taken);
    this.pointBodies = new BodyPoints(BODIES.length + STARS.length, this.shared);
    const back = milkyWay(this.upload(sky, false, 4), skyMax, this.uSky);
    [back, this.field.backdrop, this.field.near, this.pointBodies.points].forEach((o, i) => { o.renderOrder = i; this.scene.add(o); });
    const sunColour = blackBody(5772);
    for (const s of STARS) {
      const c = blackBody(s.teff).map((v, i) => v / sunColour[i]) as unknown as V3, colour = mul(c, 1 / luma(c));
      this.tint.set(s.id, colour);
      this.add(new StarSurface(s, colour, s.teff, s.cells ?? 0, this.shared, this.depthMode));
    }
    this.glare = new Glare(this.shared);
    this.glare.mesh.renderOrder = 1000;
    this.scene.add(this.glare.mesh);
    this.cabin = new WebGLRenderTarget(4, 4, { minFilter: LinearFilter, magFilter: LinearFilter, samples: quality === 'high' ? 4 : 0 });
    this.blank.needsUpdate = true;
    this.shared.uMask.value = this.blank;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.output.add(...[true, false].map((smooth) => { const m = develop(this.target.texture, this.shared.uMask, this.cabinSize, smooth); m.visible = smooth !== this.fine; return m; }));
    this.lightMeter = new LightMeter(this.target.texture, this.shared.uMask);
  }

  static async create(canvas: HTMLCanvasElement, skyLevel: '2k' | '4k' | '8k', quality: Quality, status: (s: string) => void): Promise<Universe> {
    const get = async (p: string) => {
      const r = await fetch(`/data/${p}`);
      if (!r.ok) throw new Error(`Missing /data/${p}. Run: npm run assets`);
      return r;
    };
    status('Loading star catalogue');
    const [bin, names, maps, sky, map] = await Promise.all([
      get('stars.bin').then((r) => r.arrayBuffer()), get('star-names.json').then((r) => r.json()),
      get('textures.json').then((r) => r.json()), get('milkyway.json').then((r) => r.json()),
      image(`/textures/milkyway_${skyLevel}.jpg`),
    ]);
    const u = new Universe(canvas, parseStars(bin), names, maps, map, sky.maxLuminance, quality, (await fetch('/data/earth_clouds.tiles', { headers: { Range: 'bytes=0-3' } })).status === 206);
    status('Loading surface maps');
    await Promise.all(BODIES.map((b) => u.load(b, '2k')));
    return u;
  }

  /** Sends a decoded picture to the graphics card, then frees the decoded copy: an 8K map is 134 MB. */
  private upload(bitmap: ImageBitmap, colour: boolean, channels: 1 | 2 | 4): Texture {
    const t = new Texture(bitmap);
    t.format = FORMAT[channels];
    t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
    t.wrapS = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = Math.min(QUALITY[this.quality].anisotropy, this.renderer.capabilities.getMaxAnisotropy());
    t.flipY = false; // already turned while decoding
    t.needsUpdate = true;
    this.renderer.initTexture(t);
    bitmap.close();
    return t;
  }

  /** Builds an 8K map from bands, one per frame, so neither memory nor frame rate suffers. */
  private async bands(name: string, info: MapInfo, colour: boolean, channels: 1 | 2 | 4): Promise<Texture> {
    const w = info.sizes['8k'], h = info.height!, band = info.strip!, t = new DataTexture(null, w, h, FORMAT[channels]);
    t.colorSpace = colour ? SRGBColorSpace : NoColorSpace;
    t.wrapS = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(QUALITY[this.quality].anisotropy, this.renderer.capabilities.getMaxAnisotropy());
    t.source.dataReady = false; // reserve memory only
    t.needsUpdate = true;
    const n = Math.ceil(h / band);
    for (let i = 0; i < n; i++) {
      const bitmap = await image(`/textures/${name}_8k_${i}.jpg`);
      await new Promise((r) => setTimeout(r, 16));
      const src = new Texture(bitmap);
      src.format = t.format; src.colorSpace = t.colorSpace; src.generateMipmaps = false; src.minFilter = LinearFilter; src.flipY = false;
      t.generateMipmaps = i === n - 1;
      this.renderer.copyTextureToTexture(src, t, null, new Vector2(0, h - i * band - bitmap.height));
      src.dispose();
      bitmap.close();
    }
    return t;
  }

  /** Maps are decoded one at a time to keep memory low. */
  private map(name: string, level: string, colour: boolean, channels: 1 | 2 | 4 = 4): Promise<Texture> {
    const info = this.maps[name];
    if (!info) throw new Error(`Missing map ${name}. Run: npm run assets`);
    const l = info.sizes[level] && info.sizes[level] <= this.renderer.capabilities.maxTextureSize ? level : '2k';
    const job = this.queue.then(async () => l === '8k' && info.strip ? this.bands(name, info, colour, channels) : this.upload(await image(`/textures/${name}_${l}.${info.ext}`), colour, channels));
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** Loads a body's maps at one size, then builds its surface or swaps the sharper maps in. */
  private async load(b: BodyData, level: '2k' | '8k'): Promise<void> {
    if (!b.map || this.level.get(b.id) === level) return;
    this.level.set(b.id, level);
    this.loading++;
    try {
      const old = this.globes.get(b.id), an = Math.min(QUALITY[this.quality].anisotropy, this.renderer.capabilities.getMaxAnisotropy()), get = (n: string, c = true) => this.map(n, level, c), grey = (n: string) => this.map(n, level, false, 1);
      if (b.id === 'earth') {
        const [day, night, clouds, water] = await Promise.all([get('earth_day'), grey('earth_night'), grey('earth_clouds'), grey('earth_water')]);
        if (old) (old as EarthSurface).setMaps({ day, night, clouds, water });
        else this.add(new EarthSurface(b, { day, night, clouds, water }, this.fineClouds, this.shared, this.depthMode, an, this.linearFloat, QUALITY[this.quality].steps));
      } else if (b.id === 'moon') {
        const [map, slope] = await Promise.all([get('moon'), this.map('moon_normal', level, false, 2)]);
        // At full Moon this ground reflects like a flat matte card, so its albedo equals the geometric albedo.
        if (old) { (old as MoonSurface).setMap(map); (old as MoonSurface).setSlope(slope); }
        else this.add(new MoonSurface(b, map, slope, b.geometricAlbedo / luma(this.maps.moon.meanLinear), this.shared, this.depthMode, an));
      } else if (b.kind === 'star') {
        const map = await grey(b.map);
        if (old) (old as SunSurface).setMap(map); else this.add(new SunSurface(b, map, this.maps[b.map].quiet ?? 1, this.shared, this.depthMode));
      } else {
        const slope = LOOKS[b.id].slope, ring = b.id === 'saturn';
        const [map, bumps, rings] = await Promise.all([get(b.map), slope ? this.map(slope, level, false, 2) : undefined, ring ? this.map('saturn_ring', level, false) : undefined]);
        if (old) (old as Globe).setMaps({ map, slope: bumps, ring: rings });
        else this.add(new Globe(b, { map, slope: bumps, ring: rings }, this.maps[b.map].meanLinear, this.shared, this.depthMode, QUALITY[this.quality].steps, this.linearFloat));
      }
    } catch (e) {
      if (!this.globes.has(b.id)) throw e; // nothing to show without it
      console.warn(`${b.name}: sharper maps failed to load, will try again.`, e);
      setTimeout(() => { if (this.level.get(b.id) === level) this.level.delete(b.id); }, 5000);
    } finally { this.loading--; }
  }

  private async loadHeights(): Promise<void> {
    const moon = this.globes.get('moon') as MoonSurface;
    if (this.level.has('heights')) return;
    this.level.set('heights', 'yes');
    this.loading++;
    try {
      moon.setHeights(await MoonHeights.load('/data/moon_height.bin'), this.linearFloat);
      this.scene.add(moon.meshes[moon.meshes.length - 1]);
    } finally { this.loading--; }
  }

  private add(g: Surface): void {
    this.globes.set(g.body.id, g);
    this.scene.add(...g.meshes);
  }

  /** True once every map and tile for this view has arrived. */
  get settled(): boolean {
    const near = (id: string, km: number) => (this.seen.find((s) => s.body.id === id)?.altitude ?? Infinity) < km;
    return !this.loading && (!near('earth', 9000) || (this.globes.get('earth') as EarthSurface).idle) && (!near('moon', 6000) || (this.globes.get('moon') as MoonSurface).idle) && [...this.globes.values()].every((g) => !(g instanceof Globe) || g.idle);
  }

  /** Height of solid ground under the camera, above the body's reference surface, km. */
  ground(id: string): number { return id === 'moon' ? (this.globes.get('moon') as MoonSurface).ground : 0; }

  get states() { return this.clock.states; }

  /** Share of full resolution the scene is drawn at; the finished picture is always full size. */
  private scale = 1;
  /** Edges smoothed by drawing with more samples, which only stronger graphics can do in time. */
  private get fine(): boolean { return this.cabin.samples > 0; }
  /** Gives the extra samples up for the cheaper way. False if that was done already. */
  coarser(): boolean {
    if (!this.fine) return false;
    for (const t of [this.cabin, this.target]) { t.samples = 0; t.dispose(); }
    this.output.children[0].visible = true; this.output.children[1].visible = false;
    return true;
  }
  setScale(v: number): void {
    if (v === this.scale) return;
    this.scale = v;
    const s = this.renderer.getDrawingBufferSize(new Vector2());
    this.target.setSize(Math.round(s.x * v), Math.round(s.y * v));
  }

  resize(width: number, height: number, ratio: number): void {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    const s = this.renderer.getDrawingBufferSize(new Vector2());
    this.target.setSize(Math.round(s.x * this.scale), Math.round(s.y * this.scale));
    const k = this.quality === 'low' ? 0.8 : 1;
    this.cabin.setSize(Math.round(s.x * k), Math.round(s.y * k));
    this.cabinSize.value.set(this.cabin.width, this.cabin.height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private get pixel(): number {
    return (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.target.height;
  }

  /** Points the camera along `dir`, with `up` towards the top of the screen. */
  look(dir: V3, up: V3 = [0, 0, 1]): void {
    this.camera.up.set(...up);
    this.camera.position.set(0, 0, 0);
    this.camera.lookAt(...dir);
  }

  /** J2000 direction to a pixel position (drawing-buffer pixels, origin top left), or null if behind. */
  project(dir: V3): { x: number; y: number } | null {
    const v = new Vector3(...unit(dir)).applyQuaternion(new Quaternion().copy(this.camera.quaternion).invert());
    if (v.z >= 0) return null;
    const p = this.pixel;
    return { x: this.target.width / 2 + v.x / -v.z / p, y: this.target.height / 2 - v.y / -v.z / p };
  }

  starRelativePc(i: number): V3 {
    const p = starPosition(this.stars, i), o = this.position;
    return [0, 1, 2].map((k) => p[k] - (o.anchor[k] + o.offset[k]) / PC_KM) as unknown as V3;
  }

  /** Where any body is, whichever star system it belongs to. */
  whereabouts(id: string): Position {
    const s = this.galaxy.of(id);
    if (s.id === 'sol') return at(this.states.get(id)!.position);
    if (this.starStamp !== this.clock.time) { this.starPlaces.clear(); this.starStamp = this.clock.time; for (const k of this.galaxy.systems.values()) if (k.id !== 'sol') for (const [i, v] of this.galaxy.states(k.id, this.clock.time)) this.starPlaces.set(i, at(v.position, k.anchor)); }
    return this.starPlaces.get(id)!;
  }
  private readonly starPlaces = new Map<string, Position>();
  private starStamp = NaN;
  /** Light of a star at a distance, lux. */
  private shine(b: BodyData, km: number): number { return b.id === 'sun' ? sunLux(km) : starLux(this.galaxy.absMag.get(b.id)!, km); }

  /** Light of a star at a place, after anything in the way, by colour. */
  private sunAt(p: Position, star: BodyData, skip?: string): V3 {
    const sun = star, toSun = relative(this.whereabouts(star.id), p), d = len(toSun), size = Math.asin(Math.min(1, sun.equatorialRadius / d));
    let c: V3 = [1, 1, 1];
    for (const s of this.seen) {
      if (s.body.kind === 'star' || s.body.id === skip) continue;
      const o = relative(at(this.states.get(s.body.id)!.position), p), od = len(o), along = dot(o, toSun) / d;
      if (along <= 0 || od > d) continue;
      c = mul(c, sunVisible(size, Math.asin(Math.min(1, s.body.equatorialRadius / od)), angle(o, toSun)));
      const air = s.body.id === 'earth' ? EARTH_AIR : AIRS[s.body.id];
      if (air) { // red light through the edge of the air
        const low = Math.sqrt(Math.max(0, od * od - along * along)) - air.radius;
        if (low < air.top) { const t = transmittance(air, Math.max(0, low), 0); c = [c[0] * t[0] ** 2, c[1] * t[1] ** 2, c[2] * t[2] ** 2]; }
      }
    }
    const k = this.shine(star, d), t = this.tint.get(star.id)!;
    return [c[0] * t[0] * k, c[1] * t[1] * k, c[2] * t[2] * k];
  }

  /** Bodies near `s` that could throw a shadow on it, and the light its neighbour reflects onto it. */
  private neighbours(s: Seen, toSun: V3): Pick<Light, 'shade' | 'fill'> {
    const own = this.states.get(s.body.id)!.position, sunDir = unit(toSun), shade: Light['shade'] = [];
    let fill: Light['fill'] = { dir: [1, 0, 0], lux: 0 };
    for (const o of BODIES) {
      const kin = o.parent === s.body.id || s.body.parent === o.id || (!!o.parent && o.parent === s.body.parent && o.id !== s.body.id);
      if (!kin) continue;
      const p = sub(this.states.get(o.id)!.position, own), d = len(p), along = dot(p, sunDir), miss = Math.sqrt(Math.max(0, d * d - along * along));
      // The half-shadow widens by about the Sun's angular size with distance.
      if (along > 0 && miss < s.body.equatorialRadius + o.equatorialRadius + d * (1.4e6 / len(toSun))) shade.push({ at: p, radius: o.id === 'earth' ? o.equatorialRadius + 25 : o.equatorialRadius }); // Earth's air widens its shadow
      const oSun = sub(this.states.get('sun')!.position, this.states.get(o.id)!.position), phase = angle(oSun, mul(p, -1));
      const lux = this.reflected(o, len(oSun), d, phase);
      if (lux > fill.lux) fill = { dir: unit(p), lux };
    }
    return { shade: shade.slice(0, 2), fill };
  }

  /** Overall colour of a world, from measurements where the map cannot be trusted. */
  private hue(b: BodyData): V3 { return LOOKS[b.id]?.albedo ?? this.maps[b.map!].meanLinear; }

  private reflected(b: BodyData, sunDist: number, dist: number, phase: number): number {
    return b.id === 'moon' ? reflectedLux(b.geometricAlbedo, b.meanRadius, sunDist, dist, 0) * lunarPhase(phase) : reflectedLux(b.geometricAlbedo, b.meanRadius, sunDist, dist, phase);
  }

  render(dt: number): void {
    // A still picture is metered until exposure settles; in flight it adapts over time.
    if (dt !== Infinity) { this.draw(dt); return; }
    for (let i = 0; i < 6; i++) { this.draw(Infinity); if (Math.abs(this.lightMeter.goal / this.exposure - 1) < 0.02) break; }
  }

  /** Draws the ship first, so that space hidden behind it can be skipped. */
  private drawCabin(): void {
    const o = this.overlay, r = this.renderer;
    this.shared.uMask.value = o ? this.cabin.texture : this.blank;
    this.shared.uMaskSize.value.set(this.target.width, this.target.height);
    if (!o) return;
    if (o.camera.fov !== this.camera.fov || o.camera.aspect !== this.camera.aspect) { o.camera.fov = this.camera.fov; o.camera.aspect = this.camera.aspect; o.camera.updateProjectionMatrix(); }
    const [main, second] = this.lamps as [Seen, Seen];
    // Beside a double star, the other sun lights the shadows.
    let best = this.shine(second.body, second.distance), fill: V3 = unit(second.rel), fillLux: V3 = mul(this.tint.get(second.body.id)!, best);
    for (const s of this.seen) {
      if (s.body.kind === 'star') continue;
      const toSun = relative(at(this.states.get('sun')!.position), at(this.states.get(s.body.id)!.position)), phase = angle(toSun, mul(s.rel, -1)), whole = this.reflected(s.body, len(toSun), s.distance, phase);
      // From low down only the ground close by is in view, and it is as bright as the Sun stands high over it. From 400 km up the whole disc is a good guide.
      const far = Math.min(1, Math.sqrt(Math.max(0, 1 - (s.body.meanRadius / s.distance) ** 2)) / 0.34) ** 6, lux = whole * far + this.reflected(s.body, len(toSun), s.distance, 0) * Math.max(0, Math.cos(phase)) * (1 - far);
      if (lux > best) { const m = this.hue(s.body); best = lux; fill = unit(s.rel); fillLux = mul(m, lux / luma(m)); }
    }
    const sunLux = this.sunAt(this.position, main.body);
    this.lightMeter.indoors = Math.max(...sunLux, ...fillLux);
    o.light({ exposure: this.exposure, sun: unit(main.rel), sunLux, fill, fillLux });
    r.shadowMap.needsUpdate = o.shadowsStale;
    o.shadowsStale = false;
    r.setRenderTarget(this.cabin);
    r.setClearColor(0, 0);
    r.clear();
    r.render(o.scene, o.camera);
    r.setClearColor(0, 1);
  }

  private draw(dt: number): void {
    const cam = this.camera, pixel = this.pixel, r = this.renderer;
    cam.updateMatrixWorld();
    if (this.manualExposure !== null) this.exposure = this.manualExposure;
    else this.exposure = dt === Infinity ? this.lightMeter.goal : adapt(this.exposure, this.lightMeter.goal, dt);
    this.shared.uExposure.value = this.exposure;
    this.uSky.value = this.exposure * (Math.max(this.exposure, MAX_EXPOSURE * 0.6) / this.exposure) ** this.glowing;
    this.shared.uPixel.value.set(pixel, this.target.height);
    r.info.reset();

    const sun = at(this.states.get('sun')!.position);
    const points: Parameters<BodyPoints['set']>[0] = [];
    this.seen = [...BODIES, ...STARS].map((b) => {
      const rel = relative(this.whereabouts(b.id), this.position), distance = len(rel);
      return { body: b, rel, distance, altitude: distance - datum(b).equator, pixels: (2 * b.equatorialRadius) / distance / pixel };
    });
    this.lamps = this.seen.filter((s) => s.body.kind === 'star').sort((a, b) => this.shine(b.body, b.distance) - this.shine(a.body, a.distance)).slice(0, 2) as [Seen, Seen];
    const lamp = this.lamps[0].body, face = (b: BodyData) => b.id === 'sun' ? sunLuminance(b.equatorialRadius) : starLuminance(this.galaxy.absMag.get(b.id)!, b.equatorialRadius);
    this.lightMeter.face = face(lamp);
    const discs: Seen[] = [];
    for (const s of this.seen) {
      const g = this.globes.get(s.body.id);
      if (!g) continue;
      const own = this.states.get(s.body.id), toSun = own ? relative(sun, at(own.position)) : ([0, 0, 1] as V3), axes = own?.axes ?? { x: [1, 0, 0] as V3, y: [0, 1, 0] as V3, z: [0, 0, 1] as V3 }, sunDist = len(toSun), star = s.body.kind === 'star';
      g.visible = s.pixels > 3;
      if (s.pixels <= 3) {
        const lux = star ? this.shine(s.body, s.distance) : this.reflected(s.body, sunDist, s.distance, angle(toSun, mul(s.rel, -1)));
        const m = star ? this.tint.get(s.body.id)! : this.hue(s.body);
        points.push({ dir: mul(s.rel, 1 / s.distance), lux, colour: mul(m, 1 / luma(m)) });
        continue;
      }
      discs.push(s);
      if (s.pixels > 700) void this.load(s.body, '8k');
      else if (s.pixels < 250) void this.load(s.body, '2k'); // give the memory back
      const light: Light = {
        rel: s.rel, axes, toSun: star ? [0, 0, 1] : toSun, sunRadius: BODIES[0].equatorialRadius, lux: star ? face(s.body) : sunLux(sunDist),
        ...(star ? { shade: [], fill: { dir: [1, 0, 0] as V3, lux: 0 } } : this.neighbours(s, toSun)), projection: cam.projectionMatrix, far: FAR,
      };
      if (g instanceof EarthSurface) g.refresh(light, r);
      else if (g instanceof MoonSurface) { if (s.altitude < 3000) void this.loadHeights(); g.refresh(light, r); }
      else if (g instanceof Globe) g.refresh(light, r, QUALITY[this.quality].anisotropy);
      else g.update(light);
    }
    this.pointBodies.set(points);
    // Discs never overlap in depth, so far-to-near order is exact and edges blend correctly.
    discs.sort((a, b) => b.distance - a.distance).forEach((s, i) => { this.globes.get(s.body.id)!.order = 10 + i; });

    const s = this.lamps[0], dir = new Vector3(...unit(s.rel)).applyQuaternion(cam.quaternion.clone().invert());
    const inside = s.pixels > 0.4 / pixel; // so close that the Sun fills the view: glare no longer means anything
    this.glare.u.uDir.value.copy(dir);
    // Once the Sun leaves the frame, the window's edge shades the glass.
    const ndc = dir.clone().applyMatrix4(cam.projectionMatrix), off = dir.z >= 0 ? 9 : Math.max(Math.abs(ndc.x), Math.abs(ndc.y)), shown = Math.min(1, Math.max(0, (1.4 - off) / 0.4));
    this.glare.u.uLight.value.set(...(inside || !shown ? ([0, 0, 0] as V3) : mul(this.sunAt(this.position, s.body), shown)));
    this.glare.mesh.visible = shown > 0 && !inside;
    this.field.setObserver(mul(add(this.position.anchor, this.position.offset), 1 / PC_KM));

    this.drawCabin();
    r.setRenderTarget(this.target);
    r.clear();
    r.render(this.scene, cam);
    if (this.overlay) r.render(this.overlay.glass, this.overlay.camera);
    this.lightMeter.update(r, this.exposure, dt === Infinity);
    if (this.overlay?.near.visible) { r.setRenderTarget(this.target); r.clearDepth(); r.render(this.overlay.near.scene, this.overlay.camera); }
    r.setRenderTarget(null);
    r.render(this.output, cam);
  }
}
