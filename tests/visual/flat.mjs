// Lands from low over the steepest of many places on the real Moon, and tells how flat it came down: node tests/visual/flat.mjs folder
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto('http://localhost:5178/?play&quality=low'); await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 45000 });
const places = await page.evaluate(async () => {
  sim.run(false); window.nap = (n) => new Promise((r) => setTimeout(r, n)); const u = sim.u, s = sim.ship, draw = u.render.bind(u);
  sim.over('moon', 100, 1, 0.4); sim.board(); for (let i = 0; i < 400 && !u.mapped('moon'); i++) { sim.tick(0.016); await nap(20); }
  const g = u.globes.get('moon'); window.draw = true;
  // The ground is looked up at every step, as when every picture is drawn.
  window.look = () => { const { x, y, z } = u.states.get('moon').axes, c = u.states.get('moon').position, r = u.position.offset.map((v, i) => v - c[i]), d = Math.hypot(...r); g.foot = [x, y, z].map((a) => (a[0] * r[0] + a[1] * r[1] + a[2] * r[2]) / d); };
  u.render = (dt) => (window.draw ? draw(dt) : window.look());
  window.slope = () => { const up = g.foot, f = g.faces; return Math.acos(Math.min(1, up[0] * f[0] + up[1] * f[1] + up[2] * f[2])) * 57.3; };
  const all = []; for (let i = 0; i < 1500; i++) { const a = 0.3 + ((i * 0.618) % 1) * 1.0, r = (i * 2.399) % 6.283; sim.stand('moon', sim.spot('moon', a, r).up, 0); window.look(); all.push([slope(), a, r]); }
  return all.sort((p, q) => q[0] - p[0]).filter((_, i) => i % 12 === 0).slice(0, 8);
});
for (const [i, [was, a, r]] of places.entries()) {
  const res = await page.evaluate(async ([a, r]) => {
    const s = sim.ship, u = sim.u; window.draw = false; s.hull.reset(); const put = (h) => { sim.stand('moon', sim.spot('moon', a, r).up, h); sim.board(); window.look(); }; put(0); put(u.ground('moon') + 5);
    const p = s.fromHome(sim.world), w = sim.world.spin('moon'); s.velocity = [w[1] * p[2] - w[2] * p[1], w[2] * p[0] - w[0] * p[2], w[0] * p[1] - w[1] * p[0]];
    sim.tick(0.001); const flat = u.flat.bind(u); let search = 0; sim.world.flat = (id) => { const t = performance.now(), v = flat(id); search = performance.now() - t; return v; };
    sim.command('land'); let t = 0, off = 0, least = 99, text = '';
    for (let k = 0; k < 9000 && !s.landed && !s.hull.lost; k++) { sim.tick(1 / 30); t += 1 / 30; const d = s.pilot?.away ?? 0; off = Math.max(off, d); if (d > 0.1) { least = Math.min(least, s.nearest.height); if (d < 1 && !text) text = document.querySelector('#guide').textContent; } if (k % 300 === 0) await nap(1); }
    const end = { landed: s.landed, lost: s.hull.lost, now: +slope().toFixed(1), across: +off.toFixed(1), least: +(least * 1000).toFixed(0), t: Math.round(t), search: Math.round(search), hull: s.hull.sound, text }; window.draw = true; return end;
  }, [a, r]);
  console.log(`slope was ${was.toFixed(1)}`, JSON.stringify(res));
  if (i < 2) { await page.evaluate(async () => { sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.8, pitch: -0.25, distance: 16 }); for (let k = 0; k < 45; k++) { sim.tick(0.03); await nap(20); } }); await page.screenshot({ path: `${out}/${i + 1}.png` }); }
}
if (errors.length) console.log([...new Set(errors)].join('\n'));
await browser.close();
