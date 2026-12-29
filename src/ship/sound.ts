import { blastWave, shotWave } from './blast';
import { random } from './material';

/** Samples a second for guns and blasts: enough for a crack, and quick to work out when sound first wakes. */
const WAVE_RATE = 32000;

export interface Heard { main: number; jets: number; cruise: number; /** 0 to 1: the jump drive building up, or running */ jump: number; /** 0 to 1: air rushing past the hull */ air: number; /** 0 to 1, how far up the scale of speeds */ pace: number; inside: boolean; alarm: boolean }

function noise(ctx: BaseAudioContext, seconds: number, kind: 'white' | 'pink' | 'brown', seed: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), join = Math.floor(ctx.sampleRate * 0.25), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), r = random(seed), raw = new Float32Array(n + join);
  let b0 = 0, b1 = 0, b2 = 0, w = 0;
  for (let i = 0; i < raw.length; i++) {
    const x = r() * 2 - 1;
    if (kind === 'white') raw[i] = x * 0.5;
    else if (kind === 'pink') { b0 = 0.99765 * b0 + x * 0.099; b1 = 0.963 * b1 + x * 0.2965; b2 = 0.57 * b2 + x * 1.0527; raw[i] = (b0 + b1 + b2 + x * 0.1848) * 0.16; } else { w = (w + 0.02 * x) / 1.02; raw[i] = w * 3.2; }
  }
  for (let i = 0; i < n; i++) { const k = i < join ? i / join : 1; d[i] = k < 1 ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]; } // blend the ends so the loop has no seam
  return b;
}

/**
 * Everything the pilot can hear, and nothing else: fans, the hum of the power supply, pumps, engines felt through the hull,
 * relays and alarms. All of it is made here; no recordings. Space outside is silent, and so is the outside camera, bar a trace.
 * The exceptions are the guns and a raider blowing up, which are heard from everywhere because it is more fun.
 */
export class Cabin {
  private readonly out: GainNode;
  private readonly dry: GainNode;
  /** For guns and blasts: not hushed in the outside views. */
  private readonly loud: GainNode;
  private readonly level: Record<'air' | 'hum' | 'engine' | 'rattle' | 'jets' | 'cruise', GainNode>;
  private readonly cruiseTone: OscillatorNode[];
  private readonly white: AudioBuffer;
  private readonly shots: AudioBuffer[];
  private readonly blasts: AudioBuffer[];
  private last = new Map<AudioBuffer[], number>();
  private jetsOn = false;
  private engineOn = false;
  private beep = 0;
  muted = false;

  constructor(private readonly ctx: BaseAudioContext) {
    const c = ctx, gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 6; limit.connect(c.destination);
    this.out = gain(0, limit); this.dry = gain(1, this.out); this.loud = gain(0, limit);
    // A small hard-walled cabin.
    const room = c.createConvolver(), ir = c.createBuffer(2, Math.floor(c.sampleRate * 0.3), c.sampleRate), rnd = random(3);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.exp(-i / c.sampleRate / 0.045) * 0.3; }
    room.buffer = ir; const send = gain(0.35, room); room.connect(this.out); this.dry.connect(send);
    const pink = noise(c, 5.3, 'pink', 1), brown = noise(c, 6.7, 'brown', 2); this.white = noise(c, 1, 'white', 5);
    const keep = (ears: Float32Array[]) => { const b = c.createBuffer(ears.length, ears[0].length, WAVE_RATE); ears.forEach((d, i) => b.getChannelData(i).set(d)); return b; };
    this.shots = [11, 12, 13, 14, 15, 16].map((k) => keep(shotWave(WAVE_RATE, k))); this.blasts = [21, 22, 23].map((k) => keep(blastWave(WAVE_RATE, k)));
    const loop = (b: AudioBuffer, filters: [BiquadFilterType, number, number, number?][], to: AudioNode, rate = 1) => {
      const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; let n: AudioNode = s;
      for (const [type, f, q, db] of filters) { const k = c.createBiquadFilter(); k.type = type; k.frequency.value = f; k.Q.value = q; if (db !== undefined) k.gain.value = db; n.connect(k); n = k; }
      n.connect(to); s.start(); return s;
    };
    const tone = (f: number, v: number, to: AudioNode, type: OscillatorType = 'sine') => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(gain(v, to)); o.start(); return o; };
    const wobble = (p: AudioParam, f: number, depth: number) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = depth; o.connect(g).connect(p); o.start(); };
    this.level = { air: gain(0.15, this.dry), hum: gain(0.022, this.dry), engine: gain(0, this.dry), rattle: gain(0, this.dry), jets: gain(0, this.dry), cruise: gain(0, this.dry) };
    const L = this.level;
    // Air through ducts: soft and wide, with the note of the fan blades just under it.
    loop(pink, [['lowpass', 900, 0.4], ['peaking', 310, 1.2, 5], ['highpass', 70, 0.5]], L.air); loop(pink, [['bandpass', 2600, 0.6]], gain(0.12, L.air), 0.83); wobble(L.air.gain, 0.07, 0.012);
    tone(147, 0.022, L.air); tone(147.6, 0.018, L.air);
    // Power supply at 400 Hz as on aircraft, kept faint, over a low pump.
    tone(400, 0.11, L.hum); tone(800, 0.035, L.hum); tone(1200, 0.012, L.hum); tone(49, 0.9, L.hum); tone(98.4, 0.35, L.hum); wobble(L.hum.gain, 0.31, 0.003);
    // Main engine: no roar, only what the structure carries. Weight at 30 to 90 Hz, loose fittings above.
    loop(brown, [['lowpass', 95, 0.9], ['peaking', 38, 2, 8]], L.engine); loop(brown, [['bandpass', 170, 1.4]], gain(0.5, L.engine), 1.21); loop(pink, [['bandpass', 640, 5], ['peaking', 640, 3, 6]], L.rattle, 1.1); wobble(L.rattle.gain, 13, 0.006);
    loop(pink, [['lowpass', 420, 0.8], ['peaking', 210, 2, 7]], L.jets, 1.4);
    // Cruise drive: two slow notes that beat against each other.
    this.cruiseTone = [tone(55, 0.5, L.cruise), tone(55.6, 0.5, L.cruise), tone(82.4, 0.16, L.cruise), tone(110.7, 0.07, L.cruise, 'triangle')];
  }

  private hit(at: number, f: number, q: number, v: number, fall: number): void {
    const c = this.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.white; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(v * (f > 300 ? 4.5 : 2.2), at); g.gain.exponentialRampToValueAtTime(1e-4, at + fall); s.connect(b).connect(g).connect(this.dry); s.start(at, (at * 7.3) % 0.7, fall + 0.02);
  }
  /** A switch under the thumb, then the relay it works. */
  click(): void { const t = this.ctx.currentTime; this.hit(t, 3100, 1.5, 0.5, 0.012); this.hit(t, 900, 2, 0.35, 0.02); this.relay(t + 0.045, 0.55); }
  relay(t = this.ctx.currentTime, v = 0.5): void { this.hit(t, 2100, 3, v, 0.014); this.hit(t + 0.004, 430, 4, v * 0.9, 0.03); this.hit(t + 0.011, 1700, 4, v * 0.4, 0.01); }
  /** A valve slams, or the ship touches something: heard as a knock in the hull. */
  thud(v: number): void { const t = this.ctx.currentTime; this.hit(t, 70, 1.4, 2.4 * v, 0.22); this.hit(t, 190, 2.5, 1.1 * v, 0.12); this.hit(t, 1200, 2, 0.12 * v, 0.03); }
  /** Plays one of several takes, never the same twice running, at a slightly different pitch and strength each time. */
  private take(all: AudioBuffer[], v: number, spread: number): void {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), was = this.last.get(all) ?? 0, now = (was + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
    this.last.set(all, now); s.buffer = all[now]; s.playbackRate.value = 1 + (Math.random() * 2 - 1) * spread; g.gain.value = v * (0.88 + Math.random() * 0.24); s.connect(g).connect(this.loud); s.start();
  }
  /** One round from the guns. */
  gun(): void { this.take(this.shots, 0.42, 0.05); }
  /** A raider blowing up. */
  explosion(): void { this.take(this.blasts, 1.5, 0.08); }
  /** Two calls of the alarm. */
  warn(): void { this.alarm(); this.beep = this.ctx.currentTime + 1.1; }
  private alarm(): void {
    const c = this.ctx, t = c.currentTime;
    [0, 0.16].forEach((d, i) => { const o = c.createOscillator(), k = c.createBiquadFilter(), g = c.createGain(); o.type = 'square'; o.frequency.value = i ? 620 : 780; k.type = 'lowpass'; k.frequency.value = 1800; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.085, t + d + 0.006); g.gain.setValueAtTime(0.085, t + d + 0.12); g.gain.linearRampToValueAtTime(0, t + d + 0.135); o.connect(k).connect(g).connect(this.dry); o.start(t + d); o.stop(t + d + 0.15); });
  }

  update(h: Heard): void {
    const t = this.ctx.currentTime, L = this.level, to = (p: AudioParam, v: number, s: number) => p.setTargetAtTime(v, t, s);
    to(this.out.gain, this.muted ? 0 : h.inside ? 0.9 : 0.12, 0.15); to(this.loud.gain, this.muted ? 0 : 0.6, 0.05);
    const jets = h.jets > 0.05, engine = h.main > 0.05;
    if (jets && !this.jetsOn) this.thud(0.28); if (!jets && this.jetsOn) this.relay(t, 0.14);
    if (engine && !this.engineOn) { this.relay(t, 0.4); this.thud(0.7); } if (!engine && this.engineOn) this.thud(0.35);
    this.jetsOn = jets; this.engineOn = engine;
    to(L.engine.gain, Math.max(h.main * 0.75, h.air * 0.8), engine ? 0.22 : 0.35); to(L.rattle.gain, Math.max(h.main * 0.06, h.air * 0.12), 0.3); to(L.jets.gain, h.jets * 0.3, 0.05);
    to(L.cruise.gain, Math.max(h.cruise * (0.07 + 0.06 * h.pace), h.jump * 0.2), 0.8); this.cruiseTone.forEach((o, i) => to(o.frequency, [55, 55.6, 82.4, 110.7][i] * (1 + 0.45 * Math.max(h.pace, h.jump * 1.6)), 0.6));
    if (h.alarm && t > this.beep) { this.alarm(); this.beep = t + 1.1; }
  }
}
