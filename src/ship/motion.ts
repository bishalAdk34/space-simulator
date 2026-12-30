/** Longest step the springs are worked out in, seconds: short enough to stay true at a low frame rate. */
const STEP = 1 / 120;

/** Something heavy held by a spring and a damper: it takes time to get going, and swings a little past the mark. */
class Heavy {
  at = 0; rate = 0;
  /** `quick` is how fast it swings, rad/s; `damp` 1 comes to rest without swinging past, less swings longer. */
  constructor(private readonly quick: number, private readonly damp: number) {}
  step(dt: number, to: number): void { this.rate += ((to - this.at) * this.quick ** 2 - 2 * this.damp * this.quick * this.rate) * dt; this.at += this.rate * dt; }
}

/**
 * How the hull answers its thrusters. They push off the middle of its weight, so it leans into a push, levels out, and leans the other way
 * to brake; and it runs a little ahead of the camera that follows it. For the eye only: where the ship is and where it goes is worked out elsewhere.
 */
export class Motion {
  /** Radians about the ship's right, up and back axes. */
  private readonly nod = new Heavy(7, 0.6); private readonly swing = new Heavy(6, 0.75); private readonly lean = new Heavy(7.5, 0.55);
  /** Metres right, up and back. */
  private readonly x = new Heavy(5, 0.8); private readonly y = new Heavy(5, 0.8); private readonly z = new Heavy(3.5, 0.8);
  get pitch(): number { return this.nod.at; }
  get yaw(): number { return this.swing.at; }
  get roll(): number { return this.lean.at; }
  get offset(): [number, number, number] { return [this.x.at, this.y.at, this.z.at]; }
  /** Still swinging. */
  get moving(): boolean { return [this.nod, this.swing, this.lean, this.x, this.y, this.z].some((h) => Math.abs(h.at) + Math.abs(h.rate) > 1e-3); }

  /** `push` is the speeding up right, up and ahead, and `slide` the speed right and up, each as a share of the most there is. */
  update(dt: number, push: readonly number[], slide: readonly number[]): void {
    const [px, py, pz] = push, [vx, vy] = slide, n = Math.ceil(dt / STEP), h = dt / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      this.lean.step(h, -0.17 * px - 0.26 * vx); this.nod.step(h, 0.08 * py + 0.12 * vy + 0.05 * pz); this.swing.step(h, -0.04 * px - 0.05 * vx);
      this.x.step(h, 0.4 * px + 1.5 * vx); this.y.step(h, 0.3 * py + 1.5 * vy); this.z.step(h, -1.1 * pz);
    }
  }
}
