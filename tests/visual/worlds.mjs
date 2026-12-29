// Checks each world's whole-disc brightness and colour, as drawn, against its measured geometric albedo.
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 700, height: 700 } }), errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 900)); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:5178/?quality=high&play');
await page.waitForFunction(() => window.sim, null, { timeout: 45000 }).catch(() => undefined);
if (errors.length) console.log(errors.join('\n'));
const { LOOKS } = await page.evaluate(() => import('/src/data/looks.ts').then((m) => ({ LOOKS: m.LOOKS })));
for (const id of Object.keys(LOOKS)) {
  if (process.argv[2] && !process.argv.slice(2).includes(id)) continue;
  const got = await page.evaluate(async (id) => {
    const { u } = sim, len = (a) => Math.hypot(...a);
    sim.run(false); sim.bare(true);
    const sun = sim.place('sun'), c = sim.place(id), back = sun.map((v, i) => v - c[i]), d = len(back), b = u.seen.find((s) => s.body.id === id).body, R = b.equatorialRadius;
    u.position = sim.at(c.map((v, i) => v + (back[i] / d) * R * 60)); sim.zoom(2.4); u.look(back.map((v) => -v));
    const lux = 133000 / (d / 1.495978707e8) ** 2, k = 0.5 * Math.PI / lux; u.manualExposure = k;
    for (let i = 0; i < 4; i++) { u.render(0.016); await new Promise((r) => setTimeout(r, 30)); }
    const t = u.target, w = t.width, h = t.height, px = new Uint16Array(w * h * 4); u.renderer.readRenderTargetPixels(t, 0, 0, w, h, px);
    const f = (x) => { const e = (x >> 10) & 31, m = x & 1023; return e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24; };
    const s = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) for (let j = 0; j < 3; j++) s[j] += f(px[i + j]);
    const rad = Math.asin(1 / 60) / u.pixel, disc = Math.PI * rad * rad * (b.polarRadius / R);
    u.manualExposure = null;
    return s.map((v) => v / disc / 0.5);
  }, id);
  const want = LOOKS[id].albedo;
  console.log(id.padEnd(9), 'drawn', got.map((v) => v.toFixed(3)).join(' '), ' measured', want.map((v) => v.toFixed(3)).join(' '), ' ratio', got.map((v, i) => (v / want[i]).toFixed(2)).join(' '));
}
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no page errors');
await browser.close();
