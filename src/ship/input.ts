import type { V3 } from '../math/vec';

/** What a key or pad button asks for once, as opposed to a control that is held. */
export type Command = 'assist' | 'cruise' | 'auto' | 'target-' | 'target+' | 'time-' | 'time+' | 'light' | 'sound' | 'view' | 'view-' | 'pick' | 'jump' | 'boost' | 'land' | 'door' | 'scan' | 'call' | 'explore' | 'log' | 'settings' | 'back' | 'list' | 'help' | 'credits' | 'close';
const KEYS: Record<string, Command> = { KeyZ: 'assist', KeyC: 'cruise', KeyJ: 'jump', KeyB: 'boost', KeyN: 'land', KeyE: 'door', KeyX: 'scan', KeyY: 'call', KeyI: 'explore', KeyO: 'log', KeyP: 'settings', KeyG: 'auto', BracketLeft: 'target-', BracketRight: 'target+', Comma: 'time-', Period: 'time+', KeyL: 'light', KeyM: 'sound', KeyV: 'view', KeyT: 'pick', Tab: 'list', KeyH: 'help', KeyK: 'credits', Escape: 'close' };
// Standard pad layout: https://w3c.github.io/gamepad/#remapping
const PAD: Record<number, Command> = { 0: 'auto', 1: 'back', 2: 'cruise', 3: 'assist', 8: 'view', 9: 'help', 10: 'light', 11: 'pick', 14: 'target-', 15: 'target+' };

const DEAD = 0.12;
export const stick = (v: number): number => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * ((Math.abs(v) - DEAD) / (1 - DEAD)) ** 1.6));

export class Input {
  /** Mouse steering, -1 to 1 each way, while the button is held. */
  steer: { x: number; y: number } | null = null;
  /** Change of view since last asked, in pixels. */
  private lookX = 0;
  private lookY = 0;
  looking = false;
  /** Looking round with the right button rather than the left. */ leaning = false;
  /** On foot the mouse turns the head and its button shoots. */ onFoot = false;
  private trigger_ = false;
  private trigger = false;
  /** Guns: the space bar, the mouse button that steers, or the right bumper. */
  get fire(): boolean { return this.trigger || this.trigger_ || !!this.steer || this.held.has(this.onFoot ? 'KeyF' : 'Space'); }
  private sighting = false;
  /** On foot: looking through the scope. */ get scope(): boolean { return this.sighting || this.held.has('KeyQ'); }
  get running(): boolean { return this.held.has('ShiftLeft') || this.held.has('ShiftRight'); }
  get jumping(): boolean { return this.held.has('Space') || this.held.has('KeyR'); }
  /** Seconds since anything was touched. */
  idle = 0;
  private leverMove = 0;
  private readonly held = new Set<string>();
  private readonly pressed = new Set<number>();
  private from = { x: 0, y: 0 };

  /** `grab` is asked first when the mouse goes down: true if a switch took the click. `turns` says whether dragging steers or looks. */
  constructor(target: HTMLElement, private readonly command: (c: Command) => void, private readonly grab: (x: number, y: number) => boolean, private readonly turns: () => boolean) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.idle = 0;
      const c = KEYS[e.code];
      if (e.code === 'Tab' || (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) || e.code.startsWith('Arrow')) e.preventDefault();
      if (c && !e.repeat) this.command(c === 'view' && e.shiftKey ? 'view-' : c);
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => { this.held.clear(); this.steer = null; this.trigger_ = this.sighting = false; this.looking = false; });
    // Mouse events rather than pointer events: a second button pressed while the first is down sends no pointerdown.
    target.addEventListener('mousedown', (e) => { if (!this.onFoot) return; if (e.button === 0) this.trigger_ = true; if (e.button === 2) this.sighting = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.trigger_ = false; if (e.button === 2) this.sighting = false; });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('pointerdown', (e) => {
      this.idle = 0;
      if (this.onFoot) { if (!document.pointerLockElement) void Promise.resolve(target.requestPointerLock?.()).catch(() => undefined); return; }
      if (e.button === 0 && this.grab(e.clientX, e.clientY)) return;
      target.setPointerCapture(e.pointerId); this.from = { x: e.clientX, y: e.clientY };
      if (e.button === 0 && !e.altKey && this.turns()) this.steer = { x: 0, y: 0 }; else { this.looking = true; this.leaning = e.button === 2; }
    });
    target.addEventListener('pointermove', (e) => {
      this.idle = Math.min(this.idle, 5);
      if (this.steer) { const r = innerHeight * 0.22, x = (e.clientX - this.from.x) / r, y = (e.clientY - this.from.y) / r, l = Math.max(1, Math.hypot(x, y)); this.steer = { x: x / l, y: y / l }; this.idle = 0; }
      if (this.looking || this.onFoot) { this.lookX += e.movementX; this.lookY += e.movementY; }
    });
    const up = () => { this.steer = null; this.looking = false; };
    target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
    target.addEventListener('wheel', (e) => { this.leverMove -= Math.sign(e.deltaY) * 0.05; this.idle = 0; }, { passive: true });
  }

  private key(plus: string, minus: string): number { return +this.held.has(plus) - +this.held.has(minus); }

  read(dt: number): { push: V3; turn: V3; lever: number; look: { x: number; y: number } } {
    this.idle += dt;
    const fine = !this.onFoot && this.running ? 0.25 : 1;
    let push = [this.key('KeyD', 'KeyA'), this.key('KeyR', 'KeyF'), this.key('KeyW', 'KeyS')], turn = [this.key('ArrowUp', 'ArrowDown'), this.key('ArrowLeft', 'ArrowRight'), this.key('KeyQ', 'KeyE')];
    let lever = this.leverMove, look = { x: this.lookX, y: this.lookY };
    this.leverMove = this.lookX = this.lookY = 0;
    if (this.steer) { const f = (v: number) => Math.sign(v) * Math.abs(v) ** 1.5; turn = [turn[0] - f(this.steer.y), turn[1] - f(this.steer.x), turn[2]]; }
    this.trigger = false;
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g || g.mapping !== 'standard') continue;
      const b = (i: number) => g.buttons[i]?.value ?? 0, a = (i: number) => stick(g.axes[i] ?? 0);
      push = [push[0] + a(0), push[1] - a(1), push[2] + b(7) - b(6)]; turn = [turn[0] + a(3), turn[1] - a(2), turn[2] + b(4) - b(5)];
      this.trigger = b(5) > 0.3;
      lever += (b(12) - b(13)) * dt * 0.6;
      g.buttons.forEach((k, i) => { if (k.pressed && !this.pressed.has(i)) { this.pressed.add(i); this.idle = 0; if (PAD[i]) this.command(PAD[i]); } else if (!k.pressed) this.pressed.delete(i); });
      if ([0, 1, 2, 3].some((i) => a(i)) || b(6) > 0.05 || b(7) > 0.05) this.idle = 0;
      break;
    }
    const cut = (v: number) => Math.max(-1, Math.min(1, v)) * fine;
    const out = { push: push.map(cut) as unknown as V3, turn: turn.map(cut) as unknown as V3, lever, look };
    if ([...out.push, ...out.turn].some((v) => v !== 0)) this.idle = 0;
    return out;
  }
}
