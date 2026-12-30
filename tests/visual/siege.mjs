// Flies the battle over Titan with pictures on the way: node tests/visual/siege.mjs folder [address of the game] [win | lose] [near]
// `near` starts beside Titan instead of flying there from Earth.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const [out = 'shots', site = 'http://localhost:5178', part = 'win', from = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto(`${site}/?quality=low`);
await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 60000 });
const shot = async (name) => { await page.evaluate(() => { for (let i = 0; i < 2; i++) sim.tick(0.016); }); await page.screenshot({ path: `${out}/${name}.png` }); };
/** Flies on until `done`. With `fight` it lines up with raiders and shoots. */
const fly = async (name, done, most, fight = false, dt = 0.033) => {
  const r = await page.evaluate(async ([done, most, fight, dt]) => {
    const ok = new Function(`return ${done}`), keys = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space'], down = new Set(); let t = 0;
    const press = (k, on) => { if (on === down.has(k)) return; on ? down.add(k) : down.delete(k); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: k })); };
    for (let i = 0; t < most && !ok(); i++) {
      if (fight) { const r = sim.raid, a = r.aliens.find((k) => k.age > 0), dx = a && !r.lock ? a.x - r.x : 0, dy = a && !r.lock ? a.y - r.y : 0; press('KeyD', dx > 3); press('KeyA', dx < -3); press('KeyW', dy > 3); press('KeyS', dy < -3); press('Space', !!r.lock); }
      sim.tick(dt); t += dt; if (i % 20 === 0) await new Promise((r) => setTimeout(r, 1));
    }
    keys.forEach((k) => press(k, false));
    const s = sim.ship, m = sim.siege; return { took: Math.round(t), stage: m?.stage, wave: m?.wave, colony: m && +m.colony.toFixed(2), kills: m?.kills, foes: sim.raid.aliens.length, wings: sim.raid.wings.map((w) => +w.life.toFixed(2)), home: s.home, height: Math.round(s.nearest.height), hull: +s.hull.sound.toFixed(2), say: document.querySelector('#message').textContent, task: document.querySelector('#mission-task').textContent, radio: document.querySelector('#radio').textContent, result: document.querySelector('#result').innerText.replace(/\n+/g, ' | ') };
  }, [done, most, fight, dt]); console.log(name, JSON.stringify(r)); return r;
};
const saved = () => page.evaluate(() => localStorage.getItem('solar-flight').match(/"missions":\{[^}]*\}/)?.[0]);
await page.click('text=Missions'); await page.click('text=Defend Titan'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/0-menu.png` });
await page.click(part === 'win' ? 'text=Take 3 ships' : 'text=Take 2 ships'); await page.waitForTimeout(1500); await page.evaluate(() => sim.run(false));
await fly('start', 'false', 3); await shot('1-start'); await page.evaluate(() => sim.view.setView('chase')); await fly('wing', 'false', 1); await shot('2-wing');
await page.evaluate(() => sim.view.setView('cockpit')); if (from === 'near') await page.evaluate(() => { sim.over('titan', 3000); sim.board(); });
else { await page.keyboard.press('KeyG'); await fly('under way', 'sim.ship.cruising', 60); await fly('further', 'false', 6); await shot('3-travel'); }
await fly('there', 'sim.siege?.stage === "fight"', 300, true); 
if (part === 'win') {
  await fly('wave 1', 'sim.siege.wave === 1', 20); await fly('they come', 'false', 4); await shot('4-wave'); await page.keyboard.press('KeyC'); await fly('may not leave', 'false', 0.1);
  await fly('fighting', 'sim.siege.wave === 3', 200, true); await page.evaluate(() => sim.view.setView('chase')); await fly('third', 'false', 4, true); await shot('5-chase');
  await fly('mothership', 'sim.siege.wave === 4', 200, true); await fly('it comes', 'false', 5); await shot('6-mother'); await page.evaluate(() => sim.view.setView('cockpit')); await fly('at it', 'false', 1.5, true); await shot('7-mother');
  await fly('blast', '!sim.raid.aliens.some((a) => a.big)', 200, true); await fly('boom', 'false', 0.25); await shot('8-blast');
  await fly('over', '!sim.siege', 200, true); await page.keyboard.press('KeyN'); await fly('landed', '!!sim.ship.landed', 60); await page.keyboard.press('KeyE'); await fly('out', 'false', 0.3); await page.evaluate(() => { sim.ground.walkers = sim.ground.walkers.filter((w) => w.kind !== 'foe'); sim.ground.drops = []; }); await fly('on foot', 'sim.ground.wave === 1', 20); await page.evaluate(() => { const g = sim.ground; g.wave = g.waves; g.drops = []; g.walkers = g.walkers.filter((w) => w.kind !== 'foe'); }); await fly('won', 'false', 5); await shot('9-result'); // the streets have their own script: streets.mjs console.log('saved', await saved());
  await page.click('text=Stay on Titan'); await fly('free', 'false', 2); await shot('10-free'); console.log('wings left', await page.evaluate(() => sim.raid.wings.length));
} else {
  await fly('wave 2', 'sim.siege.wave === 2', 200, true); await page.evaluate(() => { sim.siege.colony = 0.004; }); await fly('fallen', '!sim.siege', 60); await shot('11-fallen'); console.log('saved', await saved());
  await page.click('text=Try again from Titan'); await page.waitForTimeout(1200); await fly('again', 'sim.siege?.busy', 20); await page.evaluate(() => { sim.ship.hull.lost = 'crash'; }); await fly('lost', 'false', 7); await shot('12-lost');
  await page.click('text=Home screen'); await page.waitForTimeout(400); await fly('home', 'false', 1); await shot('13-home'); console.log('after', await page.evaluate(() => [sim.siege, sim.raid.wings.length]));
}
console.log('memory', await page.evaluate(() => [Math.round(performance.memory.usedJSHeapSize / 1e6), sim.u.renderer?.info.memory])); console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors');
await browser.close();
