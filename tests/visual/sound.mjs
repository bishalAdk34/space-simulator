// Renders the cabin sound without speakers and measures it: node tests/visual/sound.mjs
import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage(); p.on('pageerror', (e) => console.log(String(e)));
await p.goto('http://localhost:5178/data/credits.json');
const rows = await p.evaluate(async () => {
  const { Cabin } = await import('/src/ship/sound.ts'), base = { main: 0, jets: 0, cruise: 0, jump: 0, air: 0, pace: 0, inside: true, alarm: false };
  const cases = { idle: {}, engine: { main: 1 }, jets: { jets: 1 }, cruise: { cruise: 1, pace: 0.7 }, alarm: { alarm: true }, outside: { inside: false, main: 1 }, muted: { main: 1, mute: true }, everything: { main: 1, jets: 1, cruise: 1, pace: 1, alarm: true }, click: { hit: 'click' }, thud: { hit: 'thud' }, struck: { hit: 'struck' }, 'struck in cruise': { hit: 'struck', cruise: 1, pace: 0.7, file: true }, 'struck outside': { hit: 'struck', inside: false }, 'struck muted': { hit: 'struck', mute: true }, 'rock file': { hit: 'struck', rock: true, file: true }, 'rock file in cruise': { hit: 'struck', rock: true, file: true, cruise: 1, pace: 0.7 }, 'two rocks file': { hit: 'struck', rock: true, file: true, times: 2, cruise: 1, pace: 0.7 }, 'rock file outside': { hit: 'struck', rock: true, file: true, inside: false }, 'rock file muted': { hit: 'struck', rock: true, file: true, mute: true }, whoosh: { hit: 'whoosh' }, gun: { hit: 'gun' }, 'gun outside': { hit: 'gun', inside: false }, 'gun muted': { hit: 'gun', mute: true }, burst: { hit: 'gun', times: 12 }, explosion: { hit: 'explosion' }, 'coasting file': { file: true }, 'engine file': { main: 1, file: true }, 'cruise file': { cruise: 1, pace: 0.7, file: true }, 'cruise file outside': { cruise: 1, pace: 0.7, file: true, inside: false }, 'cruise file muted': { cruise: 1, file: true, mute: true }, 'gun file': { hit: 'gun', file: true }, 'burst file': { hit: 'gun', file: true, times: 12 }, 'burst file outside': { hit: 'gun', file: true, times: 12, inside: false }, 'burst file muted': { hit: 'gun', file: true, times: 12, mute: true }, 'explosion file': { hit: 'explosion', file: true }, 'explosion file outside': { hit: 'explosion', file: true, inside: false }, 'explosion file muted': { hit: 'explosion', file: true, mute: true }, 'explosion outside': { hit: 'explosion', inside: false }, 'explosion muted': { hit: 'explosion', mute: true } };
  return Promise.all(Object.entries(cases).map(async ([name, c]) => {
    const rate = 32000, ctx = new OfflineAudioContext(1, rate * 4, rate), s = new Cabin(ctx); s.muted = !!c.mute; if (c.file) await s.fetchRecordings('/sounds'); s.update({ ...base, ...c });
    for (let k = 1; k < (c.times ?? 1); k++) ctx.suspend(2.5 + k * 0.11).then(() => { s[c.hit](1, c.rock); ctx.resume(); });
    ctx.suspend(2.5).then(() => { if (c.hit) s[c.hit](1, c.rock); s.update({ ...base, ...c }); ctx.resume(); });
    const d = (await ctx.startRendering()).getChannelData(0), part = d.subarray(rate * 2.4), db = (v) => +(20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);
    let e = 0, peak = 0, bad = 0; for (const v of part) { e += v * v; peak = Math.max(peak, Math.abs(v)); if (!Number.isFinite(v)) bad++; }
    const band = (lo, hi) => { let sum = 0; for (let f = lo; f < hi; f *= 1.06) { let re = 0, im = 0; for (let i = 0; i < 16384; i++) { const w = 0.5 - 0.5 * Math.cos(6.28319 * i / 16384), a = 6.28319 * f * i / rate; re += part[i] * w * Math.cos(a); im += part[i] * w * Math.sin(a); } sum += (re * re + im * im) * f * 0.06; } return sum; };
    const at = d.subarray(rate * 2.5, rate * 2.54), before = d.subarray(rate * 2.4, rate * 2.44), rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
    const lo = band(25, 120), mid = band(120, 1000), hi = band(1000, 9000), all = lo + mid + hi || 1;
    return { name, rms: db(Math.sqrt(e / part.length)), peak: db(peak), low: Math.round(lo / all * 100), mid: Math.round(mid / all * 100), high: Math.round(hi / all * 100), jump: +(db(rms(at)) - db(rms(before))).toFixed(1), bad };
  }));
});
console.table(rows); await b.close();
