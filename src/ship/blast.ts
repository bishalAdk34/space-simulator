import { random } from './material';

/** Guns and explosions worked out sample by sample, as plain numbers. They are built from noise, since a clean falling tone is what makes a made-up bang sound like a toy. */
type Rnd = () => number;
const TAU = Math.PI * 2;

/** Two gentle low-pass steps in a row. The corner may move with every sample. */
function dull(rate: number): (x: number, hz: number) => number {
  let a = 0, b = 0;
  return (x, hz) => { const w = TAU * Math.min(hz, rate * 0.22) / rate, k = w / (1 + w); a += k * (x - a); b += k * (a - b); return b; };
}
/** Struck metal: a few notes that do not fit together, the high ones dying first. */
function clank(out: Float32Array, rate: number, at: number, base: number, v: number, fall: number, rnd: Rnd): void {
  for (const ratio of [1, 1.53, 2.31, 3.17, 4.42]) {
    const f = base * ratio * (0.97 + rnd() * 0.06), life = fall / Math.sqrt(ratio), from = Math.floor(at * rate), n = Math.min(out.length - from, Math.floor(life * 7 * rate)), phase = rnd() * TAU, loud = v * (0.5 + rnd() * 0.5) / ratio;
    if (f > rate * 0.4) continue;
    const w = (TAU * f) / rate, fade = Math.exp(-1 / rate / life), co = Math.cos(w) * fade, si = Math.sin(w) * fade; let p = Math.cos(phase) * loud, q = Math.sin(phase) * loud;
    for (let i = 0; i < n; i++) { out[from + i] += q * Math.min(1, i / 12); const next = p * co - q * si; q = p * si + q * co; p = next; }
  }
}
/** What a fading level is multiplied by for each sample, if it falls to 1/e in `life` seconds. */
const fall = (rate: number, life: number): number => Math.exp(-1 / (rate * life));
/** Brings the loudest sample to `top` and lets the end run out to nothing. */
function finish(all: Float32Array[], rate: number, top: number): Float32Array[] {
  let peak = 0; for (const d of all) for (const v of d) peak = Math.max(peak, Math.abs(v));
  const end = Math.floor(rate * 0.08);
  for (const d of all) for (let i = 0; i < d.length; i++) d[i] *= (top / (peak || 1)) * Math.min(1, (d.length - 1 - i) / end);
  return all;
}

/** One round from a heavy cannon: the crack, the blast behind it, the kick in the frame, and the breech slamming home. */
export function shotWave(rate: number, seed: number): Float32Array[] {
  const rnd = random(seed), n = Math.floor(rate * 0.5), d = new Float32Array(n), body = dull(rate), kick = dull(rate), tail = dull(rate);
  const life = 0.032 + rnd() * 0.012, corner = 5200 + rnd() * 1800, low = 62 + rnd() * 10; let turn = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, x = rnd() * 2 - 1, rise = Math.min(1, t / 0.0006);
    turn += (TAU * (low + 90 * Math.exp(-t / 0.012))) / rate;
    const crack = x * Math.exp(-t / 0.0035) * 0.9;
    const blast = body(x, 260 + corner * Math.exp(-t / 0.022)) * Math.exp(-t / life) * 4.2;
    const push = (Math.sin(turn) * 0.75 + kick(x, 150) * 9) * Math.exp(-t / 0.055);
    const rest = tail(x, 700) * Math.exp(-t / 0.12) * 0.5;
    d[i] = Math.tanh((crack + blast + push) * 1.7 * rise) + rest * rise;
  }
  clank(d, rate, 0.034 + rnd() * 0.008, 840 + rnd() * 160, 0.07, 0.022, rnd);
  return finish([d], rate, 0.9);
}

/** A rock breaking on the hull, as heard inside: the blow, plates and frames ringing with it, then splinters rattling along the skin. */
export function strikeWave(rate: number, seed: number): Float32Array[] {
  const rnd = random(seed), n = Math.floor(rate * 1.5), d = new Float32Array(n), body = dull(rate), deep = dull(rate), grit = dull(rate);
  for (let i = 0; i < n; i++) {
    const t = i / rate, x = rnd() * 2 - 1, y = rnd() * 2 - 1, rise = Math.min(1, t / 0.001);
    d[i] = Math.tanh((x * Math.exp(-t / 0.004) * 0.7 + body(x, 180 + 2600 * Math.exp(-t / 0.03)) * Math.exp(-t / 0.07) * 5 + deep(y, 75) * Math.exp(-t / 0.16) * 16) * 1.5 * rise) + (x - grit(x, 1400)) * 0.1 * Math.exp(-t / 0.12) * rise;
  }
  for (const [v, base, life] of [[0.3, 118, 0.3], [0.2, 236, 0.2], [0.12, 540, 0.13]]) clank(d, rate, 0.002, base * (0.9 + rnd() * 0.2), v, life, rnd);
  for (let k = 0; k < 12; k++) clank(d, rate, 0.08 + rnd() ** 1.6 * 0.8, 700 + rnd() * 1800, 0.09 * (0.3 + rnd() * 0.7), 0.012 + rnd() * 0.02, rnd);
  return finish([d], rate, 0.95);
}

/** A raider going up: several bursts tumbling over each other, a boiling roar that dulls as it dies, then crackle and torn metal. Two ears, each with noise of its own. */
export function blastWave(rate: number, seed: number): Float32Array[] {
  const rnd = random(seed), n = Math.floor(rate * 4.2);
  // Fuel and tanks do not all go at once. Both ears hear the same bursts, a little to one side or the other.
  const bursts = [{ at: 0, v: 1, life: 0.16, side: 0 }]; for (let k = 0, at = 0.05; k < 6; k++) { bursts.push({ at, v: 0.75 * Math.exp(-at * 1.7) * (0.6 + rnd() * 0.5), life: 0.07 + rnd() * 0.16, side: rnd() * 1.2 - 0.6 }); at += 0.05 + rnd() * 0.16; }
  const metal = new Float32Array(n); for (let k = 0; k < 7; k++) clank(metal, rate, 0.25 + rnd() * rnd() * 2, 260 + rnd() * 900, 0.035 + rnd() * 0.03, 0.05 + rnd() * 0.09, rnd);
  const ears = [-1, 1].map((ear) => {
    const d = new Float32Array(n), fire = dull(rate), deep = dull(rate), far = dull(rate), boil = dull(rate), spit = dull(rate);
    const live = bursts.map((b) => ({ from: Math.floor(b.at * rate), v: b.v * (1 + ear * b.side * 0.5), slow: 0, quick: 0, a: fall(rate, b.life), b: fall(rate, 0.006), rise: 0 }));
    const flash = fall(rate, 0.0025); let pop = 0, bright = 0, glow = 0, weight = 0, under = 0, snap = 0, odds = 0;
    for (let i = 0; i < n; i++) {
      // The slow changes are worked out every 16th sample, which is far too often to hear.
      if (!(i & 15)) {
        const t = i / rate; bright = 110 + 5200 * Math.exp(-t / 0.16) + 900 * Math.exp(-t / 0.7); glow = 1.5 * Math.exp(-t / 0.6); weight = 11 * Math.exp(-t / 0.5);
        under = 4.5 * Math.min(1, t / 0.25) * Math.exp(-t / 0.95); snap = 0.4 * Math.exp(-t / 1.1) * Math.min(1, t / 0.12); odds = (55 * Math.exp(-t / 0.75)) / rate;
      }
      const x = rnd() * 2 - 1, y = rnd() * 2 - 1; let push = 0, sharp = 0;
      for (const b of live) {
        if (i < b.from) continue; if (i === b.from) b.slow = b.quick = b.v; if (b.slow < 1e-5) continue;
        b.rise = Math.min(1, b.rise + 1 / (rate * 0.0015)); push += b.slow * b.rise; sharp += b.quick * b.rise; b.slow *= b.a; b.quick *= b.b;
      }
      const churn = Math.max(0.25, 1 + boil(y, 11) * 28); // the fireball rolls, so the roar is never smooth
      const roar = fire(x, bright) * (push * 3.2 + glow * churn), boom = deep(y, 58) * (push * 15 + weight), rumble = far(x, 95) * under * churn;
      if (rnd() < odds) pop = 0.3 + rnd() * 0.7;
      const crackle = (x * pop - spit(x * pop, 900)) * snap; pop *= flash;
      d[i] = Math.tanh((x * sharp * 0.8 + roar + boom) * 1.25) + rumble + crackle + metal[i] * (1 + ear * 0.25);
    }
    return d;
  });
  return finish(ears, rate, 0.95);
}
