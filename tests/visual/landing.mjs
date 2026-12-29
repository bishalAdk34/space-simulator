// Lands on the Moon or Mars and takes off again, with pictures on the way: node tests/visual/landing.mjs folder [angle from the Sun, radians] [turn round it] [moon or mars]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', angle = '0.9', round = '0.4', id = 'moon'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 400)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto('http://localhost:5178/?play&quality=low');
await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 45000 });
await page.evaluate(([a, r, id]) => { sim.run(false); sim.over(id, (id === 'mars' ? 4067 : 2085), a, r); sim.board(); }, [+angle, +round, id]);
// Pictures in between are left out to save the graphics card. The ground below is still looked up at every step, as when all are drawn.
await page.evaluate((id) => {
  const u = sim.u, draw = u.render.bind(u); window.draw = true;
  u.render = (dt) => { if (window.draw) return draw(dt); const { x, y, z } = u.states.get(id).axes, c = u.states.get(id).position, r = u.position.offset.map((v, i) => v - c[i]), d = Math.hypot(...r); u.globes.get(id).foot = [x, y, z].map((a) => (a[0] * r[0] + a[1] * r[1] + a[2] * r[2]) / d); };
}, id);
/** Flies on until `done`, a condition written in the page's terms, and lets maps load. */
const fly = (done, most, dt = 0.05) => page.evaluate(async ([done, most, dt]) => {
  const ok = new Function(`return ${done}`); let t = 0;
  for (let i = 0; t < most && !ok(); i++) { window.draw = i % 40 === 0; sim.tick(dt); t += dt; if (i % 40 === 0) await new Promise((r) => setTimeout(r, 4)); }
  window.draw = true;
  for (const s = performance.now(); !sim.u.settled && performance.now() - s < 2500;) { sim.u.render(0.016); await new Promise((r) => setTimeout(r, 60)); }
  const s = sim.ship; return { t: Math.round(t), stage: s.pilot?.stage, level: s.pilot?.level, landed: s.landed, height: +s.nearest.height.toFixed(4), speed: +s.speed.toFixed(4), hull: s.hull.sound, text: document.querySelector('#message').textContent, guide: document.querySelector('#guide').textContent, buttons: document.querySelector('#choices').innerText };
}, [done, most, dt]);
const shot = async (name) => { await page.evaluate(() => sim.tick(0.016)); await page.screenshot({ path: `${out}/${name}.png` }); };
const say = (name, r) => console.log(name, JSON.stringify(r));

say('waiting', await fly(`sim.u.mapped("${id}")`, 20)); await fly('false', 1);
await page.keyboard.press('KeyN');
say('braking', await fly('sim.ship.pilot?.stage === "descend" && sim.ship.nearest.height < 12', 300)); await shot('1-braking');
say('level', await fly('sim.ship.pilot?.level && sim.ship.nearest.height < 0.4', 150)); await shot('2-landing');
say('landed', await fly('sim.ship.landed', 60)); await fly('false', 2); await shot('3-landed');
await page.evaluate(() => { sim.view.setView('orbit'); Object.assign(sim.view.orbit, { yaw: 0.8, pitch: -0.12, distance: 14 }); }); await fly('false', 1); await shot('4-outside');
await page.evaluate(() => sim.view.setView('chase')); await fly('false', 3); await shot('5-chase');
await page.evaluate(() => sim.view.setView('cockpit'));
await page.keyboard.press('KeyG'); say('G on the ground', await fly('false', 0.2));
for (let i = 0; i < 4; i++) await page.keyboard.press('Period');
say('time runs', await fly('false', 5)); await shot('6-later');
await page.keyboard.press('KeyN');
say('climbing', await fly('sim.ship.nearest.height > 5', 90)); await shot('7-climbing');
say('orbit', await fly('!sim.ship.pilot', 400)); await fly('false', 0.5); await shot('8-orbit');
if (errors.length) console.log([...new Set(errors)].join('\n'));
await browser.close();
