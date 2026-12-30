import type { Shout, Speaker } from '../game/shouts';

/** Speaks with the voices the browser brings along. Without any, whoever calls shows the words alone. */
const TONE: Record<Speaker, { pitch: number; rate: number }> = { station: { pitch: 0.75, rate: 1.02 }, folk: { pitch: 1.75, rate: 1.2 }, guard: { pitch: 0.55, rate: 1.15 }, soldier: { pitch: 0.7, rate: 1.2 } };
export class Voice {
  private readonly synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
  private turn = 0;
  get talking(): boolean { return !!this.synth && (this.synth.speaking || this.synth.pending); }
  /** False if somebody else is still talking. */
  say(s: Shout, muted: boolean): boolean {
    const y = this.synth; if (!y || muted) return true;
    if (this.talking) { if (!s.now) return false; y.cancel(); }
    const all = y.getVoices().filter((v) => v.lang.startsWith('en') && v.localService), u = new SpeechSynthesisUtterance(s.text), t = TONE[s.by]; // only voices on this computer, so nothing is sent anywhere
    if (!all.length) return true;
    u.voice = s.by === 'station' ? all[0] : all[1 + (this.turn++ % Math.max(1, all.length - 1))] ?? all[0]; u.lang = u.voice.lang;
    u.pitch = s.by === 'folk' ? t.pitch - Math.random() * 0.4 : t.pitch; u.rate = t.rate; u.volume = s.loud; y.speak(u); return true;
  }
  hush(): void { if (this.talking) this.synth!.cancel(); }
}
