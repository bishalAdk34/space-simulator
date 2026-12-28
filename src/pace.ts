const STEPS = [1, 0.85, 0.72, 0.6];

/**
 * Holds 60 frames a second on slower graphics by drawing the scene slightly smaller when needed.
 * Going back up is tried now and then, waiting longer each time it turns out to be too much.
 */
export class Pace {
  private level = 0;
  private slow = 0;
  private frames = 0;
  private calm = 0;
  private wait = 8;
  private raised = false;
  /** `floor` is how many steps down it may go. */
  constructor(private readonly floor = STEPS.length - 1) {}
  get scale(): number { return STEPS[this.level]; }

  /** Call once a frame with its length in seconds. */
  frame(dt: number): void {
    this.frames++;
    if (dt > 0.021 && dt < 0.09) this.slow++; // longer gaps are loading or a hidden tab, not drawing
    if (this.frames < 40) return;
    const bad = this.slow > 5;
    this.calm = bad ? 0 : this.calm + this.frames / 60;
    this.frames = this.slow = 0;
    if (bad && this.level < this.floor) {
      this.level++;
      if (this.raised) this.wait = Math.min(120, this.wait * 2);
      this.raised = false;
    } else if (!bad && this.level > 0 && this.calm > this.wait) { this.level--; this.calm = 0; this.raised = true; }
  }

  /** A new view may cost less: start again at full size. */
  reset(): void { this.level = this.slow = this.frames = this.calm = 0; this.wait = 8; this.raised = false; }
}
