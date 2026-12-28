import { body } from './data/bodies';
import { STARS } from './data/destinations';
import { add, cross, dot, len, mul, sub, unit, type V3 } from './math/vec';
import { Pace } from './pace';
import { datum } from './render/surface';
import { QUALITY, Universe, type Quality } from './render/universe';
import type { Action } from './ship/cockpit';
import { nextTarget, TARGETS, type Lamp } from './ship/displays';
import { Hud } from './ship/hud';
import { Input, type Command } from './ship/input';
import { Cabin } from './ship/sound';
import { ShipView, VIEWS, type View } from './ship/view';
import { LocalWorld } from './sim/galaxy';
import { at, move } from './sim/position';
import { arrivalHeight, cruiseFloor, MAIN, Ship, type NoJump } from './sim/ship';
import { PC_KM } from './sim/units';
import { HULL_CAUTION, HULL_LIMIT, LOSS_TEXT } from './sim/hull';
import { orbitOf } from './sim/orbit';
import { noScan, Scan, type NoScan } from './sim/scan';
import { entry } from './data/log';
import { erase, load, store, TRIPS_KEPT, type Berth, type Trip } from './save';
import { nextStep } from './game/guide';
import { DAMAGE, Raid } from './game/raid';
import { drawLog, drawSettings } from './ship/logbook';
import { distanceText } from './text';

const canvas = document.querySelector('canvas')!, message = document.querySelector<HTMLElement>('#message')!, prompt = document.querySelector<HTMLElement>('#prompt')!, fade = document.querySelector<HTMLElement>('#fade')!;

async function start(): Promise<void> {
  const asked = new URLSearchParams(location.search).get('quality'), saved = load(), quality: Quality = asked === 'low' || asked === 'medium' || asked === 'high' ? asked : saved.quality;
  message.style.opacity = '1';
  const u = await Universe.create(canvas, '4k', quality, (s) => { message.textContent = s; });
  u.camera.fov = 60;
  const fit = () => u.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, QUALITY[quality].ratio));
  addEventListener('resize', fit);
  fit();
  message.textContent = '';
  if (saved.ahead > 0) u.clock.jump(Date.now() + saved.ahead);
  const pace = new Pace(quality === 'high' ? 2 : 3);

  const star = (name: string): V3 => {
    const s = u.names.find((n) => n.name === name);
    if (!s || s.dist === null) throw new Error(`No star called ${name}`);
    return mul([0, 1, 2].map((k) => u.stars.position[s.i * 3 + k]) as unknown as V3, PC_KM);
  };
  const place = (id: string): V3 => u.states.get(id)!.position;
  /** Unit vector from a body's centre that sees the Sun `angle` radians from overhead, turned `round` about the Sun line. */
  const spot = (id: string, angle: number, round = 0): { up: V3; sun: V3 } => {
    const sun = unit(id === 'sun' ? sub(place('earth'), place('sun')) : sub(place('sun'), place(id))), z = u.states.get(id)!.axes.z, a = unit(cross(z, sun)), b = cross(sun, a);
    const side = add(mul(a, Math.cos(round)), mul(b, Math.sin(round)));
    return { up: add(mul(sun, Math.cos(angle)), mul(side, Math.sin(angle))), sun };
  };
  const stand = (id: string, up: V3, altitude: number) => { u.position = at(add(place(id), mul(up, datum(body(id)).equator + altitude))); };
  /** Above a body, looking at its centre. */
  const over = (id: string, altitude: number, angle = 0.6, round = 0) => { const { up } = spot(id, angle, round); stand(id, up, altitude); u.look(mul(up, -1), u.states.get(id)!.axes.z); };
  /** Above a body, looking along the horizon: `turn` radians away from the Sun, `tilt` radians up. */
  const along = (id: string, altitude: number, angle: number, turn: number, tilt: number, round = 0) => {
    const { up, sun } = spot(id, angle, round), flat = unit(sub(sun, mul(up, dot(up, sun)))), side = cross(up, flat);
    stand(id, up, altitude);
    const f = add(mul(flat, Math.cos(turn)), mul(side, Math.sin(turn)));
    u.look(add(mul(f, Math.cos(tilt)), mul(up, Math.sin(tilt))), up);
  };
  /** Low Earth orbit at the height of the space station, with the Sun just clearing the edge of the world. */
  const sunrise = () => { const h = 408, dip = Math.acos(6378.137 / (6378.137 + h)); along('earth', h, Math.PI / 2 + dip - 0.022, 0.22, -dip + 0.06, 0.9); };
  const views: Record<string, () => void> = {
    Digit1: sunrise,
    Digit2: () => along('earth', 408, 0.75, 2.4, -0.55, 0.5),
    Digit3: () => over('earth', 29000, 0.35),
    Digit4: () => over('moon', 6000, 0.9),
    Digit5: () => { along('moon', 100, 1.25, 2.6, -0.22, 0.4); },
    Digit6: () => { const { up } = spot('sun', 0); stand('sun', up, 4.9e6); u.look(mul(up, -1)); },
    Digit7: () => over('mars', 5200, 0.6),
    Digit8: () => over('jupiter', 150000, 0.5),
    Digit9: () => { const { z } = u.states.get('saturn')!.axes, s = place('sun'), c = place('saturn'), d = unit(sub(s, c)), side = unit(cross(z, d)); const up = unit(add(add(d, mul(side, 0.9)), mul(z, dot(z, d) < 0 ? -0.25 : 0.25))); stand('saturn', up, 190000); u.look(mul(up, -1), z); },
    Digit0: () => over('titan', 4600, 0.9),
  };

  const ship = new Ship(), world = new LocalWorld(u.clock, u.galaxy, () => ship.position, (b) => datum(b).equator, (id) => u.ground(id)), view = new ShipView(ship);
  u.overlay = view;
  let target = saved.target, settle = true, contact = 0, sound: Cabin | null = null, audio: AudioContext | null = null;
  const pressed: Partial<Record<Action, number>> = {};

  /** Puts the ship where the camera is, in orbit there. */
  const board = (towards?: V3) => { ship.attitude.copy(u.camera.quaternion); ship.put(u.position, world, towards); settle = true; pace.reset(); raid.reset(); };
  // Progress. `berth` is the last safe orbit: the ship comes back to it after a loss, or when the page is opened again.
  const log = saved.log, scan = new Scan();
  let berth: Berth | null = saved.berth, kept = true, sinceSave = 0, ending = 0, erased = false, warned = { heat: false, air: false, pull: false }, muted = saved.muted, action = saved.action;
  /** Latest trips, newest first, and the one under way. */
  const trips = saved.trips; let onTrip: string | null = null, moved = false;
  /** Writes down the trip that has just ended. Returns a line about it, or nothing if nothing happened. */
  const finish = (end: Trip['end']): string => {
    if (!onTrip) return '';
    const t = raid.tally, best = Math.max(0, ...trips.map((k) => k.score)), to = onTrip; onTrip = null;
    if (!t.score) return '';
    trips.unshift({ to, end, ...t, at: new Date().toISOString() }); trips.length = Math.min(trips.length, TRIPS_KEPT); save();
    return `Trip score ${t.score.toLocaleString('en')}: ${t.raiders} raider${t.raiders === 1 ? '' : 's'}, ${t.rocks} rock${t.rocks === 1 ? '' : 's'}, ${t.dodged} dodged.${t.score > best ? ' Your best yet.' : ` Best is ${best.toLocaleString('en')}.`}`;
  };
  const raid = new Raid(); view.meet(raid);
  ship.assist = saved.assist;
  const save = () => { if (!erased) kept = store({ version: 1, log, berth, trips, target, ahead: Math.max(0, u.clock.time - Date.now()), assist: ship.assist, muted, action, quality: asked ? saved.quality : quality }); };
  const note = () => {
    if (settle || ship.cruising || ship.pilot || ship.air > 0 || ship.hull.lost || ship.hull.skin > HULL_CAUTION || ship.nearest.body.id !== ship.home) return;
    const b = body(ship.home), r = ship.fromHome(world), o = orbitOf(r, ship.velocity, b.gm), q = ship.attitude;
    if (Number.isFinite(o.high) && o.low - world.radius(b) > cruiseFloor(b)) berth = { home: b.id, r, v: ship.velocity, q: [q.x, q.y, q.z, q.w] };
  };
  const moor = (b: Berth) => { const p = world.position(b.home); ship.put({ anchor: p.anchor, offset: add(p.offset, b.r) }, world); ship.velocity = b.v; ship.attitude.set(...b.q); u.position = ship.position; u.clock.warp = 1; settle = true; pace.reset(); raid.reset(); };
  addEventListener('pagehide', () => { note(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { note(); save(); } });
  const settings = () => drawSettings(hud.panel('settings'), { quality, muted, action, kept }, {
    quality: (q) => { note(); save(); saved.quality = q; erased = true; store({ version: 1, log, berth, trips, target, ahead: Math.max(0, u.clock.time - Date.now()), assist: ship.assist, muted, action, quality: q }); location.assign(location.pathname); },
    sound: () => { command('sound'); settings(); },
    action: () => { action = !action; if (!action) raid.reset(); save(); settings(); },
    restart: () => { erased = true; erase(); location.assign(location.pathname); },
  });
  const hud = new Hud((id) => { target = id; hud.say(`Destination: ${body(id).name}. Press G to go.`); });

  // Browsers only allow sound after a key or click.
  const wake = () => { if (audio) { void audio.resume(); return; } audio = new AudioContext(); sound = new Cabin(audio); sound.muted = muted; };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', () => { if (audio) void (document.hidden ? audio.suspend() : audio.resume()); });

  const command = (c: Command): void => {
    if (c in SWITCHES) { sound?.click(); pressed[c as Action] = 0.15; }
    if (c === 'assist') { ship.assist = !ship.assist; hud.say(ship.assist ? 'Assist on: turning and side drift stop by themselves' : 'Assist off: every push keeps going until you stop it'); }
    if (c === 'cruise') { ship.release(); if (ship.setCruise(!ship.cruising, world)) u.clock.warp = 1; }
    if (c === 'auto') { if (ship.pilot) { ship.release(); if (ship.cruising) ship.setCruise(false, world); hud.say('Autopilot off'); } else if (ship.nearest.body.id === target && ship.home === target && ship.nearest.height < body(target).meanRadius * 1.4) hud.say(`You are at ${body(target).name}. Tab chooses another destination.`); else { ship.goTo(target); u.clock.warp = 1; hud.say(`Going to ${body(target).name}`); } hud.hidePrompt(); }
    if (c === 'jump') {
      const no = ship.jumping || ship.charge > 0 ? null : ship.jumpTo(target, world), name = body(target).name, why: Record<NoJump, string> = { close: `${name} is close enough for the cruise drive`, low: `Jump needs clear space. Move away from ${ship.nearest.body.name} first.`, blocked: `${ship.nearest.body.name} is in the way`, nose: `Point the nose at ${name}, or press G to be flown there` };
      if (no) hud.say(why[no]); else u.clock.warp = 1; hud.hidePrompt();
    }
    if (c === 'target-' || c === 'target+') { target = nextTarget(target, c === 'target+' ? 1 : -1); if (ship.pilot) ship.release(); }
    if (c === 'pick') { target = TARGETS.reduce((a, b) => (ship.offNose(b.id, world) < ship.offNose(a.id, world) ? b : a)).id; hud.say(`Destination: ${body(target).name}`); }
    if (c === 'time-' || c === 'time+') {
      if (c === 'time+' && (ship.cruising || ship.hovering || ship.pilot)) hud.say('Time can only run faster in free fall');
      else { u.clock.warp = c === 'time+' ? Math.min(10000, u.clock.warp * 10) : Math.max(1, u.clock.warp / 10); hud.say(`Time ×${u.clock.warp.toLocaleString('en')}`, 2); }
    }
    if (c === 'light') view.lampOn = !view.lampOn;
    if (c === 'sound') { muted = !muted; if (sound) sound.muted = muted; hud.say(muted ? 'Sound off' : 'Sound on', 2); }
    if (c === 'view' || c === 'view-') { view.setView(VIEWS[(VIEWS.indexOf(view.mode) + (c === 'view' ? 1 : VIEWS.length - 1)) % VIEWS.length]); hud.say(VIEW_TEXT[view.mode], 3); }
    if (c === 'list' || c === 'help' || c === 'credits') hud.show(c, ship, world, target);
    if (c === 'log') { drawLog(hud.panel('log'), log, log[ship.home] ? ship.home : Object.keys(log).at(-1) ?? (trips.length ? 'trips' : ship.home), trips); hud.show(c); }
    if (c === 'settings') { settings(); hud.show(c); }
    if (c === 'scan' || (c === 'back' && !hud.open)) beginScan();
    if (c === 'close' || (c === 'back' && hud.open)) hud.show(null);
  };
  const beginScan = () => {
    const b = body(ship.home), no = noScan(ship, world), why: Record<NoScan, string> = { moving: 'Scanning needs a steady orbit. Stop the drive first.', high: `Too far from ${b.name} to scan. Press G to go into orbit there.`, orbit: `Scanning needs a steady orbit that clears ${b.name}.` };
    if (scan.target) { scan.stop(); hud.say('Scan stopped'); return; }
    if (log[b.id]) { hud.say(`${b.name} is in the logbook. Press O to read it.`); return; }
    if (no) { if (no === 'high' && target !== b.id) target = b.id; hud.say(why[no]); return; }
    u.clock.warp = 1; scan.start(b.id); sound?.relay(); hud.say(`Scanning ${b.name}. Stay in orbit.`, 4);
  };
  const VIEW_TEXT: Record<View, string> = { cockpit: 'Cockpit', nose: 'Nose camera', chase: 'Chase camera', orbit: 'Free camera: drag to turn, wheel to zoom', target: 'Target camera' };
  const SWITCHES: Record<Action, true> = { assist: true, cruise: true, auto: true, 'target-': true, 'target+': true, 'time-': true, 'time+': true, light: true, sound: true };
  const pick = (x: number, y: number) => view.pick((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
  const input = new Input(canvas, command, (x, y) => { const a = pick(x, y); if (a) command(a); return !!a; }, () => view.mode !== 'orbit');
  canvas.addEventListener('pointermove', (e) => { if (!e.buttons) canvas.style.cursor = pick(e.clientX, e.clientY) ? 'pointer' : 'default'; });
  addEventListener('keydown', (e) => { if (views[e.code]) { scan.stop(); views[e.code](); board(e.code === 'Digit1' ? sunward() : undefined); } });
  /** In the opening orbit the ship flies towards the sunrise. */
  const sunward = (): V3 => sub(place('sun'), place('earth'));

  sunrise(); board(sunward());
  if (saved.berth) moor(saved.berth); else note();
  const first = log.earth ? '' : '<b>X</b>  scan Earth      ';
  prompt.innerHTML = saved.berth ? `Back in orbit at ${body(saved.berth.home).name}.      <b>G</b>  go to ${target === 'moon' ? 'the Moon' : body(target).name}      <b>Tab</b>  choose where      <b>O</b>  logbook      <b>H</b>  all controls` : `${first}<b>G</b>  go to the Moon      <b>Tab</b>  choose where      <b>V</b>  cameras      <b>H</b>  all controls`;
  let last = performance.now(), running = true;
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (!running) return;
    pace.frame(dt); if (pace.scale < 1 && u.coarser()) pace.reset(); u.setScale(pace.scale);
    tick(dt);
  }

  function tick(dt: number): void {
    const c = input.read(dt);
    if (hud.open === 'list' || hud.open === 'log' || hud.open === 'settings') { c.push = [0, 0, 0]; c.turn = [0, 0, 0]; }
    // On the way, the same controls slide the ship out of trouble. Under autopilot it keeps its own course.
    const steer = { x: 0, y: 0 }, travelling = (ship.cruising || ship.jumping) && !ship.hull.lost && !settle;
    if (len(c.turn) > 0.2 || len(c.push) > 0.2) moved = true; if (ship.pilot) moved = false; // guidance is for those flying by hand
    if (travelling && action) {
      steer.x = c.push[0]; steer.y = c.push[1] + c.push[2];
      if (ship.pilot) { steer.x -= c.turn[1]; steer.y += c.turn[0]; c.turn = [0, 0, 0]; }
      const l = Math.max(1, Math.hypot(steer.x, steer.y)); steer.x /= l; steer.y /= l; c.push = [0, 0, 0];
    }
    if (len(c.push) > 0 || ship.cruising || (ship.nearest.height < 20 && ship.assist) || ship.air > 0 || ship.hull.skin > HULL_CAUTION || scan.target) u.clock.warp = 1;
    if (c.lever && view.mode === 'orbit') { view.orbit.distance = Math.min(60, Math.max(8, view.orbit.distance * Math.exp(-c.lever * 2))); c.lever = 0; }
    if (c.lever) { ship.lever = Math.min(1, Math.max(0, ship.lever + c.lever)); if (ship.cruising) hud.say(`Cruise lever ${Math.round(ship.lever * 100)}%`, 1.5); }
    // The ship belongs to the body whose gravity rules it and travels with it round the Sun.
    const before = world.states.get(ship.home)!.position;
    u.clock.advance(dt);
    ship.position = move(ship.position, sub(world.states.get(ship.home)!.position, before));
    if (!settle) ship.step(dt, u.clock.warp, c, world); // height of the ground is only known once a new place has been drawn

    for (const e of ship.events.splice(0)) {
      if (e.kind === 'cruise on' || e.kind === 'cruise off') { sound?.relay(); sound?.thud(0.5); }
      if (e.kind === 'too low') { const f = distanceText(e.value); hud.say(`Cruise needs ${f} of height above ${ship.nearest.body.name}. ${ship.cruising ? '' : 'Climb with the engine first.'}`); }
      if (e.kind === 'charge') { sound?.relay(); hud.say(`Charging jump to ${body(target).name}`, 4); }
      if (e.kind === 'jump') { sound?.thud(1.1); hud.say('Jump', 2); }
      if (e.kind === 'jump over') { sound?.thud(0.9); sound?.relay(); if (!e.value) hud.say('Jump stopped. You are between the stars.'); }
      if (e.kind === 'taken over') hud.say('Autopilot off. You have the controls.');
      if (e.kind === 'arrived') hud.say(`${body(target).name}. In orbit at ${distanceText(ship.nearest.height)}.${log[target] ? '' : ' Press X to scan.'}\n${finish('arrived')}`, 10);
      if (e.kind === 'contact') { sound?.thud(Math.min(1.5, 0.3 + e.value * 8)); contact = 1; hud.say(`Touched ground at ${(e.value * 1000).toFixed(0)} m/s`); }
    }
    contact = Math.max(0, contact - dt);
    // Trouble keeps clear of the start and the end of a trip.
    const goal = ship.pilot ? body(ship.pilot.target) : null, left = goal ? len(world.to(goal.id, ship.position)) - world.radius(goal) - arrivalHeight(goal) : Infinity;
    raid.update(hud.open ? 0 : dt, steer, { travelling, open: ship.nearest.height > cruiseFloor(ship.nearest.body) * 3 && left > (goal ? arrivalHeight(goal) * 4 : 0) }, action, input.fire && !hud.open);
    if (ship.pilot && onTrip) onTrip = ship.pilot.target;
    if (!travelling && onTrip && !ship.hull.lost) { const text = finish('stopped'); if (text) hud.say(text, 7); }
    for (const e of raid.events.splice(0)) {
      if (e === 'start') { onTrip = target; hud.say(ship.pilot ? 'Dodge with the arrow keys or W A S D. Hold Space to shoot.' : 'Arrow keys steer, W A S D dodge. Hold Space to shoot.', 6); }
      if (e === 'shot') sound?.gun();
      if (e === 'raider down') { sound?.thud(0.35); hud.say('Raider destroyed', 2); }
      if (e === 'aliens') { hud.say('Raiders ahead. Keep moving.', 4); sound?.warn(); }
      if (e === 'gone') hud.say('They are leaving', 3);
      if (e === 'near') sound?.relay();
      if (e === 'rock' || e === 'bolt') { ship.hull.hurt(DAMAGE[e], 'struck'); sound?.thud(e === 'rock' ? 1.6 : 1); view.jolt(e === 'rock' ? 26 : 14); }
    }
    hud.raid(travelling && action ? { hull: ship.hull.sound, score: raid.tally.score, hot: raid.hot } : null);
    const hull = ship.hull, b = body(ship.home);
    if (scan.target && !settle) {
      const e = entry(scan.target), id = scan.target, got = scan.update(dt, ship, world, e.readings.length);
      if (got === 'broken') hud.say('Scan broken off: the orbit changed');
      else if (got !== null) {
        const [k, v] = e.readings[got]; sound?.relay();
        if (scan.target) hud.say(`${k}: ${v}`, 5);
        else { log[id] = new Date(u.clock.time).toISOString(); note(); save(); hud.say(`${k}: ${v}\n${body(id).name} is in the logbook, ${Object.keys(log).length} of ${TARGETS.length}. Press O to read it.`, 9); }
      }
    }
    // Dangers, each told once as it begins.
    const tell = (key: keyof typeof warned, now: boolean, text: string) => { if (now && !warned[key]) hud.say(text, 7); warned[key] = now; };
    if (!settle && !hull.lost) {
      tell('heat', hull.skin > HULL_CAUTION, `Hull at ${(Math.round(hull.skin / 10) * 10).toLocaleString('en')} K. It fails above ${HULL_LIMIT.toLocaleString('en')} K. ${hull.entry > 1e4 ? 'Slow down or climb.' : 'Move away.'}`);
      tell('air', ship.air > 1e-7, `Entering the air of ${b.name}`);
      const r = ship.fromHome(world), pull = b.gm / len(r) ** 2, falls = !ship.cruising && !ship.pilot && orbitOf(r, ship.velocity, b.gm).low < world.radius(b);
      tell('pull', pull > MAIN && falls, `Falling. Gravity here is ${(pull / 0.00980665).toFixed(1)} g and the engine gives ${(MAIN / 0.00980665).toFixed(1)}. Only the cruise drive can lift you out.`);
    }
    if (hull.lost && !ending) { ending = 5; scan.stop(); sound?.thud(1.6); hud.say(`${LOSS_TEXT[hull.lost]}.\n${finish('lost')}`, 5); fade.style.opacity = '1'; }
    if (ending > 0) {
      ending = Math.max(0, ending - dt);
      if (ending === 0) { if (berth) moor(berth); else { sunrise(); board(sunward()); } fade.style.opacity = '0'; hud.say(`Back in your last safe orbit, around ${body(ship.home).name}`, 6); }
    }
    if ((sinceSave += dt) > 10) { sinceSave = 0; note(); save(); }

    const h = view.head, o = view.orbit;
    if (view.mode !== 'orbit') { h.held = input.looking; h.yaw = Math.max(-2.2, Math.min(2.2, h.yaw - c.look.x * 0.0035)); h.pitch = Math.max(-1.1, Math.min(1.1, h.pitch - c.look.y * 0.0035)); } else { o.yaw -= c.look.x * 0.005; o.pitch = Math.max(-1.5, Math.min(1.5, o.pitch - c.look.y * 0.005)); }

    const ttg = ship.timeToGround(world), low = !settle && !ship.pilot && (ttg < 40 && ship.nearest.height > 0.02 && ship.nearest.height / Math.max(ttg, 1e-3) > 0.004), lamps = new Set<Lamp>();
    if (ship.assist) lamps.add('ASSIST'); if (ship.hovering) lamps.add('HOLD'); if (ship.cruising) lamps.add('CRUISE'); if (ship.pilot) lamps.add('AUTO'); if (low) lamps.add('LOW'); if (ship.nearest.height < 0.01 || contact > 0) lamps.add('GROUND'); if (u.clock.warp > 1) lamps.add('WARP'); if (hull.skin > HULL_CAUTION) lamps.add('HEAT');
    for (const k of Object.keys(pressed) as Action[]) pressed[k] = Math.max(0, pressed[k]! - dt);
    const down = (a: Action) => (pressed[a] ?? 0) > 0;
    const state = { assist: ship.assist, cruise: ship.cruising, auto: !!ship.pilot, light: view.lampOn, sound: !muted, 'target-': down('target-'), 'target+': down('target+'), 'time-': down('time-'), 'time+': down('time+') };
    u.position = ship.position; u.glowing = raid.power;
    u.camera.quaternion.copy(view.update(dt, { ship, world, target, time: u.clock.time, warp: u.clock.warp }, c.push, state, lamps));
    u.render(settle ? Infinity : dt);
    settle = false;
    hud.update(dt, ship, world, u.camera, target, view.inside, view.inside && Math.hypot(h.yaw, h.pitch) > 0.3, input.idle, input.steer);
    hud.guide(!hud.open && !settle && !scan.target && (ship.cruising || (input.idle < 12 && moved)) ? nextStep(ship, world, target) : null);
    sound?.update({ main: ship.out.main, jets: Math.max(ship.out.side, ship.out.turn * 0.6), cruise: ship.cruising ? 1 : 0, jump: ship.jumping ? 1 : ship.charge * 0.8, pace: Math.min(1, Math.max(0, Math.log10(Math.max(1, ship.cruiseSpeed)) / 8)), inside: view.inside || view.mode === 'nose', alarm: (low || hull.skin > HULL_CAUTION) && !hull.lost, air: hull.lost ? 0 : Math.min(1, Math.sqrt((ship.air * (len(ship.wind) * 1000) ** 2) / 2 / 8000)) });
  }
  requestAnimationFrame(frame);
  Object.assign(window, { sim: { raid, u, STARS, scan, log, moor, ship, view, hud, world, command, tick, board, sunward, over, along, spot, stand, star, place, views, at, pace, cruiseFloor, Cabin, get target() { return target; }, bare: (v: boolean) => { u.overlay = v ? null : view; }, run: (v: boolean) => { running = v; if (!v) u.setScale(1); }, zoom: (v: number) => { u.camera.fov = v; u.camera.updateProjectionMatrix(); } } });
}

start().catch((e: Error) => { message.style.opacity = '1'; message.textContent = e.message; console.error(e); });
