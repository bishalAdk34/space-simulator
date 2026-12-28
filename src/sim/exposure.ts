/** What the eye or camera sees: part of the view filled by something, and how bright it is. */
export interface Lit { solidAngle: number; luminance: number }

// Darkest setting: still shows a magnitude 6.5 star at 1080p, the naked-eye limit.
export const MAX_EXPOSURE = 20;
/** Below this the window's filter does the work; sunlit cloud (3e4 cd/m^2) sits near mid-tone and only the Sun clips. */
export const FILTER_FROM = 9e-6;
const FILTERED = 0.576; // looking at a star's face through a filter: exposure times luminance
/** Where the brightest 1% of the view should land: just under white by day, half that at night, so that night looks like night. */
const highlight = (l: number) => 0.275 * (1 + Math.min(1, Math.max(0, (Math.log10(l) + 1) / 3)));
/** Surface of the Sun, cd/m^2. Nothing lit by a star comes within a sixteenth of the star itself. */
export const SUN_FACE = 1.6e9;

/** Exposure that suits the view: the brightest 1% lands just under white, and smaller lights count for less. */
export function meter(view: number, lit: Lit[], face = SUN_FACE): number {
  const SUN = face / 16;
  let need = Infinity, share = 0, sun = 0;
  for (const { solidAngle, luminance } of [...lit].sort((a, b) => b.luminance - a.luminance)) {
    const s = solidAngle / view;
    if (s <= 0 || luminance <= 0) continue;
    if (luminance > SUN) { sun += s; continue; }
    share += s;
    need = Math.min(need, highlight(luminance) / (luminance * Math.min(1, share / 0.01)));
  }
  let e = Math.min(MAX_EXPOSURE, Math.max(FILTER_FROM, need));
  if (sun > 0) {
    e = Math.min(e, (1.2e-4 * SUN_FACE) / face); // the Sun in view closes the lens down, but not so far that dawn on the limb is lost
    const f = Math.min(1, Math.max(0, (sun - 0.003) / 0.009)); // the filter drops in as its disc grows
    e = Math.exp(Math.log(e) + (Math.log(FILTERED / face) - Math.log(e)) * f);
  }
  return e;
}

/** Closing down takes about an eighth of a second, quick enough for a star rushing up at the end of a jump; adapting to the dark takes several seconds. */
export function adapt(now: number, target: number, dt: number): number {
  const rate = target < now ? 8 : 0.45;
  return Math.exp(Math.log(now) + (Math.log(target) - Math.log(now)) * (1 - Math.exp(-rate * dt)));
}
