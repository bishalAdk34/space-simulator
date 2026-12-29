// The ground close up: node tests/visual/ground.mjs folder [angle from the Sun, radians] [ship] [moon or mars]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', angle = '1.1', craft = 'cl505', id = 'moon'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 900)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
if (craft !== 'cl505') await page.addInitScript((c) => localStorage.setItem('solar-flight', JSON.stringify({ version: 1, craft: c })), craft);
await page.goto('http://localhost:5178/?play&quality=medium');
await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 45000 });
const state = await page.evaluate(async ([a, id]) => {
  sim.run(false); sim.hud.hidePrompt(); window.nap = (n) => new Promise((r) => setTimeout(r, n));
  window.settle = async () => { for (let i = 0; i < 60; i++) { sim.tick(0.016); await nap(15); if (i > 20 && sim.u.settled) break; } };
  /** Still over the ground at a height in km. */
  window.hang = (h) => {
    sim.along(id, 0, a, 0.9, 0, 0.4); sim.board(); sim.u.render(0.016); const g = sim.u.ground(id); sim.along(id, g + h, a, 0.9, 0, 0.4); sim.board();
    const s = sim.ship, r = s.fromHome(sim.world), w = sim.world.spin(id); s.velocity = [w[1] * r[2] - w[2] * r[1], w[2] * r[0] - w[0] * r[2], w[0] * r[1] - w[1] * r[0]]; sim.tick(0.016);
  };
  sim.over(id, 200, a, 0.4); sim.board(); for (let i = 0; i < 400 && !sim.u.mapped(id); i++) { sim.tick(0.016); await nap(20); }
  hang(0.012); sim.command('land'); for (let i = 0; i < 5000 && !sim.ship.landed; i++) { window.d = sim.tick(0.03); if (i % 8 === 0) await nap(1); }
  await settle(); return { landed: sim.ship.landed, stands: sim.ship.stands, rocks: sim.u.globes.get(id).close.rocks.shapes[0].instanceCount };
}, [+angle, id]);
console.log(JSON.stringify(state));
const shot = async (n, f) => { await page.evaluate(f); await page.evaluate(() => settle()); await page.screenshot({ path: `${out}/${n}.png` }); };
await shot('1-seat', () => {});
await shot('2-outside', () => { sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.8, pitch: -0.3, distance: 14 }); });
await shot('3-above', () => Object.assign(sim.view.orbit, { yaw: 2.4, pitch: -0.7, distance: 30 }));
await shot('4-chase', () => sim.view.setView('chase'));
await shot('5-30m', () => { hang(0.03); sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.8, pitch: -0.5, distance: 16 }); });
await shot('6-300m', () => { hang(0.3); sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.4, pitch: -0.9, distance: 16 }); });
await shot('7-2km', () => { hang(2); sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.4, pitch: -0.8, distance: 16 }); });
await shot('8-6km', () => { hang(6); });
if (errors.length) console.log([...new Set(errors)].join('\n'));
await browser.close();
