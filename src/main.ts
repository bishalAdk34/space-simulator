import { Matrix4, Quaternion, Vector3 } from 'three';
import { body, sunless, type BodyData } from './data/bodies';
import { STARS } from './data/destinations';
import { nextFact, weight } from './data/facts';
import { CRAFT, craft } from './data/ships';
import { sights, VEILED, type Sight } from './data/sights';
import { add, angle, cross, dot, len, mul, sub, unit, type V3 } from './math/vec';
import { Pace } from './pace';
import { datum } from './render/surface';
import { belly } from './render/shade';
import { QUALITY, Universe, type Quality } from './render/universe';
import type { Action } from './ship/cockpit';
import { nextTarget, TARGETS, type Lamp } from './ship/displays';
import { Guidebook, type Spot } from './ship/guidebook';
import { Hud } from './ship/hud';
import { Input, type Command } from './ship/input';
import { present } from './ship/model';
import { pilot, PILOTS } from './data/crew';
import { Blockade, GOLD as CLEAN, LEGS, RADIO as CONTROL, WAVES as ROUNDS, type Kept as Stop } from './game/blockade';
import { AIR, beside, BESIDE, GOLD, HATCH, lit, NAME, PACE, RADIO, Rescue, step } from './game/rescue';
import { Stranded } from './game/stranded';
import { CALLS, COLONY, GOLD as BEST, HELP, RADIO as CALLED, Siege, type Kept } from './game/siege';
import { FIELD, Ground, SQUAD, type Moves, type Weapon } from './game/ground';
import { Hero } from './game/hero';
import { Shouts } from './game/shouts';
import { loadIntruder } from './game/horde';
import { loadSaucer } from './game/saucer';
import { WarView } from './game/war';
import { Cabin, SETTLES } from './ship/sound';
import { Voice } from './ship/voice';
import { ShipView, VIEWS, type View } from './ship/view';
import { LocalWorld } from './sim/galaxy';
import { at, move } from './sim/position';
import { timeToTouch } from './sim/landing';
import { arrivalHeight, cruiseFloor, LANDABLE, landReach, MAIN, Ship, type NoJump } from './sim/ship';
import { PC_KM } from './sim/units';
import { bottomless, HULL_CAUTION, HULL_LIMIT, LOSS_TEXT } from './sim/hull';
import { orbitOf } from './sim/orbit';
import { noScan, Scan, type NoScan } from './sim/scan';
import { dayLength, goodLight, hidden, placeOf, Tour, towards } from './sim/tour';
import { entry } from './data/log';
import { erase, load, store, TRIPS_KEPT, type Berth, type Trip } from './save';
import { choices, nextStep } from './game/guide';
import { Home } from './game/home';
import { DAMAGE, LEVELS, MOTHER, Raid, RECHARGE, REPAIR } from './game/raid';
import { drawLog, drawResult, drawSettings } from './ship/logbook';
import { blips } from './ship/radar';
import { distanceText, named as inWords, timeText } from './text';

/** With the action on, stars show even beside bright things, where real eyes would see a black sky. 0 to 1. */
const STARS_SHOWN = 1;
const canvas = document.querySelector('canvas')!, message = document.querySelector<HTMLElement>('#message')!, prompt = document.querySelector<HTMLElement>('#prompt')!, fade = document.querySelector<HTMLElement>('#fade')!;

async function start(): Promise<void> {
  const asked = new URLSearchParams(location.search).get('quality'), saved = load(), quality: Quality = asked === 'low' || asked === 'medium' || asked === 'high' ? asked : saved.quality;
  const u = await Universe.create(canvas, '4k', quality, (s) => { document.querySelector('#home-status')!.textContent = s; });
  const FOV = 60, WIDER = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 12; let widened = false;
  const fit = () => u.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, QUALITY[quality].ratio));
  addEventListener('resize', fit);
  u.camera.fov = FOV; fit();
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

  const ship = new Ship(), world = new LocalWorld(u.clock, u.galaxy, () => ship.position, (b) => datum(b).equator, (id) => u.ground(id), (id) => u.slope(id), (id) => u.flat(id), (id) => u.dry(id), (id) => u.airFrom(id)), view = new ShipView(ship);
  u.onHills = (id, up) => ship.shift(id, up, world);
  u.overlay = view;
  let target = saved.target, settle = true, contact = 0, sound: Cabin | null = null, audio: AudioContext | null = null;
  const pressed: Partial<Record<Action, number>> = {};

  /** Puts the ship where the camera is, in orbit there. */
  const board = (towards?: V3) => { ship.attitude.copy(u.camera.quaternion); ship.put(u.position, world, towards); settle = true; pace.reset(); raid.reset(); };
  // Progress. `berth` is the last safe orbit: the ship comes back to it after a loss, or when the page is opened again.
  const log = saved.log, scan = new Scan();
  let berth: Berth | null = saved.berth, kept = true, sinceSave = 0, ending = 0, erased = false, warned = { heat: false, air: false, pull: false }, muted = saved.muted, action = saved.action;
  /** Latest trips, newest first, and the one under way. */
  const missions = saved.missions, trips = saved.trips; let onTrip: string | null = null, moved = false;
  /** Writes down the trip that has just ended. Returns a line about it, or nothing if nothing happened. */
  const finish = (end: Trip['end']): string => {
    if (!onTrip) return '';
    const t = raid.tally, best = Math.max(0, ...trips.map((k) => k.score)), to = onTrip; onTrip = null;
    if (!t.score) return '';
    trips.unshift({ to, end, ...t, at: new Date().toISOString() }); trips.length = Math.min(trips.length, TRIPS_KEPT); save();
    return `Trip score ${t.score.toLocaleString('en')}: ${t.raiders} raider${t.raiders === 1 ? '' : 's'}, ${t.rocks} rock${t.rocks === 1 ? '' : 's'}, ${t.dodged} dodged.${t.score > best ? ' Your best yet.' : ` Best is ${best.toLocaleString('en')}.`}`;
  };
  let who = saved.pilot, booth = false, briefing = false;
  const hire = (id: string) => view.crew.load(pilot(id)).catch((e: unknown) => { console.warn('No model for the pilot', e); return false; });
  if (!(await hire(who)) && who !== PILOTS[0].id) { who = PILOTS[0].id; await hire(who); } // without any, the pilot made in code flies
  let flown = saved.craft, hangar = false;
  if (!(await view.wear(flown)) && flown !== CRAFT[0].id) { flown = CRAFT[0].id; await view.wear(flown); } // without any, the plain hull made in code flies
  const seat = () => { ship.stands = belly(view.exterior.group) / 1000; }; seat(); u.caster = view.exterior.group;
  const raid = new Raid(); raid.level = saved.level; view.meet(raid);
  ship.assist = saved.assist;
  const ahead = () => Math.max(0, (tour?.time ?? u.clock.time) - Date.now());
  const save = () => { if (!erased) kept = store({ version: 1, log, berth, trips, missions, target, ahead: ahead(), assist: ship.assist, muted, action, level: raid.level, craft: flown, pilot: who, quality: asked ? saved.quality : quality }); };
  /** The orbit the ship is in, if it is a safe one. */
  const orbitHere = (): Berth | null => {
    if (home.open || settle || ship.cruising || ship.pilot || ship.air > 0 || ship.hull.lost || ship.hull.skin > HULL_CAUTION || ship.nearest.body.id !== ship.home) return null;
    const b = body(ship.home), r = ship.fromHome(world), o = orbitOf(r, ship.velocity, b.gm), q = ship.attitude;
    return Number.isFinite(o.high) && o.low - world.radius(b) > cruiseFloor(b) ? { home: b.id, r, v: ship.velocity, q: [q.x, q.y, q.z, q.w] } : null;
  };
  const note = () => { if (!rescue && !siege && !blockade && !ground && !tour) berth = orbitHere() ?? berth; }; // a mission leaves the player's own place alone
  const moor = (b: Berth) => { const p = world.position(b.home); ship.put({ anchor: p.anchor, offset: add(p.offset, b.r) }, world); ship.velocity = b.v; ship.attitude.set(...b.q); u.position = ship.position; u.clock.warp = 1; settle = true; pace.reset(); raid.reset(); };
  addEventListener('pagehide', () => { note(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { note(); save(); } });
  const settings = () => drawSettings(hud.panel('settings'), { quality, level: raid.level, muted, action, kept }, {
    quality: (q) => { note(); save(); saved.quality = q; erased = true; store({ version: 1, log, berth, trips, missions, target, ahead: ahead(), assist: ship.assist, muted, action, level: raid.level, craft: flown, pilot: who, quality: q }); location.assign(location.pathname); },
    level: (l) => { raid.level = l; save(); settings(); },
    sound: () => { command('sound'); settings(); },
    action: () => { action = !action; if (!action) raid.reset(); save(); settings(); },
    home: home.open ? null : () => goHome(),
    restart: () => { erased = true; erase(); location.assign(location.pathname); },
  });
  const home = new Home(() => !!hud.open);
  /** The home screen: the ship in daylight over Earth, slowly circled. */
  const goHome = () => {
    stopLooking();
    if (!home.open) { note(); if (ship.cruising) finish('stopped'); save(); } quit();
    onTrip = null; ending = 0; scan.stop(); hud.show(null); u.clock.warp = 1;
    along('earth', 408, 0.95, 1.9, -0.2, 0.5); board(); view.setView('orbit'); Object.assign(view.orbit, { yaw: 0.75, pitch: -0.1, distance: 11 });
    menu();
  };
  const menu = (at = 0) => {
    hangar = briefing = false; leave(); const best = Math.max(0, ...trips.map((t) => t.score)), found = Object.keys(log).length, here = body(berth?.home ?? 'earth'); // a new game starts over Earth
    home.show([
      { text: berth || trips.length || found ? 'Continue' : 'Play', main: true, act: () => play() },
      { text: 'Missions', act: () => brief() },
      { text: 'Fly to', act: () => command('list') },
      { text: 'Ships', act: () => void ships() },
      { text: 'Pilots', act: () => pilots() },
      { text: 'Trip scores', act: () => { drawLog(hud.panel('log'), log, 'trips', trips); hud.show('log'); } },
      { text: 'Logbook', act: () => { drawLog(hud.panel('log'), log, Object.keys(log).at(-1) ?? '', trips); hud.show('log'); } },
      { text: 'Controls', act: () => command('help') },
      { text: 'Settings', act: () => command('settings') },
      { text: 'Credits', act: () => command('credits') },
    ], [best ? `Best trip ${best.toLocaleString('en')}` : '', `Logbook ${found} of ${TARGETS.length}`].filter(Boolean).join('      '), at, { name: here.id === 'moon' || here.id === 'sun' ? `The ${here.name}` : here.name, map: here.map, star: sunless(here) });
  };
  /** The ships to choose from. The one picked appears at once behind the list. */
  const ships = async (at?: number) => {
    hangar = true; const here = await Promise.all(CRAFT.map(present)); if (!hangar) return;
    const c = craft(flown);
    home.show([...CRAFT.map((k, i) => ({ text: here[i] ? k.name : `${k.name} (file missing)`, chosen: k.id === flown, off: !here[i], act: async () => {
      home.status(`Loading ${k.name}`); if (await view.wear(k.id)) { flown = k.id; seat(); save(); } else home.status(`${k.name} could not be loaded`); if (hangar && flown === k.id) void ships(i);
    } })), { text: 'Back', act: () => menu(3) }], `${c.name}      by ${c.by}, ${c.licence}`, at ?? CRAFT.findIndex((k) => k.id === flown));
  };
  /** The pilots to choose from, seen through the window of the plain hull: the ships have closed cockpits. */
  const pilots = (at?: number) => {
    if (!booth) { booth = view.portrait = true; Object.assign(view.orbit, { yaw: 3.25, pitch: -0.38 }); void view.wear(null); }
    const p = pilot(who);
    home.show([...PILOTS.map((k, i) => ({ text: k.name, chosen: k.id === who, act: async () => {
      home.status(`Loading ${k.name}`); const ok = await hire(k.id); if (ok) { who = k.id; save(); } if (!booth) return; pilots(i); if (!ok) home.status(`${k.name} could not be loaded`);
    } })), { text: 'Back', act: () => menu(4) }], `${p.name}      by ${p.by}, ${p.licence}`, at ?? PILOTS.indexOf(p));
  };
  /** Steps back from the window, and brings the chosen ship back. */
  const leave = () => { if (!booth) return; booth = view.portrait = false; Object.assign(view.orbit, { yaw: 0.75, pitch: -0.1, distance: 11 }); void view.wear(flown); };
  const back = () => menu(booth ? 4 : hangar ? 3 : 1);
  const brief = () => {
    briefing = true; const won = missions.rescue;
    home.show([{ text: 'Rescue on the Moon', main: true, act: () => cut(() => launch()) }, { text: 'Defend Titan', act: () => muster() }, { text: 'Run the blockade', act: () => orders() }, { text: 'Back', act: () => menu(1) }], `${NAME} is stranded on the Moon with ${AIR / 60} minutes of air.\nFind the strobe, land beside it, and bring ${NAME} home to Earth.\n\n${won ? `Best result: ${won}` : `For gold: ${GOLD.air * 100}% air left on boarding, ${GOLD.health * 100}% health at home`}`);
  };
  /** How many ships to take along to Titan. */
  const muster = () => {
    const won = missions.titan;
    home.show([...[3, 2].map((n) => ({ text: `Take ${n} ships with you`, main: n === 3, act: () => cut(() => defend(n)) })), { text: 'Straight to the streets', act: () => cut(() => assault()) }, { text: 'Back', act: () => brief() }], `Invaders are attacking the people of ${COLONY} on Titan.\nBeat their fighters over the houses, land, get out, and clear the streets on foot.\n\n${won ? `Best result: ${won}` : `For gold: ${BEST.colony * 100}% of the station still standing, and no more than ${BEST.driven} of your wing driven off`}`);
  };
  /** What the run to Neptune is about. */
  const orders = () => {
    const won = missions.blockade;
    home.show([{ text: 'Set off', main: true, act: () => cut(() => breakOut()) }, { text: 'Back', act: () => brief() }], `Invaders have cut off the outer stations. Carry medicine to Mars, Jupiter, Saturn and Neptune.\nThey strike on every trip, with more ships each time. Dodge, and shoot down every one. You fly alone.\n\n${won ? `Best result: ${won}` : `For gold: no more than ${CLEAN.hits[raid.level]} hits on the whole way, without losing the ship`}`);
  };
  /** Leaves the home screen for the pilot's seat, and sets off at once if a destination was picked there. */
  const play = (to?: string) => { if (home.open) cut(() => { if (berth) moor(berth); else { sunrise(); board(sunward()); } if (to) { target = to; command('cruise'); } }); };
  /** Goes dark, changes the scene, and comes back in the pilot's seat. */
  const cut = (go: () => void) => {
    if (fade.style.opacity === '1') return;
    fade.style.transition = 'opacity 0.35s'; fade.style.opacity = '1';
    setTimeout(() => {
      leave(); home.hide(); hud.show(null); hud.endFact(); view.setView('cockpit'); view.orbit.yaw = 0.75;
      go();
      fade.style.opacity = '0'; setTimeout(() => { fade.style.transition = ''; }, 400);
    }, 360);
  };
  // The rescue. The wreck lies where the light is good; its exact place is settled once the hills of the Moon are known.
  let rescue: Rescue | null = null, site = { name: '', at: [1, 0, 0] as V3, person: [1, 0, 0] as V3, spot: [1, 0, 0] as V3, sure: false }, checkpoint: { berth: Berth; air: number } | null = null, sound_ = 1, pinged = 0, shownFrom: View | null = null, result: (() => void) | null = null;
  const stranded = new Stranded(); view.scene.add(stranded.group);
  const MOON = body('moon'), Rm = datum(MOON).equator, own = (d: V3): V3 => { const { x, y, z } = u.states.get('moon')!.axes; return [dot(d, x), dot(d, y), dot(d, z)]; }, out = (d: V3): V3 => { const { x, y, z } = u.states.get('moon')!.axes; return add(add(mul(x, d[0]), mul(y, d[1])), mul(z, d[2])); };
  /** From the pilot to a place on the Moon's ground: ship axes, metres. */
  const seenFrom = (d: V3): Vector3 => { const [x, y, z] = ship.inShip(sub(add(place('moon'), mul(out(d), Rm + u.heightAt('moon', d))), ship.position.offset)); return new Vector3(x, y, -z).multiplyScalar(1000); };
  const settle_ = (at: V3, sure: boolean) => { const way = own(sub(place('sun'), place('moon'))); site = { ...site, at, sure, person: beside(at, way, 5, Rm), spot: beside(at, way, 5 + BESIDE, Rm) }; };
  const launch = (from?: { berth: Berth; air: number; aboard: boolean; spare: number }) => {
    quit(); target = from?.aboard ? 'earth' : 'moon'; void stranded.load(); sound_ = 1; result = null;
    if (from) { moor(from.berth); rescue = Rescue.again(from); checkpoint = from; hud.radio(from.aboard ? RADIO.aboard : RADIO.near); }
    else { sunrise(); board(sunward()); rescue = new Rescue(); checkpoint = null; const l = lit(unit(own(sub(place('sun'), place('moon'))))); site.name = l.name; settle_(l.at, false); hud.radio(RADIO.call.replace('PLACE', l.name), 14); }
    sound?.radio();
  };
  /** Ends the mission without a word. */
  const unwatch = () => { view.guest = null; if (shownFrom) { view.setView(shownFrom); view.orbit.distance = 13; } shownFrom = null; };
  const quit = () => { unwatch(); endGround(); rescue = null; siege = null; blockade = null; ship.snared = false; raid.wings = []; result = null; stranded.hide(); hud.mission(null); hud.beacon(null, '', view.camera); };
  const TASKS: Partial<Record<Rescue['stage'], string>> = { fly: 'Fly to the Moon', search: 'Land near the beacon', walk: `${NAME} is walking to the ship`, home: `Bring ${NAME} home to Earth` };
  /** Everything about the mission, once a frame, after the ship has moved. */
  const rescueStep = (dt: number) => {
    const m = rescue; if (!m) return;
    const near = ship.nearest.body.id === 'moon' && ship.home === 'moon', b = ship.nearest;
    if (near && !site.sure && u.mapped('moon')) settle_(u.flatAt('moon', site.at), true);
    const here = near ? unit(own(ship.fromHome(world))) : null, middle = here && ship.landed ? unit(own(add(ship.fromHome(world), mul(ship.axis(0, 0, 1), 0.0016)))) : here, gap = middle ? angle(middle, site.person) * Rm * 1000 : Infinity;
    strolling = m.stage === 'walk' && ship.landed ? Math.min(PACE, strolling + dt * 1.8) : 0; if (middle && strolling && gap > HATCH) site.person = step(site.person, middle, Math.min(strolling * dt, gap - HATCH), Rm);
    m.update(dt, { moon: near && b.height < landReach(MOON), earth: ship.home === 'earth' && b.body.id === 'earth' && !ship.cruising && !ship.pilot && b.height < arrivalHeight(b.body) * 1.5, landed: ship.landed === 'moon', gap, blow: Math.max(0, sound_ - ship.hull.sound), lost: !!ship.hull.lost }); sound_ = ship.hull.sound;
    if (m.stage === 'search' && !checkpoint) { const o = orbitHere(); if (o?.home === 'moon') checkpoint = { berth: o, air: m.air }; }
    for (const e of m.events.splice(0)) {
      if (e in RADIO) { hud.radio(RADIO[e as keyof typeof RADIO], e === 'hurt' ? 3 : 9); sound?.radio(); }
      if (e === 'seen' || e === 'blast') { // from the side of the ship, where the Sun is, with the wreck behind
        const p = seenFrom(site.person); view.guest = p; shownFrom = view.mode; view.setView('orbit'); Object.assign(view.orbit, { yaw: Math.atan2(-p.x, -p.z) - 0.5, pitch: -0.12, distance: 5 }); hud.endFact(); hud.say('', 0);
      }
      if (e === 'aboard' || e === 'left') unwatch();
      if (e === 'aboard') { target = 'earth'; sound?.thud(0.5); sound?.relay(); hud.say(`${NAME} is aboard. Press N to take off, then fly home to Earth.`, 9); }
      if (e === 'far') hud.say(`${NAME} is too far away. Press N to climb, then N again to be flown to the beacon.`, 9);
      if (e === 'saved' || e === 'silent' || e === 'died' || e === 'lost') {
        const medal = m.medal, again = checkpoint && { ...checkpoint, aboard: m.spare > 0, spare: m.spare }, show = () => {
          drawResult(hud.panel('result'), { title: medal ? `${NAME} is home` : e === 'lost' ? 'The ship was lost' : `${NAME} did not make it`, text: medal ? (medal === 'gold' ? 'Gold. Nobody could have done it better.' : 'Silver. Alive, and that is what counts.') : e === 'silent' ? 'The air ran out before you got there.' : e === 'died' ? 'The blows on the way home were too much.' : `Nobody else could reach ${NAME} in time.`,
            rows: [...(m.spare ? [['Air left on boarding', `${Math.round(m.spare * 100)}%`, m.spare >= GOLD.air] as const, ['Health', `${Math.round(m.health * 100)}%`, m.health >= GOLD.health] as const] : [])], buttons: [...(medal ? [] : [{ text: again ? 'Try again from the Moon' : 'Try again', act: () => cut(() => launch(again ?? undefined)) }]), { text: medal ? 'Fly it again' : 'Start over', act: () => cut(() => launch()) }, { text: 'Home screen', act: () => goHome() }, { text: 'Keep flying', act: () => hud.show(null) }] });
          if (hud.open !== 'result') hud.show('result'); hud.panel('result').focus();
        };
        if (medal && missions.rescue !== 'gold') missions.rescue = medal;
        if (e === 'lost') { quit(); result = show; } else { quit(); hud.endFact(); show(); } // after a loss the screen goes dark first
        note(); save(); return;
      }
    }
    if (view.guest) view.guest = seenFrom(site.person).add(new Vector3(...ship.inShip(out(site.person))).setZ(0)); // at chest height
    // The beacon calls faster the nearer it is.
    const away = near ? seenFrom(site.person) : null, km = away ? away.length() / 1000 : Infinity;
    if (m.stage === 'search' && away && (pinged -= dt) <= 0) { sound?.ping(); pinged = Math.min(2.4, 0.35 + 0.5 * Math.log10(1 + km)); }
    const outside = m.stage !== 'home', low = outside ? m.air < 0.25 : m.health < 0.35, s = Math.ceil(m.seconds);
    hud.mission({ task: TASKS[m.stage]!, name: outside ? `${NAME}’s air` : `${NAME}’s health`, value: outside ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${Math.round(m.health * 100)}%`, share: outside ? m.air : m.health, low });
    if (!away || km > 3 || !site.sure) stranded.hide();
    else {
      const vec = (d: V3) => { const [x, y, z] = ship.inShip(out(d)); return new Vector3(x, y, -z); }, up = vec(site.person), wreck = seenFrom(site.at), e = seenFrom(beside(site.person, [0, 0, 1], 5, Rm)).sub(away), n = seenFrom(beside(site.person, cross([0, 0, 1], site.person), 5, Rm)).sub(away), ground = e.cross(n).normalize(); if (ground.dot(up) < 0) ground.negate();
      stranded.update(dt, { feet: away, wreck, up, ground, to: away.clone().negate(), front: seenFrom(site.spot).sub(wreck), sun: vec(unit(own(sub(place('sun'), place('moon'))))), pace: strolling, air: m.air, outside });
    }
    beaconAt = m.stage === 'search' ? away : null; beaconText = `${NAME}  ${distanceText(km)}`;
  };
  // The battle over Titan.
  let siege: Siege | null = null, held: { berth: Berth; ships: number } & Kept | null = null, stance: Quaternion | null = null;
  const fighting = (): boolean => siege?.stage === 'fight';
  const defend = (ships: number, from?: typeof held) => {
    quit(); target = 'titan'; stance = null; held = from ?? null;
    if (from) { moor(from.berth); siege = Siege.again(raid.level, from); } else { sunrise(); board(sunward()); siege = new Siege(raid.level); hud.radio(CALLED.call, 14); hud.say(`${CALLS.slice(0, ships).join(', ').replace(/, (\w+)$/, ' and $1')} are with you. Press G to fly to Titan.`, 9); }
    raid.join(ships); void view.wings.load(Math.min(CALLS.length, ships + HELP.ships), flown); sound?.radio();
  };
  /** Asks for help: more ships in the air, soldiers in the streets. */
  const callHelp = () => {
    if (fighting()) {
      const m = siege!; if (!m.call()) { hud.say(m.calls ? `They need ${Math.ceil(m.rest)} seconds before more can come` : 'Nobody is left to send', 3); return; }
      raid.relieve(HELP.ships); void view.wings.load(raid.wings.length, flown); hud.radio(`Titan patrol: ${CALLED.help}`); sound?.radio(); hud.say('Two more ships are joining you', 3); return;
    }
    const g = ground; if (!g || siege || g.stage !== 'fight' || !g.hero.out) { hud.say('You can call for help in the battle for Titan.', 3); return; }
    if (!g.call()) { if (g.hero.life > 0) hud.say(g.calls ? `They need ${Math.ceil(g.rest)} seconds before more can come` : 'Nobody is left to send', 3); }
  };
  /** Everything about the battle, once a frame, after the ship and the raiders have moved. */
  const siegeStep = (dt: number) => {
    const m = siege; if (!m) return;
    const b = ship.nearest, ships = raid.wings.length, driven = raid.driven, foes = raid.aliens.filter((a) => a.post), mother = foes.find((a) => a.big);
    m.update(hud.open ? 0 : dt, { there: ship.home === 'titan' && b.body.id === 'titan' && !ship.cruising && !ship.jumping && !ship.pilot && !ship.landed && b.height < landReach(b.body), left: foes.length, mother: !!mother, driven, lost: !!ship.hull.lost });
    for (const e of m.events.splice(0)) {
      const radio = (text: string) => { hud.radio(text); sound?.radio(); };
      if (e === 'there') {
        const o = orbitHere(); if (o) held = { berth: o, ships, wave: m.wave, colony: m.colony };
        scan.stop(); hud.endFact(); stance = null;
        cut(() => { descend(PERCH, 0.27); ground = new Ground(raid.level); radio(`${COLONY}: ${CALLED.dive}`); hud.say('Invaders ahead. Arrows or W A S D to dodge, Space to shoot, T for the next target, Y to call for help.', 8); });
      }
      if (e === 'wave' || e === 'mother') { raid.send(m.size, e === 'mother'); sound?.warn(); sound?.tear(0.8); if (e === 'mother') radio(`${CALLS[0]}: ${CALLED.mother}`); hud.say(e === 'mother' ? 'The mothership' : `Wave ${m.wave} of ${m.waves}`, 4); }
      if (e === 'clear') { radio(`${COLONY}: ${CALLED.clear[Math.min(m.wave, CALLED.clear.length) - 1]}`); if (held) { held.wave = m.wave; held.colony = m.colony; } }
      if (e === 'half' || e === 'low') radio(CALLED[e]);
      if (e === 'saved' && ground) { // the sky is won; now the streets
        tale = { colony: m.colony, ships, driven, kills: m.kills }; siege = null; raid.wings = []; ground.land(Math.max(0.5, m.colony)); radio(`${COLONY}: ${CALLED.landed}`); hud.say('Press N to land beside the station.', 8); return;
      }
      if (e === 'saved' || e === 'fallen' || e === 'lost') {
        const medal = m.medal, again = held, show = () => {
          drawResult(hud.panel('result'), { title: medal ? 'Titan is safe' : e === 'lost' ? 'The ship was lost' : `${COLONY} has fallen`, text: medal ? (medal === 'gold' ? 'Gold. Four hundred people owe you their lives.' : 'Silver. The invaders are gone, and the people of Titan can rebuild.') : e === 'lost' ? 'Without you the wing could not hold them.' : 'The invaders got through.',
            rows: [['Station still standing', `${Math.round(m.colony * 100)}%`, m.colony >= BEST.colony], ['Wingmen driven off', String(driven), driven <= BEST.driven], ['Invaders you shot down', String(m.kills), false]],
            buttons: [...(medal ? [] : [{ text: again ? 'Try again from Titan' : 'Try again', act: () => cut(() => defend(ships, again)) }]), { text: medal ? 'Fly it again' : 'Start over', act: () => cut(() => defend(ships)) }, { text: 'Home screen', act: () => goHome() }, { text: 'Keep flying', act: () => hud.show(null) }] });
          if (hud.open !== 'result') hud.show('result'); hud.panel('result').focus();
        };
        if (medal && missions.titan !== 'gold') missions.titan = medal;
        quit(); if (e === 'lost') result = show; else { hud.endFact(); show(); } // after a loss the screen goes dark first
        note(); save(); return;
      }
    }
    if (m.stage === 'fight' && stance) { ship.spin = [0, 0, 0]; ship.attitude.slerp(stance, 1 - Math.exp(-dt * 1.4)); }
    const task = m.stage === 'fly' ? 'Lead your wing to Titan' : !m.busy ? (m.last ? 'They are beaten' : 'Get ready') : mother ? `Destroy the mothership, ${Math.ceil((mother.life / (LEVELS[raid.level].raiderLife * MOTHER.life)) * 100)}% left` : `Wave ${m.wave} of ${m.waves}, ${foes.length} left`;
    hud.mission({ task, name: COLONY, value: `${Math.ceil(m.colony * 100)}%`, share: m.colony, low: m.colony < 0.3 });
  };
  // The run to the outer stations: an ambush on every trip, and the drive held down until all of them are beaten.
  let blockade: Blockade | null = null, stop: { berth: Berth } & Stop | null = null;
  const ambushed = (): boolean => blockade?.stage === 'fight';
  const breakOut = (from?: typeof stop) => {
    quit(); stop = from ?? null; result = null;
    if (from) { moor(from.berth); ship.hull.sound = 1; blockade = Blockade.again(raid.level, from); stop = { ...from, losses: blockade.losses }; hud.say(`Press G to fly to ${body(blockade.trip.to).name}.`, 9); }
    else { sunrise(); board(sunward()); blockade = new Blockade(raid.level); hud.radio(CONTROL.call, 14); hud.say('Press G to fly to Mars.', 9); sound?.radio(); }
    target = blockade.trip.to;
  };
  /** Everything about the run, once a frame, after the ship and the raiders have moved. */
  const blockadeStep = (dt: number, deep: boolean) => {
    const m = blockade; if (!m) return;
    const b = ship.nearest, foes = raid.aliens.filter((a) => a.post), mother = foes.find((a) => a.big);
    m.update(hud.open ? 0 : dt, { deep: deep && b.height > 2e6, there: ship.home === m.trip.to && b.body.id === m.trip.to && !ship.cruising && !ship.pilot && b.height < arrivalHeight(b.body) * 1.5, left: foes.length, lost: !!ship.hull.lost });
    for (const e of m.events.splice(0)) {
      const radio = (text: string) => { hud.radio(text); sound?.radio(); };
      if (e === 'ambush') { ship.snared = true; sound?.warn(); radio(CONTROL.ambush[m.leg]); hud.say('Ambush! Arrows or W A S D to dodge, Space to shoot, T for the next target.', 6); }
      if (e === 'wave' || e === 'mother') {
        const w = m.now; raid.send(w.raiders, w.mother, w.darts, w.guns); sound?.warn(); sound?.tear(0.8); if (w.mother) radio(CONTROL.mother);
        const many = (n: number, one: string) => (n ? [`${n} ${one}${n > 1 ? 's' : ''}`] : []), who = [...many(w.raiders, 'raider'), ...many(w.darts, 'fighter'), ...many(w.guns, 'gunship')]; hud.say(w.mother ? 'The mothership' : `Wave ${m.sent} of ${m.trip.waves.length}: ${who.join(' and ')}`, 4);
      }
      if (e === 'beaten') hud.say('Wave beaten. More are coming.', 3);
      if (e === 'clear') { ship.snared = false; radio(CONTROL.clear); hud.say(ship.cruising ? `All of them are down. On to ${body(m.trip.to).name}.` : `All of them are down. Press G to fly on to ${body(m.trip.to).name}.`, 5); }
      if (e === 'port') { const at = LEGS[m.leg - 1], o = orbitHere(); ship.hull.sound = 1; if (o) stop = { berth: o, leg: m.leg, hits: m.hits, kills: m.kills, losses: m.losses }; target = m.trip.to; radio(`${at.station}: ${CONTROL.port[m.leg - 1]}`); hud.say(`${at.station} reached. Press G to fly to ${body(target).name}.`, 10); }
      if (e === 'won' || e === 'lost') {
        const medal = m.medal, again = stop, show = () => {
          drawResult(hud.panel('result'), { title: medal ? 'The blockade is broken' : 'The ship was lost', text: medal ? (medal === 'gold' ? 'Gold. They never stood a chance.' : 'Silver. You broke through, and every station has its medicine.') : `You were on the way to ${body(m.trip.to).name}.`,
            rows: [['Stations reached', `${m.leg} of ${LEGS.length}`, m.leg === LEGS.length], ['Waves beaten', `${m.beaten} of ${ROUNDS}`, m.beaten === ROUNDS], ['Hits taken', String(m.hits), m.hits <= CLEAN.hits[m.level]], ['Ships lost', String(m.losses + (medal ? 0 : 1)), !!medal && !m.losses], ['Invaders you shot down', String(m.kills), false]],
            buttons: [...(medal ? [] : [{ text: again ? `Try again from ${body(again.berth.home).name}` : 'Try again', act: () => cut(() => breakOut(again ?? undefined)) }]), ...(medal || again ? [{ text: medal ? 'Fly it again' : 'Start over', act: () => cut(() => breakOut()) }] : []), { text: 'Home screen', act: () => goHome() }, { text: 'Keep flying', act: () => hud.show(null) }] });
          if (hud.open !== 'result') hud.show('result'); hud.panel('result').focus();
        };
        if (medal && missions.blockade !== 'gold') missions.blockade = medal;
        quit(); if (e === 'lost') result = show; else { hud.endFact(); show(); } // after a loss the screen goes dark first
        note(); save(); return;
      }
    }
    const to = body(m.trip.to).name, task = m.stage !== 'fight' ? (m.stage === 'clear' ? `Fly on to ${to}` : `Fly to ${to}`) : !m.busy ? (m.sent === m.trip.waves.length ? 'They are beaten' : 'Get ready') : mother ? `Destroy the mothership, ${Math.ceil((mother.life / (LEVELS[raid.level].raiderLife * MOTHER.life)) * 100)}% left` : `Wave ${m.sent} of ${m.trip.waves.length}, ${foes.length} left`;
    hud.mission({ task, name: 'Waves beaten', value: `${m.beaten} / ${ROUNDS}`, share: m.beaten / ROUNDS, low: false });
  };
  // The station itself. `base` is its place on Titan, in Titan's own axes; `perch` is where the ship hangs over it, metres in the station's axes.
  type Tale = { colony: number; ships: number; driven: number; kills: number };
  const war = new WarView(), hero = new Hero(), TITAN = body('titan'), PERCH: V3 = [0, 95, 270]; war.group.add(hero.group); view.yard.add(war.group);
  void loadIntruder().then((who) => war.invade(who), (e: unknown) => console.warn('No model for the invaders', e)); // nor without this one on foot
  void loadIntruder('/crew/beast.glb').then((what) => war.unleash(what), (e: unknown) => console.warn('No model for the beasts', e));
  void loadSaucer().then((s) => { view.near.wear(s); war.wear(s); }, (e: unknown) => console.warn('No model for the raiders', e)); // without it they fly the craft made in code
  let ground: Ground | null = null, tale: Tale | null = null, base: V3 = [1, 0, 0], perch: V3 | null = null, glide: { from: V3; tilt: number; t: number } | null = null, verdict = 0, zapped = 0, foeAt: Vector3 | null = null, foeText = '';
  /** The station's axes and the ground at its middle, in space. */
  const site_ = () => { const { x, y, z } = u.states.get('titan')!.axes, out = (d: V3): V3 => add(add(mul(x, d[0]), mul(y, d[1])), mul(z, d[2])), up = out(base), east = unit(cross(z, up)), south = cross(east, up); return { up, east, south, at: add(place('titan'), mul(up, datum(TITAN).equator + u.heightAt('titan', base))) }; };
  const spotOf = (p: V3): V3 => { const s = site_(); return add(s.at, mul(add(add(mul(s.east, p[0]), mul(s.up, p[1])), mul(s.south, p[2])), 1e-3)); };
  /** The way the ship faces: at the station, with the nose `down` radians below level. */
  const facing = (down: number): Quaternion => { const s = site_(), f = add(mul(s.south, -Math.cos(down)), mul(s.up, -Math.sin(down))), up = cross(s.east, f); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(...s.east), new Vector3(...up), new Vector3(...mul(f, -1)))); };
  /** Holds the ship still over the station. It moves with the pilot's dodging, so the ground does too. */
  const hang = () => { if (!perch) return; const s = site_(), p = add(spotOf(perch), mul(add(mul(s.east, raid.x), mul(s.up, raid.y)), 1e-3)); ship.position = at(p); ship.velocity = cross(world.spin('titan'), sub(p, place('titan'))); ship.spin = [0, 0, 0]; };
  /** Goes to the station, on the side of Titan where it is day. */
  const descend = (to: V3, down: number) => { hud.hidePrompt();
    const { x, y, z } = u.states.get('titan')!.axes, w = unit(sub(place('sun'), place('titan'))), sun: V3 = [dot(w, x), dot(w, y), dot(w, z)]; base = unit(add(mul(sun, 0.8), mul(unit(cross(sun, [0, 0, 1])), 0.6)));
    const q = facing(down), f = new Vector3(0, 0, -1).applyQuaternion(q); u.position = at(spotOf(to)); u.look([f.x, f.y, f.z], site_().up); board(); perch = to; stance = q; hang(); u.position = ship.position; warned.air = true; void hero.load(pilot(who).file);
  };
  /** Straight into the streets, without the battle in the air. */
  const assault = (from?: Tale) => { quit(); target = 'titan'; tale = from ?? { colony: 1, ships: 0, driven: 0, kills: 0 }; descend([FIELD.x, 70, FIELD.z], 0); ground = new Ground(raid.level); ground.land(tale.colony); touchDown(); hud.radio(`${COLONY}: ${CALLED.landed}`); sound?.radio(); };
  /** The last metres are the autopilot's. */
  const touchDown = () => { perch = glide = stance = null; if (!ship.land(world)) hud.say('Press N to land'); };
  const onFoot = (): boolean => !!ground?.hero.out;
  const voice = new Voice(); let shouts = new Shouts(), zoomed = false;
  /** The other weapon, or the one asked for. */
  const swap = (w?: Weapon) => { if (ground?.arm(w)) { sound?.relay(); if (ground.hero.weapon === 'rocket' && !taught) { taught = true; hud.say('Hold a portal or a craft in the ring until it locks, then shoot. Raiders you bring down cannot bomb you.', 7); } } };
  let taughtLook = false, taught = false, craftAt: Vector3 | null = null, craftText = '';
  addEventListener('keydown', (e) => { if (onFoot() && !hud.open && !home.open && !e.repeat && (e.code === 'Digit1' || e.code === 'Digit2')) swap(e.code === 'Digit1' ? 'rifle' : 'rocket'); });
  const aboard = () => { craftAt = null; input.onFoot = false; view.walker = null; foeAt = null; if (document.pointerLockElement) document.exitPointerLock(); };
  const endGround = () => { ground = null; perch = glide = null; verdict = 0; war.hide(); hero.group.visible = false; hud.foot(null); aboard(); voice.hush(); hud.hush(); sound?.siren(0); shouts = new Shouts(); };
  /** In or out of the ship. */
  const door = () => {
    const g = ground; if (!g || !ship.landed) { if (ship.landed) hud.say('Nobody needs you outside. Defend Titan, under Missions, has a fight on foot.'); return; }
    if (g.hero.out) { if (!g.beside) { hud.say('The ship is too far away', 2); return; } g.hero.out = false; aboard(); view.setView('chase'); sound?.relay(); return; }
    const s = site_(), d = mul(sub(ship.position.offset, s.at), 1000); g.leave({ x: dot(d, s.east), z: dot(d, s.south) }); view.setView('orbit'); input.onFoot = true; void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined); hud.endFact(); sound?.relay(); sound?.thud(0.4);
    if (g.stage === 'fight') { hud.radio(`${COLONY}: ${CALLED.out}`); sound?.radio(); hud.say('W A S D to walk, Shift to run, Space to jump. Left mouse button shoots, hold the right one for the scope. Press 2 for rockets, which destroy portals. Press Y to call for soldiers.', 11); }
  };
  /** Everything about the station, once a frame, after the ship has moved. */
  const groundStep = (dt: number, moves: Moves) => {
    const g = ground; if (!g) return;
    if (ship.home !== 'titan' || ship.nearest.height > 5) { endGround(); return; }
    if (glide && perch) {
      glide.t = Math.min(1, glide.t + dt / 7); const k = glide.t * glide.t * (3 - 2 * glide.t), a = glide.from; perch = [a[0] + (FIELD.x - a[0]) * k, a[1] + (45 - a[1]) * k, a[2] + (FIELD.z - a[2]) * k]; stance = facing(glide.tilt * (1 - k));
      if (glide.t === 1) touchDown();
    }
    if (!siege && stance) ship.attitude.slerp(stance, 1 - Math.exp(-dt * 3)); hang();
    g.update(hud.open ? 0 : dt, moves);
    let news: 'wave' | 'clear' | 'won' | 'troops' | 'breach' | null = null;
    for (const e of g.events.splice(0)) {
      if (e === 'wave' || e === 'clear' || e === 'won' || e === 'troops' || e === 'breach') news = e;
      if (e === 'step') sound?.step(Math.min(1, 0.4 + Math.hypot(g.hero.side, g.hero.ahead) / 10)); if (e === 'jump') sound?.jump(); if (e === 'touch') sound?.touch(); if (e === 'snipe') { sound?.snipe(); view.jolt(6); }
      const near = g.hero.out ? 1 : 0.25;
      if (e === 'shot') sound?.gun(); if (e === 'zap' && (zapped -= 1) < 0) { zapped = 2; sound?.zap(0.7 * near); }
      if (e === 'bang') sound?.thud(0.8); if (e === 'launch') { sound?.launch(); view.jolt(5); } if (e === 'locked') sound?.ping(); if (e === 'burst') { sound?.explosion(); sound?.thud(0.8); }
      if (e === 'craft down') { sound?.explosion(); sound?.thud(1.4); hud.say('Craft shot down', 3); }
      if (e === 'tear') sound?.tear(0.9 * near); if (e === 'crack') { sound?.explosion(); hud.say('The portal is cracking. Hit it again.', 2); } if (e === 'falling') { sound?.falling(); hud.say('Bomb! Get out of the red ring.', 1.6); }
      if (e === 'portal down') { sound?.explosion(); sound?.tear(1, true); sound?.thud(1.4); view.jolt(8); hud.say(g.aboard ? `Portal destroyed. ${g.aboard} of them cannot come through.` : 'Portal destroyed', 3); }
      if (e === 'call') { hud.radio(`Titan patrol: ${CALLED.troops}`); sound?.radio(); } if (e === 'troops') hud.radio(`Titan patrol: ${CALLED.arrived}`); if (e === 'breach') { sound?.warn(); hud.say('Invaders at the shelter door!', 3); }
      if (e === 'hurt') sound?.struck(0.4); if (e === 'snarl') sound?.snarl(0.8 * near); if (e === 'foe down') { if (g.hero.out) sound?.explosion(); } if (e === 'bomb') sound?.thud(1.2 * near);
      if (e === 'wave') { sound?.warn(); hud.say(g.wave === g.waves ? 'The last wave' : `Wave ${g.wave} of ${g.waves}`, 4); }
      if (e === 'clear') { hud.radio(`${COLONY}: ${CALLED.streets[Math.min(g.wave, CALLED.streets.length) - 1]}`); sound?.radio(); }
      if (e === 'won') { hud.radio(`${COLONY}: ${CALLED.won}`); sound?.radio(); verdict = 3.5; }
      if (e === 'dead' || e === 'fallen') verdict = 2.5;
    }
    const h = g.hero, talk = hud.open ? null : shouts.update(dt, g, news); if (talk && voice.say(talk, muted)) hud.voice({ station: COLONY, folk: 'Townsperson', guard: 'Guard', soldier: 'Soldier' }[talk.by], talk.text); if (hud.open || muted) voice.hush();
    sound?.siren(hud.open || g.stage === 'won' || g.stage === 'lost' ? 0 : g.hero.out ? Math.max(0.25, 1 - Math.hypot(h.x, h.z) / 130) : 0.2);
    const s = site_(), axis = (d: V3) => { const [x, y, z] = ship.inShip(d); return new Vector3(x, y, -z); }, m = new Matrix4().makeBasis(axis(s.east), axis(s.up), axis(s.south)).setPosition(axis(sub(s.at, ship.position.offset)).multiplyScalar(1000)), turn = new Quaternion().setFromRotationMatrix(m), sun = unit(sub(place('sun'), place('titan')));
    war.group.position.setFromMatrixPosition(m); war.group.quaternion.copy(turn);
    if (g.hero.out) {
      const e = g.eye(), h = g.hero; view.walker = { at: new Vector3(e.x, e.y, e.z).applyMatrix4(m), look: turn.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), h.yaw)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), h.pitch)) };
      let best = 12, beast = false; foeAt = null; let d = Infinity; for (const w of g.walkers) if (w.kind === 'foe' && !w.down) { const k = Math.hypot(w.x - h.x, w.z - h.z); if (k < d) { d = k; best = k; beast = !!w.beast; foeAt = new Vector3(w.x, w.y + (beast ? 2.6 : 3.4), w.z).applyMatrix4(m); } } foeText = `${beast ? 'Beast' : 'Invader'}  ${Math.round(best)} m`;
      if (g.stage === 'won' && !verdict && g.ship) { foeAt = new Vector3(g.ship.x, 4, g.ship.z).applyMatrix4(m); foeText = 'Your ship'; }
      const p = g.target && g.spot(g.target); craftAt = p ? new Vector3(p.x, p.y, p.z).applyMatrix4(m) : null; if (p) craftText = `${h.hold === 1 ? 'Locked' : 'Locking'}  ${Math.round(Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z))} m`;
    }
    war.update(hud.open ? 0 : dt, g, view.camera.position.clone().applyMatrix4(m.clone().invert()), new Vector3(dot(sun, s.east), dot(sun, s.up), dot(sun, s.south))); hero.update(hud.open ? 0 : dt, g); if (g.hero.scope > 0.6) hero.group.visible = false;
    hud.foot(g.hero.out ? { life: g.hero.life, kills: g.kills, downed: g.downed, closed: g.closed, help: { calls: g.calls, ready: 1 - g.rest / SQUAD.rest, troops: g.troops }, weapon: g.hero.weapon, load: g.hero.load, lock: !!g.lock, hurt: g.hero.hurt, from: g.struckFrom, round: blips(g), scope: g.hero.scope > 0.7 ? (g.lock ? Math.hypot(g.lock.x - g.hero.x, g.lock.z - g.hero.z) : 0) : null } : null);
    if (siege) return;
    const done = g.stage === 'won' || g.stage === 'lost', task = done ? (g.stage === 'won' ? 'The station is safe' : 'The station is lost') : g.stage === 'land' ? (ship.landed ? 'Get out and help them' : 'Land beside the station') : g.left ? `Wave ${Math.max(1, g.wave)} of ${g.waves}, ${g.left} ${g.left === 1 ? 'invader' : 'invaders'} left` : 'Get ready';
    if (!done || verdict) hud.mission({ task, name: COLONY, value: `${Math.ceil(g.colony * 100)}%`, share: g.colony, low: g.colony < 0.3 }); else hud.mission(null);
    if (verdict > 0 && (verdict -= dt) <= 0) {
      verdict = 0; const t = tale!, won = g.stage === 'won', medal = !won ? null : g.colony >= BEST.colony && t.driven <= BEST.driven ? 'gold' : 'silver'; if (medal && missions.titan !== 'gold') missions.titan = medal; note(); save(); if (document.pointerLockElement) document.exitPointerLock();
      drawResult(hud.panel('result'), { title: won ? 'Titan is safe' : g.hero.life <= 0 ? 'You fell in the streets' : `${COLONY} has fallen`, text: medal === 'gold' ? 'Gold. Four hundred people owe you their lives.' : medal ? 'Silver. The invaders are gone, and the people of Titan can rebuild.' : 'The invaders hold the station.',
        rows: [['Station still standing', `${Math.ceil(g.colony * 100)}%`, g.colony >= BEST.colony], ...(t.ships ? [['Wingmen driven off', String(t.driven), t.driven <= BEST.driven] as [string, string, boolean]] : []), ['People who reached the shelter', String(g.saved), false], ['Invaders you brought down', String(g.kills + t.kills), false], ['Portals you destroyed', String(g.closed), false], ['Craft you shot down from the ground', String(g.downed), false]],
        buttons: [{ text: won ? 'Fight in the streets again' : 'Try again', act: () => cut(() => assault(won ? undefined : t)) }, { text: 'Home screen', act: () => goHome() }, ...(won ? [{ text: 'Stay on Titan', act: () => hud.show(null) }] : [])] });
      if (hud.open !== 'result') hud.show('result'); hud.panel('result').focus();
    }
  };
  // Looking round a world from space. The camera leaves the ship, and the flight stands still until it is back.
  let tour: { cam: Tour; places: readonly Sight[]; at: number; /** The flight's own time. The clock may run ahead meanwhile, to bring daylight. */ time: number; ship: V3; sweep: { from: number; to: number; t: number; time: number } | null } | null = null;
  const sightReach = (b: BodyData): number => Math.max(landReach(b), 1.6 * arrivalHeight(b), 4 * b.meanRadius);
  const canLook = (): boolean => !tour && !settle && !ending && !rescue && !siege && !blockade && !ground && !ship.cruising && !ship.jumping && !ship.pilot && !ship.aim && !ship.hull.lost && ship.nearest.height < sightReach(ship.nearest.body);
  const guidebook = new Guidebook((i) => visit(i), (c) => command(c));
  /** A world's axes. Other stars have none that are known, so theirs are only a frame to look round in. */
  const frameOf = (id: string) => u.states.get(id)?.axes ?? { x: [1, 0, 0] as V3, y: [0, 1, 0] as V3, z: [0, 0, 1] as V3 };
  const inFrame = (id: string, d: V3): V3 => { const { x, y, z } = frameOf(id); return [dot(d, x), dot(d, y), dot(d, z)]; }, outOf = (id: string, d: V3): V3 => { const { x, y, z } = frameOf(id); return add(add(mul(x, d[0]), mul(y, d[1])), mul(z, d[2])); };
  const lookRound = () => {
    const b = ship.nearest.body;
    if (!canLook()) { hud.say(rescue || siege || blockade || ground ? 'Not now. People are counting on you.' : ship.cruising || ship.jumping || ship.pilot || ship.aim ? 'Stop the drive first, then look round.' : `Too far away to look round. Press G to go to ${named(target)} first.`); return; }
    note(); save(); scan.stop(); hud.endFact(); hud.hidePrompt(); hud.say('', 0);
    const { equator, pole } = datum(b), R = b.meanRadius, d = unit(inFrame(b.id, mul(world.to(b.id, ship.position), -1))), from = placeOf(d, equator / pole);
    const cam = new Tour(b, { ...from, range: ship.nearest.height, tilt: 0 }, equator / pole), places = sights(b.id), wide = b.kind === 'hole' ? 16 * R /* a camera is not torn apart */ : (b.id === 'saturn' ? 3.4 : 2.3) * R;
    tour = { cam, places, at: -1, time: u.clock.time, ship: sub(ship.position.offset, world.position(ship.home).offset), sweep: null };
    // Out to where the whole world can be seen, and on to its day side if the ship is over the night.
    const sun = sunless(b) ? null : unit(inFrame(b.id, sub(place('sun'), place(b.id)))), dark = !!sun && dot(sun, d) < 0.35, s = sun ? placeOf(sun) : from;
    cam.flyTo({ lat: b.id === 'saturn' ? (s.lat < 0 ? -0.35 : 0.35) : dark ? s.lat * 0.5 : from.lat, lon: dark ? s.lon + 0.6 : from.lon, range: wide, tilt: 0 });
    u.clock.warp = 1; u.overlay = null; u.camera.fov = FOV; u.camera.updateProjectionMatrix(); document.body.classList.add('touring'); canvas.style.cursor = 'grab'; sound?.relay();
    guidebook.open(b.id === 'moon' || b.id === 'sun' ? `The ${b.name}` : b.name, places, places.length ? `${VEILED[b.id] ? `${VEILED[b.id]} ` : ''}Choose a place in the list, or click a mark on the ground.` : entry(b.id).facts.join(' '), !sunless(b));
  };
  /** Back to the ship, just as it was left. */
  const stopLooking = () => {
    const t = tour; if (!t) return; tour = null; hud.say('', 0);
    u.clock.jump(t.time); ship.position = { anchor: ship.position.anchor, offset: add(world.position(ship.home).offset, t.ship) }; u.position = ship.position;
    u.overlay = view; view.shadowsStale = true; settle = true; guidebook.close(); document.body.classList.remove('touring'); canvas.style.cursor = 'default'; sound?.relay();
  };
  /** Flies the camera to one of the marked places, and waits for daylight there. */
  const visit = (i: number) => {
    const t = tour, k = t?.places[i]; if (!t || !k) return;
    t.at = i; guidebook.select(i, k); sound?.click(); const b = t.cam.body, R = b.meanRadius, r = Math.PI / 180;
    if (k.ring) { t.cam.flyTo({ lat: (t.cam.pose.lat < 0 ? -26 : 26) * r, lon: t.cam.pose.lon, range: 2.3 * R, tilt: 0 }); return; }
    const lat = k.lat * r, lon = k.lon * r, wide = k.frame ?? (k.size ?? 0) * 1.7; t.cam.flyTo({ lat, lon, range: Math.min(2.3 * R, wide * 1.05), tilt: 32 * r });
    const l = goodLight(b.id, towards(lat, lon, t.cam.squash), u.clock.time), later = l.time - u.clock.time; if (later) t.sweep = { from: u.clock.time, to: l.time, t: 0, time: 2.2 };
    if (l.high < 0.03) hud.say('The Sun does not rise here at this time of year.', 5); else if (later) hud.say(`Looking ${timeText(later / 1000)} ahead, when it is day there.`, 5);
  };
  const lookStep = (dt: number, c: ReturnType<Input['read']>) => {
    const t = tour!, b = t.cam.body, id = b.id, R = b.meanRadius, { equator } = datum(b), sq = t.cam.squash;
    if (!hud.open) {
      const g = t.cam.grip(u.camera.fov, innerHeight), go = dt * Math.min(0.9, (0.9 * t.cam.pose.range) / R), lean = input.leaning && input.looking;
      t.cam.steer((lean ? 0 : -c.look.x * g) + (c.push[0] - c.turn[1]) * go, (lean ? 0 : c.look.y * g) + c.turn[0] * go, Math.exp(-c.lever * 3 - c.push[2] * dt * 1.2), (lean ? c.look.y * 0.005 : 0) + c.push[1] * dt);
    }
    t.cam.update(dt);
    if (t.sweep) { const s = t.sweep; s.t = Math.min(s.time, s.t + dt); const x = s.t / s.time; u.clock.jump(s.from + (s.to - s.from) * x * x * (3 - 2 * x)); if (x === 1) t.sweep = null; }
    const e = t.cam.eye((d) => equator / Math.hypot(d[0], d[1], d[2] * sq)); u.position = move(u.whereabouts(id), outOf(id, e.at)); u.look(outOf(id, e.look), outOf(id, e.up));
    const side = cross(e.look, e.up), tall = Math.tan((u.camera.fov * Math.PI) / 360), spots = t.places.map((k): Spot => {
      const n = k.ring ? towards(0, t.cam.pose.lon + 0.75) : towards((k.lat * Math.PI) / 180, (k.lon * Math.PI) / 180, sq), p = mul(n, k.ring ?? equator + u.heightAt(id, n)), v = sub(p, e.at), z = dot(v, e.look);
      if (z <= 0 || (k.ring ? hidden(e.at, p, b.polarRadius) : dot(n, v) > -0.06 * len(v))) return null; // behind the world, or so near its edge that nothing can be made out
      const x = innerWidth / 2 + (dot(v, side) / z / tall) * innerHeight / 2, y = innerHeight / 2 - (dot(v, e.up) / z / tall) * innerHeight / 2; return x < 0 || y < 0 || x > innerWidth || y > innerHeight ? null : { x, y };
    });
    u.render(dt * 6); /* a camera gets used to the dark sooner than eyes do */ hud.pass(dt); guidebook.update(len(e.at) - R, spots, !!hud.open);
    sound?.update({ main: 0, jets: 0, cruise: 0, jump: 0, pace: 0, inside: false, alarm: false, air: 0 });
  };
  /** Moves the Sun on, or back, by a twelfth of the local day. */
  const turnSun = (way: 1 | -1) => { const t = tour!, id = t.cam.body.id; if (sunless(t.cam.body)) { hud.say(t.cam.body.kind === 'star' ? 'This is a star: it is day all round.' : 'No Sun shines on this. It makes its own light.', 3); return; } const step = (way * dayLength(id, u.clock.time)) / 12, to = (t.sweep?.to ?? u.clock.time) + step; t.sweep = { from: u.clock.time, to, t: 0, time: 0.9 }; };

  /** How fast they walk now, m/s. */ let strolling = 0;
  let beaconAt: Vector3 | null = null, beaconText = '';
  const hud = new Hud((id) => { if (home.open) { play(id); return; } target = id; hud.say(`Destination: ${body(id).name}. Press C to cruise, or G for autopilot.`); }, (c) => command(c as Command));

  // Browsers only allow sound after a key or click.
  const wake = () => { if (audio) { void audio.resume(); return; } audio = new AudioContext(); sound = new Cabin(audio); sound.muted = muted; void sound.fetchRecordings('/sounds'); };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', () => { if (audio) void (document.hidden ? audio.suspend() : audio.resume()); if (document.hidden) voice.hush(); });

  /** Tells something about a place on reaching it. */
  const showFact = (id: string, more?: string): void => { const f = nextFact(id); if (f) hud.fact(id === 'moon' ? 'The Moon' : body(id).name, f, more); };
  const named = (id: string): string => inWords(body(id));
  const command = (c: Command): void => {
    if (home.open && !['list', 'help', 'credits', 'log', 'settings', 'sound', 'close'].includes(c)) return;
    if (c === 'close' && !hud.open && home.open) { if (hangar || booth || briefing) back(); return; }
    if (tour && !['help', 'settings', 'sound', 'log', 'credits'].includes(c) && !(hud.open && (c === 'close' || c === 'back'))) {
      if (c === 'explore' || c === 'close' || c === 'back') { if (hud.open) hud.show(null); stopLooking(); }
      else if (hud.open) return;
      else if (c === 'pick' || c === 'target+' || c === 'target-') { const n = tour.places.length; if (n) visit(tour.at < 0 ? (c === 'target-' ? n - 1 : 0) : (tour.at + (c === 'target-' ? n - 1 : 1)) % n); }
      else if (c === 'time+' || c === 'time-') turnSun(c === 'time+' ? 1 : -1);
      else hud.say('The ship is waiting. Press I to go back to it.', 3);
      return;
    }
    if (c === 'call' || (c === 'assist' && (fighting() || onFoot()))) { if (!hud.open) callHelp(); return; }
    if (c === 'close' && !hud.open) c = 'settings'; // Esc in flight leads to the way out
    if (c === 'door') { if (!hud.open) door(); return; }
    if (c === 'explore') { if (!hud.open) lookRound(); return; }
    if (c === 'pick' && onFoot()) { if (!hud.open) swap(); return; }
    if (onFoot() && !['help', 'settings', 'sound', 'close', 'log', 'credits'].includes(c)) { if (c === 'land') hud.say('Go back to the ship first', 2); return; }
    if (ground && !siege && ground.stage !== 'won') { // nobody leaves before the station is safe
      if (c === 'land') { if (perch && !glide) { glide = { from: perch, tilt: 0.27, t: 0 }; hud.say('Going down to the landing field', 5); hud.endFact(); } else if (ship.landed) hud.say('They need you here. Press E to get out.', 4); else if (!perch && !ship.grounding) ship.land(world); return; }
      if (['cruise', 'auto', 'jump', 'scan', 'boost'].includes(c)) { hud.say('Titan needs you. Clear the streets first.', 3); return; }
    }
    if (ambushed() && ['cruise', 'auto', 'jump', 'land', 'scan'].includes(c)) { hud.say('They have hold of your drive. Shoot them all down first.', 3); return; }
    if (blockade && ['list', 'target-', 'target+'].includes(c)) { hud.say(`The next stop is ${body(target).name}. Press G to fly there.`, 3); return; }
    if (c in SWITCHES) { sound?.click(); pressed[c as Action] = 0.15; }
    if (c === 'assist') { ship.assist = !ship.assist; hud.say(ship.assist ? 'Assist on: turning and side drift stop by themselves' : 'Assist off: every push keeps going until you stop it'); }
    if (fighting() && (c === 'cruise' || c === 'auto' || c === 'jump' || c === 'land' || c === 'scan')) { hud.say('Titan needs you. Destroy the invaders first.', 3); return; }
    if (ship.landed && (c === 'cruise' || c === 'auto' || c === 'jump')) { hud.say(ship.floating ? `The drive is holding you over ${named(ship.landed)}. Press N to climb first.` : `You are standing on ${named(ship.landed)}. Press N to take off first.`); return; }
    if (c === 'land') {
      const b = ship.nearest.body, to = rescue?.stage === 'search' && b.id === 'moon' && ship.home === 'moon' ? site : null;
      if (rescue?.stage === 'walk') { hud.say(`${NAME} is on the way. Stay on the ground.`); return; }
      if (ship.grounding) { ship.release(); if (ship.cruising) ship.setCruise(false, world); hud.say('You have the controls'); }
      else if (ship.landed) { u.clock.warp = 1; hud.say(ship.floating ? 'Climbing' : 'Taking off', 3); ship.takeOff(); }
      else if (b.kind === 'hole') hud.say(`${b.name} has no ground. Whatever crosses its horizon never comes back.`);
      else if (b.kind === 'galaxy') hud.say(`A galaxy is stars and empty space. Press Tab to choose a place inside ${named(b.id)}, or another one.`);
      else if (b.kind === 'star') hud.say(`${body(b.id).name} has no ground, and its heat would destroy the ship. Choose a planet or a moon to land.`);
      else if (!LANDABLE.has(b.id) || ship.home !== b.id || ship.nearest.height > landReach(b)) hud.say(`Too far away to land. Press G to go to ${named(target)} first.`);
      else if (!u.mapped(b.id)) hud.say('The map of the ground is still loading. Try again in a moment.');
      else if (ship.land(world)) { scan.stop(); u.clock.warp = 1; hud.say(bottomless(b) ? `${named(b.id)} has no ground. The drive will hold you over its clouds.` : to ? `Going down beside the beacon. Touch the controls to take over.` : `Landing on ${named(b.id)}. Touch the controls to take over.`); if (to) { const p = ship.pilot!; p.site = to.spot; p.looked = true; if (angle(own(ship.fromHome(world)), to.spot) * Rm > 3) p.stage = 'lower'; } }
      hud.hidePrompt();
    }
    if (c === 'cruise') {
      const there = ship.home === target && ship.nearest.height < body(target).meanRadius * 1.4;
      if (ship.cruising || ship.jumping) { const drop = ship.jumping; ship.release(); if (!drop) ship.setCruise(false, world); }
      else if (ship.liningUp || ship.pilot?.next) { ship.aim = null; ship.release(); hud.say('Cruise cancelled', 2); }
      else { ship.release(); if (there ? ship.setCruise(true, world) : ship.lineUp(target)) u.clock.warp = 1; }
      hud.hidePrompt();
    }
    if (c === 'auto') { if (ship.pilot) { ship.release(); if (ship.cruising) ship.setCruise(false, world); hud.say('Autopilot off'); } else if (ship.nearest.body.id === target && ship.home === target && ship.nearest.height < body(target).meanRadius * 1.4) hud.say(`You are at ${body(target).name}. Tab chooses another destination.`); else { ship.goTo(target); u.clock.warp = 1; hud.say(`Going to ${body(target).name}`); } hud.hidePrompt(); }
    if (c === 'jump') {
      const no = ship.jumping || ship.charge > 0 ? null : ship.jumpTo(target, world), name = body(target).name, why: Record<NoJump, string> = { close: `${name} is close enough for the cruise drive`, low: `Jump needs clear space. Move away from ${ship.nearest.body.name} first.`, blocked: `${ship.nearest.body.name} is in the way`, nose: `Point the nose at ${name}, or press G to be flown there` };
      if (no) hud.say(why[no]); else u.clock.warp = 1; hud.hidePrompt();
    }
    if (c === 'boost' && !ship.startBoost() && !ship.boosting && !ship.hull.lost) hud.say(ship.landed ? 'Boost works in flight. Press N to take off first.' : ship.jumping ? 'The jump drive is as fast as it gets' : ship.grounding ? 'No boost while the autopilot lands or climbs' : `Boost is ${Math.floor(ship.boost * 100)}% full. It works once it is full.`, 3);
    if (c === 'target-' || c === 'target+') { target = nextTarget(target, c === 'target+' ? 1 : -1); if (ship.pilot) ship.release(); }
    if (c === 'pick' && (fighting() || ambushed() || ((action || siege || blockade) && (ship.cruising || ship.jumping)))) { if (raid.next()) sound?.click(); else hud.say('Nothing in reach to shoot at', 2); }
    else if (c === 'pick' && !blockade) { target = TARGETS.reduce((a, b) => (ship.offNose(b.id, world) < ship.offNose(a.id, world) ? b : a)).id; hud.say(`Destination: ${body(target).name}`); }
    if (c === 'time-' || c === 'time+') {
      if (rescue || siege || blockade || ground) hud.say(`Not now. ${rescue ? `${NAME} is` : blockade ? 'The outer stations are' : 'The people of Titan are'} counting on you.`);
      else if (c === 'time+' && (ship.cruising || ship.hovering || ship.pilot || ship.aim)) hud.say('Time can only run faster in free fall');
      else { u.clock.warp = c === 'time+' ? Math.min(10000, u.clock.warp * 10) : Math.max(1, u.clock.warp / 10); hud.say(`Time ×${u.clock.warp.toLocaleString('en')}`, 2); }
    }
    if (c === 'light') view.lampOn = !view.lampOn;
    if (c === 'sound') { muted = !muted; if (sound) sound.muted = muted; hud.say(muted ? 'Sound off' : 'Sound on', 2); }
    if (c === 'view' || c === 'view-') { view.setView(VIEWS[(VIEWS.indexOf(view.mode) + (c === 'view' ? 1 : VIEWS.length - 1)) % VIEWS.length]); hud.say(VIEW_TEXT[view.mode], 3); }
    if (c === 'list' || c === 'help' || c === 'credits') hud.show(c, ship, world, target);
    if (c === 'log') { drawLog(hud.panel('log'), log, log[ship.home] ? ship.home : Object.keys(log).at(-1) ?? (trips.length ? 'trips' : ship.home), trips); hud.show(c); }
    if (c === 'settings') { settings(); hud.show(c); }
    if (c === 'scan' || (c === 'back' && !hud.open)) beginScan();
    if (c === 'close' || (c === 'back' && hud.open)) { hud.show(null); if (home.open) { if (hangar || booth || briefing) back(); else home.focus(); } }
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
  const input = new Input(canvas, command, (x, y) => { const a = tour ? null : pick(x, y); if (a) command(a); return !!a; }, () => !tour && view.mode !== 'orbit');
  canvas.addEventListener('pointermove', (e) => { if (!e.buttons && !tour) canvas.style.cursor = pick(e.clientX, e.clientY) ? 'pointer' : 'default'; });
  addEventListener('keydown', (e) => { if (views[e.code] && !home.open && !tour && !rescue && !siege && !blockade && !ground) { scan.stop(); views[e.code](); board(e.code === 'Digit1' ? sunward() : undefined); } });
  /** In the opening orbit the ship flies towards the sunrise. */
  const sunward = (): V3 => sub(place('sun'), place('earth'));

  if (new URLSearchParams(location.search).has('play')) { home.hide(); sunrise(); board(sunward()); if (berth) moor(berth); else note(); } else goHome(); // `?play` goes straight in, for tests
  const first = log.earth ? '' : '<b>X</b>  scan Earth      ';
  prompt.innerHTML = saved.berth ? `Back in orbit at ${body(saved.berth.home).name}.      <b>O</b>  logbook      <b>H</b>  all controls` : `${first}<b>V</b>  cameras      <b>H</b>  all controls`;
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
    if (tour) { lookStep(dt, c); return; }
    if (home.open) { if (!input.looking) { if (booth) view.orbit.yaw += (3.25 + Math.sin(performance.now() / 4000) * 0.18 - view.orbit.yaw) * Math.min(1, dt * 1.5); else view.orbit.yaw += dt * (hangar ? 0.3 : 0.025); } c.lever = 0; }
    if (home.open || hud.open === 'list' || hud.open === 'log' || hud.open === 'settings' || hud.open === 'result') { c.push = [0, 0, 0]; c.turn = [0, 0, 0]; }
    const moves: Moves = { x: 0, ahead: 0, run: false, jump: false, fire: false, scope: false };
    if (ground) {
      const h = ground.hero; if (hud.open && document.pointerLockElement) document.exitPointerLock();
      if (h.out) {
        if (!hud.open && h.life > 0) { const slow = 1 - 0.78 * h.scope; /* so that the picture moves no faster through the scope */ h.yaw += (c.turn[1] * dt * 2 - c.look.x * 0.0026) * slow; h.pitch = Math.max(-0.9, Math.min(1.1, h.pitch + (c.turn[0] * dt * 1.4 - c.look.y * 0.0026) * slow)); Object.assign(moves, { x: c.push[0], ahead: c.push[2], run: input.running, jump: input.jumping, fire: input.fire, scope: input.scope }); }
        if (c.lever && !hud.open) swap(c.lever > 0 ? 'rifle' : 'rocket'); c.look = { x: 0, y: 0 }; c.lever = 0;
      }
      if (h.out || (!siege && ground.stage !== 'won')) { c.push = [0, 0, 0]; c.turn = [0, 0, 0]; }
    }
    // On the way, the same controls slide the ship out of trouble. Under autopilot it keeps its own course.
    const steer = { x: 0, y: 0 }, travelling = (ship.cruising || ship.jumping) && !ship.grounding && !ship.hull.lost && !settle;
    if (len(c.turn) > 0.2 || len(c.push) > 0.2) moved = true; if (ship.aim) { ship.aim = target; moved = true; } if (ship.pilot) moved = false; // guidance is for those flying by hand
    const trouble = action || !!siege || !!blockade, battle = (fighting() || ambushed()) && !ship.hull.lost && !settle; // a mission has its raiders whatever the settings say
    if ((travelling && trouble) || battle) {
      steer.x = c.push[0]; steer.y = c.push[1] + c.push[2];
      if (ship.pilot || battle) { steer.x -= c.turn[1]; steer.y += c.turn[0]; c.turn = [0, 0, 0]; }
      const l = Math.max(1, Math.hypot(steer.x, steer.y)); steer.x /= l; steer.y /= l; c.push = [0, 0, 0];
    }
    if (rescue || siege || blockade || ground || len(c.push) > 0 || ship.cruising || ship.grounding || (ship.nearest.height < 20 && ship.assist && !ship.landed) || (ship.air > 0 && !ship.landed) || ship.hull.skin > HULL_CAUTION || scan.target || ship.boosting) u.clock.warp = 1;
    if (c.lever && view.mode === 'orbit') { view.orbit.distance = Math.min(60, Math.max(8, view.orbit.distance * Math.exp(-c.lever * 2))); c.lever = 0; }
    if (c.lever) { ship.lever = Math.min(1, Math.max(0, ship.lever + c.lever)); if (ship.cruising) hud.say(`Cruise lever ${Math.round(ship.lever * 100)}%`, 1.5); }
    // The ship belongs to the body whose gravity rules it and travels with it round the Sun.
    const before = world.states.get(ship.home)!.position;
    u.clock.advance(dt);
    ship.position = move(ship.position, sub(world.states.get(ship.home)!.position, before));
    if (!settle) ship.step(dt, u.clock.warp, c, world); // height of the ground is only known once a new place has been drawn

    for (const e of ship.events.splice(0)) {
      if (e.kind === 'cruise on' || e.kind === 'cruise off') { sound?.relay(); sound?.thud(0.5); }
      if (e.kind === 'boost') { sound?.thud(1.1); sound?.whoosh(); }
      if (e.kind === 'boost ready' && !home.open) sound?.relay();
      if (e.kind === 'too low') { const f = distanceText(e.value); hud.say(`Cruise needs ${f} of height above ${named(ship.nearest.body.id)}. ${ship.cruising ? '' : `Turn away from ${named(ship.nearest.body.id)}, then hold W.`}`); }
      if (e.kind === 'charge') { if (sunless(body(target)) && body(target).kind !== 'star') u.ready(); sound?.relay(); hud.say(`Charging jump to ${body(target).name}`, 4); }
      if (e.kind === 'jump') { sound?.thud(1.1); hud.say('Jump', 2); }
      if (e.kind === 'jump over') { sound?.thud(0.9); sound?.relay(); if (!e.value) hud.say('Jump stopped. You are between the stars.'); }
      if (e.kind === 'taken over') hud.say(e.value ? 'You have the controls. Press C to line up again.' : 'Autopilot off. You have the controls.');
      if (e.kind === 'arrived') hud.say(`${body(target).name}. ${body(target).kind === 'galaxy' ? `${distanceText(len(world.to(target, ship.position)))} from its middle` : `In orbit at ${distanceText(ship.nearest.height)}`}.${log[target] ? '' : ' Press X to scan.'}\n${finish('arrived')}`, 10);
      if (e.kind === 'arrived' && !siege) showFact(target);
      if (e.kind === 'arrived' && body(target).kind !== 'star' && sunless(body(target)) && !taughtLook) { taughtLook = true; setTimeout(() => { if (!hud.open && !tour) hud.say('Press I to look round it from every side.', 6); }, 11000); }
      if (e.kind === 'landed' && !ground) showFact(ship.home, `Someone of 70 kg feels like ${Math.round(weight(ship.home))} kg here.`);
      if (e.kind === 'floating') showFact(ship.home);
      if (e.kind === 'cruise on' || e.kind === 'jump' || e.kind === 'lift off') hud.endFact();
      const night = e.kind === 'landed' || e.kind === 'floating' ? (dot(ship.fromHome(world), sub(place('sun'), place(ship.home))) < 0 ? ' It is night here. Press . to speed time up until sunrise.' : '') : '';
      if (e.kind === 'landed') {
        sound?.thud(0.35 + e.value * 40); contact = 1; note(); save(); hud.say(ground ? 'Press E to get out.' : `Landed on ${named(ship.home)} at ${(e.value * 1000).toFixed(1)} m/s.${night}`, 10);
      }
      if (e.kind === 'floating') { sound?.relay(); note(); save(); hud.say(`Floating ${distanceText(e.value)} over the clouds of ${named(ship.home)}. Gravity here is ${(body(ship.home).gm / len(ship.fromHome(world)) ** 2 / 0.00980665).toFixed(1)} g; the drive carries the ship.${night}`, 10); }
      if (e.kind === 'lift off') sound?.relay();
      if (e.kind === 'in orbit') hud.say(`In orbit round ${named(ship.home)} at ${distanceText(e.value)}`, 6);
      if (e.kind === 'contact') { sound?.thud(Math.min(1.5, 0.3 + e.value * 8)); contact = 1; hud.say(`Touched ground at ${(e.value * 1000).toFixed(0)} m/s`); }
    }
    contact = Math.max(0, contact - dt);
    // Trouble keeps clear of the start and the end of a trip.
    const bound = ship.pilot?.target ?? (ship.holding ? ship.aim : null), goal = bound ? body(bound) : null, left = goal ? len(world.to(goal.id, ship.position)) - world.radius(goal) - arrivalHeight(goal) : Infinity;
    const open = ship.nearest.height > cruiseFloor(ship.nearest.body) * 3 && left > (goal ? arrivalHeight(goal) * 4 : 0);
    raid.update(hud.open ? 0 : dt, steer, { travelling, open, battle, planned: !!blockade }, trouble, input.fire && !hud.open);
    raid.flow += dt * 300 * ship.surge; // the dust rushes by
    if (ship.pilot && onTrip) onTrip = ship.pilot.target;
    if (!travelling && onTrip && !ship.hull.lost) { const text = finish('stopped'); if (text) hud.say(text, 7); }
    for (const e of raid.events.splice(0)) {
      if (e === 'start') { onTrip = target; hud.say(ship.pilot ? 'Dodge with the arrow keys or W A S D. Hold Space to shoot.' : 'W A S D to dodge, Space to shoot. Arrow keys steer.', 6); }
      if (e === 'shot') { sound?.gun(); view.jolt(3); }
      if (e === 'raider down') { sound?.explosion(); view.jolt(7); ship.hull.sound = Math.min(1, ship.hull.sound + REPAIR); ship.fillBoost(RECHARGE); hud.say('Raider destroyed. Hull repaired a little.', 2); }
      if (e === 'raider down' && fighting()) siege!.kills++; if (e === 'raider down' && blockade) blockade.kills++;
      if (e === 'dive') { hud.say('Fighter coming straight at you!', 1.6); sound?.whoosh(); }
      if (e === 'mate down') { sound?.explosion(); view.jolt(4); }
      if (e === 'wing out') { const w = raid.wings.findLastIndex((k) => k.out && !k.away); hud.radio(`${CALLS[w]}: ${CALLED.hit}`); sound?.radio(); }
      if (e === 'aliens') { hud.say('Raiders ahead. Keep moving. T switches target.', 4); sound?.warn(); }
      if (e === 'gone') hud.say('They are leaving', 3);
      if (e === 'near') sound?.whoosh();
      if (e === 'tap' && !ship.hull.lost) { sound?.struck(0.45); view.jolt(9); }
      if (e === 'knock' && !ship.hull.lost) { sound?.struck(0.75, true); view.jolt(16); }
      if ((e === 'rock' || e === 'bolt') && blockade) blockade.hits++;
      if (e === 'rock' || e === 'bolt') { ship.hull.hurt(DAMAGE[e] * LEVELS[raid.level].damage, 'struck'); sound?.struck(e === 'rock' ? 1 : 0.6, e === 'rock'); view.jolt(e === 'rock' ? 26 : 14); }
    }
    hud.raid((travelling && trouble) || battle ? { hull: ship.hull.sound, score: raid.tally.score, hot: raid.hot, help: battle && siege ? (siege.calls ? (siege.rest ? `Help in ${Math.ceil(siege.rest)} s` : `Y calls help (${siege.calls})`) : 'No help left') : undefined } : null);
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
    if (!settle) { rescueStep(dt); siegeStep(dt); blockadeStep(dt, travelling && open && !ship.jumping); groundStep(dt, moves); }
    // Dangers, each told once as it begins.
    const tell = (key: keyof typeof warned, now: boolean, text: string) => { if (now && !warned[key]) hud.say(text, 7); warned[key] = now; };
    if (!settle && !hull.lost) {
      tell('heat', hull.skin > HULL_CAUTION, `Hull at ${(Math.round(hull.skin / 10) * 10).toLocaleString('en')} K. It fails above ${HULL_LIMIT.toLocaleString('en')} K. ${hull.entry > 1e4 ? 'Slow down or climb.' : 'Move away.'}`);
      tell('air', ship.air > 1e-7, `Entering the air of ${b.name}`);
      const r = ship.fromHome(world), pull = b.gm / len(r) ** 2, falls = !ship.cruising && !ship.pilot && !ship.landed && orbitOf(r, ship.velocity, b.gm).low < world.radius(b);
      tell('pull', pull > MAIN && falls, `Falling. Gravity here is ${(pull / 0.00980665).toFixed(1)} g and the engine gives ${(MAIN / 0.00980665).toFixed(1)}. Only the cruise drive can lift you out.`);
    }
    if (hull.lost && !ending) { ending = 5; scan.stop(); sound?.thud(1.6); hud.say(`${LOSS_TEXT[hull.lost]}.\n${finish('lost')}`, 5); fade.style.opacity = '1'; }
    if (ending > 0) {
      ending = Math.max(0, ending - dt);
      if (ending === 0) { if (berth) moor(berth); else { sunrise(); board(sunward()); } fade.style.opacity = '0'; hud.say(`Back in your last safe orbit, around ${named(ship.home)}`, 6); const show = result; result = null; show?.(); }
    }
    if ((sinceSave += dt) > 10) { sinceSave = 0; note(); save(); }

    const h = view.head, o = view.orbit;
    if (view.mode !== 'orbit') { h.held = input.looking; h.yaw = Math.max(-2.2, Math.min(2.2, h.yaw - c.look.x * 0.0035)); h.pitch = Math.max(-1.1, Math.min(1.1, h.pitch - c.look.y * 0.0035)); } else { o.yaw -= c.look.x * 0.005; o.pitch = Math.max(-1.5, Math.min(1.5, o.pitch - c.look.y * 0.005)); }

    if (ship.nearest.height < 0.05 && !home.open) o.pitch = Math.min(o.pitch, Math.asin(Math.min(1, Math.max(0, ship.nearest.height * 1000 - 0.8) / o.distance))); // the outside camera stays above ground
    const ttg = ship.timeToGround(world), low = !settle && !ship.pilot && (ttg < 40 && ship.nearest.height > 0.02 && ship.nearest.height / Math.max(ttg, 1e-3) > 0.004), lamps = new Set<Lamp>();
    if (ship.assist) lamps.add('ASSIST'); if (ship.hovering) lamps.add('HOLD'); if (ship.cruising) lamps.add('CRUISE'); if (ship.pilot) lamps.add('AUTO'); if (low) lamps.add('LOW'); if (ship.nearest.height < 0.01 || contact > 0) lamps.add('GROUND'); if (u.clock.warp > 1) lamps.add('WARP'); if (hull.skin > HULL_CAUTION) lamps.add('HEAT');
    for (const k of Object.keys(pressed) as Action[]) pressed[k] = Math.max(0, pressed[k]! - dt);
    const down = (a: Action) => (pressed[a] ?? 0) > 0;
    const state = { assist: ship.assist, cruise: ship.cruising, auto: !!ship.pilot, light: view.lampOn, sound: !muted, 'target-': down('target-'), 'target+': down('target+'), 'time-': down('time-'), 'time+': down('time+') };
    const zoom = ground && onFoot() ? ground.hero.scope ** 2 : 0; if (ship.surge || widened || zoom || zoomed) { widened = ship.surge > 0; zoomed = zoom > 0; u.camera.fov = (FOV + WIDER * ship.surge) * (1 - zoom) + 14 * zoom; u.camera.updateProjectionMatrix(); }
    u.position = ship.position; view.lift = onFoot() ? 1.5 : action ? 0.22 : 0; u.glowing = Math.max(raid.power, action ? STARS_SHOWN : 0);
    u.camera.quaternion.copy(view.update(dt, { ship, world, target, time: u.clock.time, warp: u.clock.warp }, c.push, state, lamps));
    u.render(settle ? Infinity : dt);
    settle = false;
    hud.warp = u.clock.warp; hud.update(dt, ship, world, u.camera, target, view.inside, view.inside && Math.hypot(h.yaw, h.pitch) > 0.3, ground ? 99 : input.idle, input.steer);
    hud.boost(!settle && !hull.lost && !hud.open && !ground && ship.canBoost && (ship.boosting || ship.cruising || input.idle < 12) ? ship : null);
    hud.beacon(rescue ? beaconAt : onFoot() ? foeAt : null, rescue ? beaconText : foeText, view.camera);
    hud.track(onFoot() ? craftAt : null, ground?.hero.hold ?? 0, craftText, view.camera);
    hud.photos(!hud.open && u.photographed);
    hud.guide(!hud.open && !settle && !fighting() && !ambushed() && !ground && !scan.target && (ship.cruising || ship.grounding || (input.idle < 12 && (moved || !!ship.landed))) ? nextStep(ship, world, target) : null);
    // By hand, show where the nose has to go until it is there.
    const busy = !!hud.open || settle || !!scan.target || !!hull.lost, way = !busy && !ship.pilot && !ship.jumping && (ship.liningUp || (ship.cruising && !ship.holding)) && !(ship.home === target && ship.nearest.height < arrivalHeight(body(target)) * 1.5) ? ship.course(target, world) : null;
    hud.aim(way, raid.power > 0.5 && action ? null : ship.forward, u.camera);
    if (ground && !siege && (ground.stage !== 'won' || ship.landed)) { const g = ground, offers = [...(perch && !glide ? [{ key: 'N', text: `Land beside ${COLONY}`, command: 'land' }] : []), ...(ship.landed && !onFoot() ? [{ key: 'E', text: g.stage === 'won' ? 'Get out' : 'Get out and fight', command: 'door' }] : []), ...(ship.landed && !onFoot() && g.stage === 'won' ? [{ key: 'N', text: 'Take off', command: 'land' }] : []), ...(g.beside && g.stage === 'won' ? [{ key: 'E', text: 'Climb in', command: 'door' }] : [])]; hud.offer(busy ? [] : offers); } else hud.offer(!busy && !fighting() && !ambushed() && (input.idle < 15 || (ship.cruising && !ship.pilot) || ship.liningUp || ship.grounding || !!ship.landed) ? choices(ship, world, target).filter((k) => !(blockade && k.command === 'list') && !(rescue?.stage === 'walk' && k.command === 'land')).map((k) => (rescue?.stage === 'search' && k.text === 'Land on the Moon' ? { ...k, text: `Land beside ${NAME}` } : k)).concat(canLook() ? [{ key: 'I', text: 'Look round', command: 'explore' }] : []) : []);
    // The recording starts so that its engines ease off as the feet touch.
    if (ship.settling !== null && !settle && timeToTouch(ship.settling) < SETTLES) sound?.land(); else if (ship.settling === null && !ship.landed) sound?.stopLanding();
    sound?.update({ main: hull.lost ? 0 : ship.out.main, jets: hull.lost ? 0 : Math.max(ship.out.side, ship.out.turn * 0.6), cruise: ship.cruising && !hull.lost ? 1 : 0, jump: ship.jumping ? 1 : ship.charge * 0.8, pace: Math.min(1, Math.max(0, Math.log10(Math.max(1, ship.cruiseSpeed)) / 8)), inside: view.inside || view.mode === 'nose', alarm: (low || hull.skin > HULL_CAUTION) && !hull.lost, air: hull.lost ? 0 : Math.min(1, Math.sqrt((ship.air * (len(ship.wind) * 1000) ** 2) / 2 / 8000)) });
  }
  requestAnimationFrame(frame);
  Object.assign(window, { sim: { get tour() { return tour; }, visit, launch, defend, assault, breakOut, get blockade() { return blockade; }, war, hero, input, get ground() { return ground; }, get siege() { return siege; }, get rescue() { return rescue; }, get site() { return site; }, home, goHome, play, raid, u, STARS, scan, log, moor, ship, view, hud, world, command, tick, board, sunward, over, along, spot, stand, star, place, views, at, pace, cruiseFloor, Cabin, get target() { return target; }, bare: (v: boolean) => { u.overlay = v ? null : view; }, run: (v: boolean) => { running = v; if (!v) u.setScale(1); }, zoom: (v: number) => { u.camera.fov = v; u.camera.updateProjectionMatrix(); } } });
}

start().catch((e: Error) => { message.style.opacity = '1'; message.textContent = e.message; document.querySelector('#home-status')!.textContent = e.message; console.error(e); });
