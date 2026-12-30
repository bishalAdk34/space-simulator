// The battle at Kraken Station with pictures on the way: node tests/visual/streets.mjs folder [address] [air | streets | edges]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out = 'shots', site = 'http://localhost:5178', part = 'streets'] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11'] }), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 700)); }); page.on('pageerror', (e) => errors.push(String(e.stack)));
await page.goto(`${site}/?quality=low&play`); await page.waitForFunction(() => window.sim?.u.seen?.length, null, { timeout: 60000 }); await page.evaluate(() => sim.run(false));
const shot = async (name) => { await page.evaluate(() => sim.tick(0.016)); await page.screenshot({ path: `${out}/${part}-${name}.png` }); };
/** Runs on until `done`. `play` fights: in the air by lining up, on foot by walking up to invaders and shooting. */
const go = async (name, done, most, play = false, dt = 0.033) => {
  const r = await page.evaluate(async ([done, most, play, dt]) => {
    const ok = new Function(`return ${done}`), down = new Set(), press = (k, on) => { if (on === down.has(k)) return; on ? down.add(k) : down.delete(k); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: k })); }; let t = 0;
    for (let i = 0; t < most && !ok(); i++) {
      const g = sim.ground, h = g?.hero;
      if (play && h?.out) {
        const f = g.walkers.filter((w) => w.kind === 'foe' && !w.down).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0] ?? { x: 0, z: 34 }, d = Math.hypot(f.x - h.x, f.z - h.z), by = Math.atan2(h.x - f.x, h.z - f.z) - h.yaw;
        h.yaw += Math.max(-0.08, Math.min(0.08, Math.atan2(Math.sin(by), Math.cos(by)))); h.pitch = -0.04; press('KeyW', d > 22); press('ShiftLeft', d > 40); press('KeyD', d <= 22 && Math.sin(t * 2.2) > 0); press('KeyA', d <= 22 && Math.sin(t * 2.2) <= 0); press('KeyF', !!g.lock);
      } else if (play) { const r = sim.raid, a = r.aliens.find((k) => k.age > 0), dx = a && !r.lock ? a.x - r.x : 0, dy = a && !r.lock ? a.y - r.y : 0; press('KeyD', dx > 3); press('KeyA', dx < -3); press('KeyW', dy > 3); press('KeyS', dy < -3); press('Space', !!r.lock); }
      sim.tick(dt); t += dt; if (i % 20 === 0) await new Promise((r) => setTimeout(r, 1));
    }
    [...down].forEach((k) => press(k, false)); const g = sim.ground, s = sim.ship, text = (q) => document.querySelector(q).textContent;
    return { took: +t.toFixed(1), siege: sim.siege?.stage, stage: g?.stage, wave: g?.wave, left: g?.left, colony: g && +g.colony.toFixed(2), kills: g?.kills, hero: g && [g.hero.x, g.hero.z, g.hero.life].map((v) => +v.toFixed(2)), landed: s.landed, height: +(s.nearest.height * 1000).toFixed(1), hull: +s.hull.sound.toFixed(2), say: text('#message'), task: text('#mission-task'), offer: text('#choices'), result: document.querySelector('#result').innerText.replace(/\n+/g, ' | ') };
  }, [done, most, play, dt]); console.log(name, JSON.stringify(r)); return r;
};
if (part === 'air') {
  await page.evaluate(() => { sim.defend(3); sim.over('titan', 3000); sim.board(); }); await go('there', '!!sim.siege && sim.siege.stage === "fight"', 5);
  await page.waitForTimeout(900); await go('over the station', '!!sim.ground', 3); await go('first wave', 'sim.siege.wave === 1', 20); await go('they come', 'false', 4); await shot('1-cockpit');
  await page.evaluate(() => sim.view.setView('chase')); await go('fighting', 'false', 3, true); await shot('2-chase'); await page.evaluate(() => sim.view.setView('cockpit'));
  await go('sky won', '!sim.siege', 260, true, 0.05); await shot('3-won'); await page.evaluate(() => { sim.command('land'); sim.view.setView('chase'); }); await go('gliding', 'false', 4); await shot('4-glide'); await go('landed', '!!sim.ship.landed', 60); await shot('5-landed');
} else if (part === 'edges') { // losing, trying again, getting back in, flying off, with real keys and mouse
  const near = () => page.evaluate(() => { const h = sim.ground?.hero; return h && [h.x, h.z, h.yaw, h.pitch, h.y].map((v) => +v.toFixed(2)); }), up = async () => { await page.evaluate(() => sim.assault()); await go('landed', '!!sim.ship.landed', 60); };
  await up(); await page.keyboard.press('KeyE'); await go('out', 'false', 0.5); console.log('at', await near());
  await page.keyboard.down('KeyW'); await go('walk', 'false', 1); await page.keyboard.up('KeyW'); console.log('walked', await near()); await page.mouse.move(640, 360); await page.mouse.move(740, 330); await go('look', 'false', 0.1); console.log('looked', await near());
  await page.mouse.down(); await go('mouse fire', 'false', 0.5); console.log('shots', await page.evaluate(() => sim.ground.shots.filter((s) => s.mine).length)); await page.mouse.up(); await page.keyboard.down('KeyR'); await go('jump', 'false', 0.3); await page.keyboard.up('KeyR'); console.log('jumped', await near());
  for (const k of ['KeyC', 'KeyG', 'KeyN', 'KeyV']) await page.keyboard.press(k); await go('stays', 'false', 0.2); await page.evaluate(() => { sim.ground.hero.life = 0; }); await go('dead', 'false', 3.5); await shot('1-dead');
  await page.click('text=Try again'); await page.waitForTimeout(900); await go('again', '!!sim.ship.landed', 60); await page.keyboard.press('KeyE'); await go('out again', 'false', 0.3); await page.keyboard.press('KeyE'); await go('back in', 'false', 0.3); console.log('out?', await page.evaluate(() => [sim.ground.hero.out, sim.view.mode])); await page.keyboard.press('KeyE');
  await page.evaluate(() => { sim.ground.colony = 0; }); await go('fallen', 'false', 3.5); await page.click('text=Try again'); await page.waitForTimeout(900); await go('third', '!!sim.ship.landed', 60); await page.keyboard.press('KeyE'); await go('fight', 'sim.ground.wave === 1', 60);
  await page.evaluate(() => { const g = sim.ground; g.wave = g.waves; g.drops = []; g.walkers = g.walkers.filter((w) => w.kind !== 'foe'); }); await go('won', 'false', 5); await page.click('text=Stay on Titan'); await go('stay', 'false', 0.3); await page.keyboard.press('KeyE'); await go('in', 'false', 0.3); await page.keyboard.press('KeyN'); await go('take off', '!sim.ground', 40); await go('away', 'false', 2); await shot('2-away');
  await up(); await page.keyboard.press('KeyE'); await go('out', 'false', 0.3); await page.evaluate(() => sim.goHome()); await go('home', 'false', 1); await shot('3-home'); console.log('home', await page.evaluate(() => [sim.ground, sim.input.onFoot, sim.view.walker, sim.war.group.visible]));
} else {
  await page.evaluate(() => { sim.assault(); sim.view.setView('chase'); }); await go('coming down', 'false', 2); await shot('1-down'); await go('landed', '!!sim.ship.landed', 60); await shot('2-landed');
  await page.evaluate(() => sim.command('door')); await go('out', 'false', 1); await shot('3-out');
  await go('running in', 'sim.ground.hero.z < 45', 25, true); await shot('4-street'); await go('landing', 'sim.ground.drops.some((d) => d.age > 4)', 20, true); await shot('5-drop');
  await go('close', 'sim.ground.walkers.some((w) => w.kind === "foe" && !w.down && !w.y && w.aim)', 20);
  await page.evaluate(() => { const g = sim.ground, h = g.hero, f = g.walkers.find((w) => w.kind === 'foe' && !w.down && !w.y && w.aim) ?? g.walkers.find((w) => w.kind === 'foe'); if (f) { h.x = f.x + 5; h.z = f.z + 5; h.yaw = Math.PI / 4 + 0.12; h.pitch = -0.08; } }); await shot('5b-close');
  await page.evaluate(() => { const g = sim.ground, h = g.hero; h.x = 0; h.z = 27; h.yaw = 0; h.pitch = 0; }); await go('people', 'false', 1.5); await shot('5c-people');
  await go('fight', 'sim.ground.kills > 1', 60, true); await shot('6-fight'); await go('second', 'sim.ground.wave === 2 && sim.ground.kills > 6', 120, true); await shot('7-second'); await go('end', 'sim.ground.stage !== "fight"', 260, true); await go('verdict', 'false', 4); await shot('8-result');
}
console.log(errors.length ? [...new Set(errors)].join('\n') : 'no errors'); await browser.close();
