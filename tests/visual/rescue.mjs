// Flies the rescue on the Moon from the menu to the end, on autopilot, with pictures on the way: node tests/visual/rescue.mjs folder [address of the game]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', site = 'http://localhost:5178'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto(`${site}/?quality=low`);
await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 60000 });
const shot = async (name) => { await page.evaluate(() => { for (let i = 0; i < 3; i++) sim.tick(0.016); }); await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${name}.png` }); };
/** Flies on until `done` and lets maps load. Every step is drawn, as the mission reads the ground from the picture. */
const fly = async (name, done, most, dt = 0.05) => {
  const r = await page.evaluate(async ([done, most, dt]) => {
    const ok = new Function(`return ${done}`); let t = 0;
    for (let i = 0; t < most && !ok(); i++) { sim.tick(dt); t += dt; if (i % 20 === 0) await new Promise((r) => setTimeout(r, 4)); }
    for (const s = performance.now(); !sim.u.settled && performance.now() - s < 2500;) { sim.u.render(0.016); await new Promise((r) => setTimeout(r, 60)); }
    const s = sim.ship, m = sim.rescue; return { took: Math.round(t), stage: m?.stage, air: m && +m.air.toFixed(3), health: m && +m.health.toFixed(2), pilot: s.pilot?.stage, landed: s.landed, height: +s.nearest.height.toFixed(3), hull: +s.hull.sound.toFixed(2), say: document.querySelector('#message').textContent, radio: document.querySelector('#radio').textContent, beacon: document.querySelector('#beacon-text').textContent, buttons: document.querySelector('#choices').innerText.replace(/\n/g, ' ') };
  }, [done, most, dt]); console.log(name, JSON.stringify(r)); return r;
};
await page.click('text=Missions'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/0-menu.png` });
await page.click('text=Rescue on the Moon'); await page.waitForTimeout(1200); await page.evaluate(() => { sim.run(false); sim.ship.hull.hurt = () => {}; });
console.log(await page.evaluate(() => sim.site.name)); await shot('1-call');
await page.keyboard.press('KeyG'); await fly('trip', '!sim.ship.pilot', 200); await shot('2-moon');
await fly('maps', 'sim.u.mapped("moon") && sim.site.sure', 30); await page.keyboard.press('KeyN');
await fly('coming down', 'sim.ship.pilot?.stage === "descend" && sim.ship.nearest.height < 0.35', 200); await page.evaluate(() => sim.view.setView('chase')); await shot('3-down');
await fly('landed', 'sim.ship.landed', 90); await fly('look', 'false', 1.5); await shot('4-seen');
await fly('walking', 'false', 3); await shot('5-walking');
// One step after another, from the side.
await page.evaluate(() => { sim.view.orbit.yaw += 1.35; sim.view.orbit.distance = 4.5; }); for (let i = 0; i < 8; i++) { await page.evaluate(() => { for (let k = 0; k < 8; k++) sim.tick(0.024); }); await page.screenshot({ path: `${out}/walk-${i}.png` }); }
await page.evaluate(() => { sim.view.orbit.yaw -= 1.35; sim.view.orbit.distance = 6.5; }); await fly('nearly there', 'false', 9); await shot('6-near');
await fly('aboard', 'sim.rescue.stage === "home"', 60); await shot('7-aboard');
await page.keyboard.press('KeyN'); await fly('orbit', '!sim.ship.pilot', 200);
await page.keyboard.press('KeyG'); await fly('home', '!sim.rescue', 200); await shot('8-result');
console.log('saved', await page.evaluate(() => localStorage.getItem('solar-flight').match(/"missions":\{[^}]*\}/)?.[0]));
// Now without luck: the air runs out, then a second try from the Moon ends with the ship.
await page.click('text=Fly it again'); await page.waitForTimeout(1200); await page.keyboard.press('KeyG'); await fly('again', '!sim.ship.pilot', 200); await fly('orbit kept', 'false', 0.5);
await page.evaluate(() => { sim.rescue.air = 0.005; }); await fly('silent', '!sim.rescue', 20); await shot('9-silent');
await page.click('text=Try again from the Moon'); await page.waitForTimeout(1200); await fly('second try', 'false', 1); await page.evaluate(() => { sim.ship.hull.lost = 'crash'; }); await fly('lost', 'false', 7); await shot('10-lost');
await page.click('text=Home screen'); await page.waitForTimeout(400); await shot('11-home'); console.log('after', await page.evaluate(() => [sim.rescue, localStorage.getItem('solar-flight').match(/"missions":\{[^}]*\}/)?.[0]]));
if (errors.length) console.log([...new Set(errors)].join('\n'));
await browser.close();
