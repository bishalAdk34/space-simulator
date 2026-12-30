import { DirectionalLight, Euler, Group, HemisphereLight, Matrix4, PerspectiveCamera, PointLight, Quaternion, Scene, Vector3 } from 'three';
import { unit, type V3 } from '../math/vec';
import { FILTER_FROM } from '../sim/exposure';
import { SIDE, type Ship } from '../sim/ship';
import { Cockpit, type Action } from './cockpit';
import { attitude, lamps, orbit, travel, type Lamp, type Readout } from './displays';
import { craft } from '../data/ships';
import { Crew } from './crew';
import { Exterior } from './exterior';
import { drop, loadModel } from './model';
import { RaidView } from '../game/scene';
import { PUSH, TOP, type Raid } from '../game/raid';
import { Motion } from './motion';
import { Wingmen } from '../game/wings';

/** Light falling on the ship: directions in J2000 axes, strengths in lux by colour. */
export interface ShipLight { exposure: number; sun: V3; sunLux: V3; fill: V3; fillLux: V3 }

const SCREEN = 0.62; // brightness of a white line on the displays, as a share of display white: they dim themselves for the dark
const REST = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.075); // the pilot looks a little down
const PIVOT = new Vector3(0, 0.1, 1.6);

/** cockpit: the pilot's seat. nose: a clear view ahead. chase: behind the ship. orbit: turns round the ship. target: past the ship to the destination. */
export type View = 'cockpit' | 'nose' | 'chase' | 'orbit' | 'target';
export const VIEWS: readonly View[] = ['cockpit', 'nose', 'chase', 'orbit', 'target'];

/** The ship as seen by its pilot, or by a camera outside. Drawn in metres, in the ship's own axes. */
export class ShipView {
  readonly scene = new Scene();
  readonly glass = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.03, 4000);
  readonly cockpit = new Cockpit();
  readonly exterior = new Exterior();
  readonly crew = new Crew();
  /** The stick, lever and pedals as seen through the windows from outside. */
  private readonly twins = [this.cockpit.stick, this.cockpit.throttle, this.cockpit.pedals.L, this.cockpit.pedals.R].map((of) => { const copy = of.clone(); this.exterior.cabin.add(copy); return { of, copy }; });
  readonly near = new RaidView();
  readonly wings = new Wingmen();
  private raid: Raid | null = null;
  private readonly bank = new Quaternion();
  /** How the hull swings under its thrusters. */ private readonly motion = new Motion();
  mode: View = 'cockpit';
  lampOn = false;
  /** Where the pilot looks, radians; and the outside camera's place. */
  head = { yaw: 0, pitch: 0, held: false, fixed: false };
  orbit = { yaw: 0.65, pitch: -0.22, distance: 13 };
  shadowsStale = true;
  private readonly sun = new DirectionalLight(0xffffff, 1);
  private readonly fill = new DirectionalLight(0xffffff, 1);
  private readonly bounce = new HemisphereLight(0xffffff, 0x807868, 1);
  private readonly glow = [new PointLight(0xe6a23c, 1, 2.5, 2), new PointLight(0xe6a23c, 1, 2.5, 2)];
  private readonly flood = new PointLight(0xffc58a, 0, 4, 2);
  private readonly lastSun = new Vector3();
  /** Towards the Sun, ship axes. */
  private readonly sunAxis = new Vector3(0.5, 0.6, 0.6);
  private readonly sway = new Vector3();
  private readonly swaySpeed = new Vector3();
  private shake = 0;
  private turn = 0;
  private clock = 0;
  private exposure = 1;
  private lampKey = '';
  private readonly look = new Quaternion();
  /** The chase camera's own direction in J2000 axes: it trails behind the ship's turns. */
  private readonly trail = new Quaternion();

  constructor(private readonly ship: Ship) {
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    this.cockpit.touch = (at) => this.crew.press(at); this.flood.position.set(0, 0.27, -0.56);
    this.scene.add(this.sun, this.sun.target, this.fill, this.fill.target, this.bounce, this.spark, ...this.glow, this.flood, this.cockpit.group, this.exterior.group, this.wings.group, this.yard);
    this.glass.add(...this.cockpit.panes);
    this.setView('cockpit');
  }

  /** True in the pilot's seat. */
  get inside(): boolean { return this.mode === 'cockpit'; }
  setInside(v: boolean): void { this.setView(v ? 'cockpit' : 'orbit'); }

  /** Least light in the cabin, so that it can always be made out. */
  lift = 0;
  /** 0 to 1: how far the chase camera has tipped to show the ground of a landing. */ private tip = 0;
  private worn: string | null = null;
  /** Changes the ship seen from outside. False if its file is missing or broken; the ship then stays as it was. Null is the plain hull built in code, the only one with a window to see the pilot through. */
  async wear(id: string | null): Promise<boolean> {
    const c = id === null ? null : craft(id), now = c?.id ?? null; this.worn = now;
    const m = c ? await loadModel(c).catch((e: unknown) => { console.warn(`No model for ${c.name}`, e); return null; }) : null;
    if (this.worn !== now) { if (m) drop(m); return true; } // another was chosen meanwhile
    if (c && !m) return false;
    this.exterior.wear(m); this.arm(); this.shadowsStale = true; return true;
  }
  /** Shows what the ship meets on its way. */
  meet(raid: Raid): void { this.raid = raid; this.arm(); }
  /** Shots leave from the guns of the ship that is shown. */
  private arm(): void { if (this.raid && this.worn) this.raid.gun = craft(this.worn).gun; }
  /** Light of the guns, on the hull and in the cabin. */ private readonly spark = new PointLight(0xffa050, 0, 9, 1.6);
  /** A blow to the hull. */
  jolt(v: number): void { this.shake = Math.max(this.shake, v); }

  /** Looks in at the pilot through the window of the plain hull, while the outside camera is on. */
  portrait = false;
  /** Someone outside whom the free camera circles instead of the ship: metres, ship axes. */
  guest: Vector3 | null = null;
  /** The eyes of someone on foot, ship axes: the free camera is theirs for as long as they are out. */
  walker: { at: Vector3; look: Quaternion } | null = null;
  /** Holds what stands on the ground outside. Stays level while the ship leans. */
  readonly yard = new Group();

  setView(mode: View): void {
    document.body.classList.toggle('chase', mode === 'chase');
    const v = mode === 'cockpit'; this.mode = mode; this.trail.copy(this.ship.attitude); this.head.yaw = this.head.pitch = 0;
    this.cockpit.group.visible = this.glass.visible = v; this.exterior.group.visible = !v && mode !== 'nose'; this.shadowsStale = true;
    (v || mode === 'nose' ? this.cockpit.group : this.exterior.cabin).add(this.crew.group); this.crew.faceless = v;
    this.glow.forEach((g, i) => { g.position.set(i ? 0.2 : -0.2, -0.232, -0.7); if (!v) g.position.add(this.exterior.cabin.position); });
    const c = this.sun.shadow.camera, s = v ? 1.45 : 5; c.left = c.bottom = -s; c.right = c.top = s; c.near = 0.1; c.far = v ? 6 : 24; c.updateProjectionMatrix();
    this.sun.shadow.bias = v ? -0.0004 : -0.0012; this.sun.shadow.normalBias = v ? 0.0025 : 0.012; this.sun.target.position.set(0, v ? -0.2 : 0, v ? -0.05 : 1.6);
  }

  /** Moves the parts and the pilot's head. Returns the direction of view in J2000 axes. */
  update(dt: number, r: Readout, push: V3, state: Record<Action, boolean>, on: Set<Lamp>): Quaternion {
    const s = this.ship, h = this.head; this.clock += dt;
    if (!h.held && !h.fixed) { const k = Math.exp(-dt * 6); h.yaw *= k; h.pitch *= k; }
    // The body lags behind the ship: pushed back in the seat under thrust, with a light tremor from the engine.
    const want = new Vector3(-s.felt[0] - s.drag[0], -s.felt[1] - s.drag[1], s.felt[2] + s.drag[2]).multiplyScalar(0.9).clampLength(0, 0.02); want.x += s.spin[1] * 0.012; want.y -= s.spin[0] * 0.012;
    const g = this.raid, dodgeX = g ? g.ax / PUSH : 0, dodgeY = g ? g.ay / PUSH : 0; want.x -= dodgeX * 0.014; want.y -= dodgeY * 0.01;
    this.swaySpeed.addScaledVector(want.sub(this.sway), dt * 40).multiplyScalar(Math.exp(-dt * 9)); this.sway.addScaledVector(this.swaySpeed, dt);
    this.shake += ((s.out.main * 1 + s.out.side * 0.35 + s.out.turn * 0.15 + Math.min(1.6, s.hull.load * (s.air > 0 ? 0.25 : 0))) - this.shake) * (1 - Math.exp(-dt * 8));
    const t = this.clock, q = (a: number, b: number) => (Math.sin(t * a) + Math.sin(t * b + 1.7)) * 0.00022 * this.shake;
    const cam = this.camera;
    if (this.mode === 'nose') {
      this.look.setFromAxisAngle(new Vector3(0, 1, 0), h.yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), h.pitch)); cam.position.set(0, 0, 0);
    } else if (this.mode === 'chase') {
      this.tip += ((s.settling !== null || s.landed ? 1 : 0) - this.tip) * (1 - Math.exp(-dt * 0.8)); // from above, the ground can be seen coming up
      this.trail.slerp(s.attitude, 1 - Math.exp(-dt * 2.2));
      this.look.copy(s.attitude).invert().multiply(this.trail).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), h.yaw)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), h.pitch - 0.08 - this.tip * 0.42));
      cam.position.set(0, 1.9, this.orbit.distance).applyQuaternion(this.look).add(PIVOT); // the ship sits a little below the middle, clear of what lies ahead
    } else if (this.mode === 'target') {
      const to = new Vector3(...unit(r.world.to(r.target, s.position))).normalize().applyQuaternion(s.attitude.clone().invert()), up = Math.abs(to.y) > 0.95 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
      this.look.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(), to, up));
      cam.position.set(3.2, 2, this.orbit.distance).applyQuaternion(this.look).add(PIVOT);
    } else if (this.inside) {
      this.look.setFromAxisAngle(new Vector3(0, 1, 0), h.yaw + q(83, 131)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), h.pitch + q(97, 149))).multiply(REST);
      cam.position.copy(this.sway).add(new Vector3(q(71, 113) * 1.5, q(89, 127) * 1.5, 0)).add(new Vector3(-Math.sin(h.yaw) * 0.06, 0, (1 - Math.cos(h.yaw)) * -0.05));
    } else {
      const o = this.orbit; this.look.setFromAxisAngle(new Vector3(0, 1, 0), o.yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), o.pitch));
      if (this.portrait) cam.position.set(-0.4, 0, 1.85).applyQuaternion(this.look).add(this.exterior.cabin.position).add(new Vector3(0, -0.22, -0.2)); // beside the menu, not behind it
      else if (this.walker) { this.look.copy(this.walker.look); cam.position.copy(this.walker.at); }
      else cam.position.set(0, 0, o.distance).applyQuaternion(this.look).add(this.guest ?? PIVOT);
    }
    cam.quaternion.copy(this.look); cam.updateMatrixWorld();
    // While dodging, the ship slides rather than turns: the stick is what slides it.
    const d = this.raid, dodge = d && d.armed ? d : null, one = (x: number) => Math.max(-1, Math.min(1, x)), turn = [one(s.spin[0] * 2.4 + (dodge ? dodge.vy / 34 : 0)), one(s.spin[1] * 2.8), one(s.spin[2] * 1.2 - (dodge ? dodge.vx / 34 : 0))];
    this.cockpit.animate(dt, push, turn, s.lever, state);
    if (this.inside || (this.exterior.open && this.mode !== 'nose')) {
      const a = dodge?.lock; this.crew.update(dt, this.cockpit, { sway: this.sway, turn, fire: !!d?.shots.some((k) => k.age < 0.12), glance: a && d ? { yaw: -Math.atan2(a.x - d.x, -a.z), pitch: Math.atan2(a.y - d.y, -a.z) } : null, shake: Math.min(1, this.shake / 12) });
      if (this.crew.moved) this.shadowsStale = true; for (const { of, copy } of this.twins) { copy.position.copy(of.position); copy.quaternion.copy(of.quaternion); }
    }
    this.exterior.animate(s.out.main, [s.felt[0] + dodgeX * SIDE, s.felt[1] + dodgeY * SIDE, s.felt[2]], s.out.turn, Math.min(1, 900 * this.exposure), this.raid?.power ?? 0);
    if (this.inside) { // one display a frame
      const c = this.cockpit, i = this.turn++ % 6;
      if (i < 3) { const d = c.screens[i]; [attitude, orbit, travel][i](d.canvas.getContext('2d')!, r); d.texture.needsUpdate = true; }
      const key = [...on].join(); if (key !== this.lampKey) { this.lampKey = key; c.lamps.forEach((l, k) => { lamps(l.canvas.getContext('2d')!, on, k as 0 | 1); l.texture.needsUpdate = true; }); }
    }
    // The ship leans into a slide. From the seat it is the world that tips.
    const m = this.motion, [kx, ky, kz] = s.kick, turned = this.mode === 'cockpit' || this.mode === 'nose', ship = this.exterior.group, part = turned ? 0.7 : 1; // less from the seat, where all the world tips
    m.update(dt, [kx + dodgeX, ky + dodgeY, kz], [kx * 0.3 + (g ? g.vx / TOP : 0), ky * 0.3 + (g ? g.vy / TOP : 0)]);
    this.bank.setFromEuler(new Euler(m.pitch * part, m.yaw * part, m.roll * part, 'ZYX')); if (!turned && m.moving) this.shadowsStale = true;
    if (turned) this.yard.quaternion.copy(this.bank).invert(); else this.yard.quaternion.identity();
    if (g) { ship.quaternion.copy(this.bank); 
      const { age, side, count } = g.shot, blast = age < 0.2 ? Math.exp(-age * 38) : 0, mouth = new Vector3(side * g.gun[0], g.gun[1], g.gun[2] - 0.06);
      this.exterior.shoot(age, mouth, count); this.spark.intensity = blast * (this.inside ? 0.5 : 7); if (this.inside) this.spark.position.set(side * 1.1, -0.1, -1.7); else this.spark.position.copy(mouth).add(new Vector3(0, 0.25, -0.35)).applyQuaternion(this.bank);
      const [ox, oy, oz] = m.offset; ship.position.set(ox, oy, oz + (age < 0.2 ? 0.035 * Math.exp(-age * 22) : 0)); // each round pushes the ship back a little
      this.wings.update(g, turned ? this.bank : null, Math.min(1, 900 * this.exposure));
      this.near.update(g, cam, turned ? this.bank : null, this.sunAxis, this.clock); }
    return turned ? s.attitude.clone().multiply(this.bank).multiply(this.look) : s.attitude.clone().multiply(this.look);
  }

  /** Sets every lamp in the cabin for the light outside and the present exposure. */
  light(l: ShipLight): void {
    const back = this.ship.attitude.clone().invert(), e = l.exposure, sun = new Vector3(...l.sun).applyQuaternion(back), fill = new Vector3(...l.fill).applyQuaternion(back); this.exposure = e;
    const set = (d: DirectionalLight, c: V3, cap: number) => { const top = Math.max(...c, 1e-9); d.color.setRGB(c[0] / top, c[1] / top, c[2] / top); d.intensity = Math.min(cap, top * e); };
    set(this.sun, l.sunLux, 400); set(this.fill, l.fillLux, 60);
    this.sun.position.copy(this.sun.target.position).addScaledVector(sun, this.inside ? 3 : 12); this.fill.position.copy(fill);
    this.sunAxis.copy(sun);
    if (this.lastSun.distanceToSquared(sun) > 2e-6) { this.lastSun.copy(sun); this.shadowsStale = true; }
    // Light that has bounced round the cabin. Sun counts only as far as it can come in through the windows.
    const open = this.inside ? 0.012 * Math.max(0, 0.35 - sun.z) + 0.001 : 0.0, sunTop = Math.max(...l.sunLux), fillTop = Math.max(...l.fillLux), inFill = this.inside ? 0.15 * Math.max(0.02, 0.45 - fill.z) : 0.02;
    this.bounce.intensity = Math.min(8, (sunTop * open + fillTop * inFill) * e);
    this.fill.intensity *= this.inside ? Math.max(0, 0.35 - fill.z) * 0.35 : 1; // no shadow of its own, so held back indoors
    // Displays: as bright as the pilot's eyes need, between what a dimmed and a full screen can give.
    // Beside a star the window darkens like a welder's visor. The displays are on this side of it, so they stay readable.
    const eye = e < FILTER_FROM ? FILTER_FROM * Math.min(6, Math.sqrt(FILTER_FROM / e)) : e, lum = Math.min(6000, Math.max(0.002, SCREEN / eye)) * eye;
    for (const d of this.cockpit.screens) d.material.emissiveIntensity = lum; for (const d of this.cockpit.lamps) d.material.emissiveIntensity = lum * 0.8;
    this.cockpit.labels.material.emissiveIntensity = lum * 0.45;
    for (const g of this.glow) { g.intensity = this.portrait ? 1.1 : this.inside ? lum * 0.028 : this.exterior.open ? lum * 0.3 : 0; g.color.setHex(this.portrait ? 0xffeedd : 0xe6a23c); }
    this.flood.intensity = this.lampOn && this.inside ? lum * 1.6 : 0;
    this.flood.visible = this.lampOn || this.clock < 0.05; // a lamp that is off still costs time; the first frame prepares both ways
    this.cockpit.glass.uSun.value.copy(sun); this.cockpit.glass.uLight.value.set(...l.sunLux).multiplyScalar(e);
    // Shocked air shines orange to white, but only when hit at more than about 2 km/s. About 6,000 cd/m^2 at the peak of an entry from low orbit.
    const s = this.ship, g = this.cockpit.glass, fast = Math.min(1, Math.max(0, Math.hypot(...s.wind) / 2 - 1)), hot = s.air > 0 ? Math.min(2, s.hull.entry / 1e6) * fast * fast : 0, shine = 6000 * hot * e;
    g.uGlow.value.set(1, 0.34 + 0.12 * hot, 0.06 + 0.12 * hot).multiplyScalar(shine); g.uTime.value = this.clock % 1000;
    if (hot > 0) g.uWind.value.set(...s.wind).normalize().applyQuaternion(back);
    // On the way the drive's glow fills the cabin, so it is never dark.
    const travel = this.raid?.power ?? 0; this.bounce.intensity = Math.max(this.bounce.intensity, travel * (this.inside ? 0.55 : 1.1), this.lift);
    // The same fire lights the ship.
    this.bounce.color.setRGB(1, 1, 1);
    if (hot > 0) { const b = Math.min(4, shine * 0.6), w = b / (b + this.bounce.intensity + 1e-9); this.bounce.color.setRGB(1, 1 - 0.5 * w, 1 - 0.75 * w); this.bounce.intensity = Math.min(8, this.bounce.intensity + b); }
    this.exterior.glow(g.uGlow.value, g.uWind.value, g.uTime.value);
  }

  /** The switch under a point on screen (-1 to 1 each way), if any. */
  pick(x: number, y: number): Action | null {
    if (!this.inside) return null;
    const c = this.camera, d = new Vector3(x, y, 0.5).unproject(c).sub(c.position).normalize(); let best: Action | null = null, near = 0.02;
    for (const s of this.cockpit.controls) { const o = s.at.clone().sub(c.position), along = o.dot(d); if (along < 0) continue; const off = o.addScaledVector(d, -along).length(); if (off < near) { near = off; best = s.action; } }
    return best;
  }
}
