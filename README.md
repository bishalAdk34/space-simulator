# Solar flight

A browser game: fly a small spacecraft through the real Solar System and out to real stars, black holes and other galaxies, dodging asteroids and fighting off raiders on the way.

## Run it

Needs Node.js 22 or later.

```
npm install
npm run assets   # downloads about 2.5 GB of source maps and prepares them, needed once
npm run dev
```

The planet maps are not in this repository because some are larger than GitHub allows.

## Controls

| Key | What it does |
|---|---|
| Tab | Choose a destination |
| C | Line up and cruise to it |
| G | Autopilot |
| J | Jump to a star, black hole or galaxy |
| B | Boost: 2.5 times the speed for 5 seconds, once its store is full. It fills in 20 seconds of flight, sooner with each raider brought down |
| N | Land on the nearest planet or moon, or take off. Over a giant planet the ship floats above the clouds |
| Arrow keys, W A S D | Steer and dodge |
| Space | Shoot |
| T | Next target, while travelling |
| I | Look round the world you are at from space, or go back to the ship |
| V | Change camera |
| H | All controls |
| Esc | Settings, and back to the home screen |

## Missions

Under Missions on the home screen. **Rescue on the Moon**: an astronaut is stranded with five minutes of air. Fly there, press N to come down beside the beacon, wait on the ground until they are aboard, and bring them home to Earth. Hits on the way back hurt them. The rules are in `src/game/rescue.ts`; `node tests/visual/rescue.mjs folder` flies it all by itself and takes pictures.

**Defend Titan**: invaders are attacking the people of Kraken Station. Take two or three ships along and fly there. The ship dives to the station, where you fight off three waves and a mothership over the houses. Then press N to land, E to get out, and clear the streets of four waves on foot: W A S D to walk, Shift to run, Space to jump, mouse to aim, left button to shoot, right button for the scope. The radar at the bottom left turns with you: red dots are invaders, red triangles beasts, green dots people and guards, the white diamond your ship, the blue ring the shelter, green rings portals, blue dots your soldiers. It sees 60 m; enemies farther off wait on its rim. The voices are the browser's own; without any, the words are only shown. People who are shot before they reach the shelter cost the station. Straight to the streets, in the same menu, skips the flight. Press 2, T or turn the wheel for the rocket launcher: hold a portal or a craft in the ring until it locks, then shoot. Rockets also burst on the ground, and need 3 seconds to load. The rules on foot are in `src/game/ground.ts`, and the fighters overhead in `src/game/sky.ts`. The wingmen shoot at whatever they can reach, and break off when hit too often. The station suffers for as long as invaders are flying. The number and strength of the invaders follow the difficulty under Settings. The rules are in `src/game/siege.ts`; `node tests/visual/siege.mjs folder` flies it all by itself and takes pictures.

**Run the blockade**: carry medicine to Mars, Jupiter, Saturn and Neptune, alone. On every trip invaders seize the drive in open space, and it stays held until every wave is shot down. Raiders shoot, small fighters also dive at the ship, gunships fire rows of shots with gaps to slip through, and the mothership waits on the last trip. The ship is repaired at each stop, and a lost ship starts again from the last one. The rules are in `src/game/blockade.ts`; `node tests/visual/blockade.mjs folder 0` flies the first trip by itself, 1 to 3 the later ones.

## Looking round from space

Near any planet, moon or star, press I. The camera leaves the ship and circles the whole world: drag to turn, wheel to zoom, right-drag to lean, T for the next marked place, and `.` or `,` to move the Sun. The flight stands still meanwhile, and the ship is found just as it was left. Places come from the USGS list of names; they are in `src/data/sights.ts`, and the camera is in `src/sim/tour.ts`. Stars have no marked places. `node tests/visual/tour.mjs folder` visits them all and takes pictures.

## Black holes and galaxies

Press Tab and choose Gaia BH1, Sagittarius A* or M87*, or one of seven galaxies, then G. The data and its sources are in `src/data/deep.ts`.

- **Light** (`src/render/hole.ts`): every pixel's ray is followed back through curved space, by the equation for light round a black hole that does not spin. The shadow, the ring of light, the doubled sky and the brighter side of the gas all come out of that. `src/sim/relativity.ts` holds the same sums for the tests.
- **Flight**: no orbit holds within three horizon radii, clocks run slow, and tides tear a ship apart near the small hole but not near the large ones.
- **Galaxies** (`src/render/galaxy.ts`) are clouds of light with depth, set to their measured size, tilt and total light. The Milky Way's arms follow the measured ones.
- **43,000 more galaxies** stand at their places, from Tully 2015. `npm run assets` fetches them, or `node scripts/galaxies.mjs` by itself. The game runs without them.

What is made up or simplified is listed in the game under Credits. `node tests/visual/deep.mjs folder` takes pictures of them all and times a frame.

## Ships

Pick one under Ships on the home screen. The Star Sparrow model is not in this repository, because its licence does not allow sharing the file. To use it, download the GLB from [its page](https://sketchfab.com/3d-models/star-sparrow-modular-spaceship-28806b168f8043bbb5c1c922f98452c9) and run:

```
node scripts/ship.mjs downloaded.glb public/ships/sparrow.glb
```

The Heron is the "SpaceShip (HighDetail, NoUV)" model: 540,000 triangles made into 70,000, and 70 materials into three. The file came without its textures, so its colours are made up. To make it again, with Blender:

```
blender -b --factory-startup -P scripts/heron.py -- SpaceShip.fbx heron.glb
node scripts/ship.mjs heron.glb public/ships/heron.glb
```

The invaders fly one saucer everywhere: raiders on the way, the mothership, and the craft over Titan. It is the "Low poly UFO" model with its parts joined and its four textures (31 MB) made into one, 0.4 MB in all. Without the file they fly a craft made in code. To make it again, with Blender:

```
blender -b --factory-startup -P scripts/saucer.py -- folder-with-Low_poly_UFO.usd saucer.glb
node scripts/ship.mjs saucer.glb public/ships/saucer.glb
```

Everything the invaders send comes out of portals (`src/game/portal.ts`): their fighters in the air, and invaders and beasts in the streets. A portal on the ground lets one of them through about every second, so destroying it early with two or three rockets keeps the rest out. Y calls for help: two more ships in the air, six soldiers in the streets who stay with you. Raiders overhead drop bombs on you; a red ring shows where, and every raider you shoot down means fewer of them. Invaders at the door of the shelter wear the station down. How hard all of this is stands in `RULES` in `src/game/ground.ts` and in `src/game/siege.ts`.

The invaders on foot are the "Demon" model: 15,000 triangles made into 5,000, and four of its animations (run, aim, jump, die) kept as a table that the graphics card reads, so that all of them are drawn in one go. The code is in `src/game/horde.ts`. Without the file they are drawn from simple shapes. If the model's `tex` folder lies beside the FBX its own colours are used; otherwise the script makes a skin up:

```
blender -b --factory-startup -P scripts/intruder.py -- folder-with-Demon.fbx public/crew/intruder.glb
```

The beasts that come with them are the "Alien-Animal" model, copyright Software-Service John GmbH: check its licence before handing the file out. 79,000 triangles become 5,000, and its run, bite, angry waiting and death are kept in the same kind of table. With `Alien-Animal-Base-Color.jpg` and `Alien-Animal_eye.jpg` beside the `.gltf` and `.bin` its own colours are used; otherwise the script makes a skin up:

```
blender -b --factory-startup -P scripts/beast.py -- folder-with-Alien-Animal_1_5_Baked.gltf-and-.bin public/crew/beast.glb
```

## Real ground on Earth

Below 150 km over Earth the game fetches cloudless satellite photos of the ground under the ship, up to 10 metres to a pixel, from the free map server of EOX: about 1 to 4 MB for a landing. The server sees which part of the Earth the ship is over, and the player's internet address, like any web server. Without a connection the 500 m map in the game is used instead.

Photos: [Sentinel-2 cloudless](https://cloudless.eox.at) by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0. The credit shown on screen while they are in view is part of the licence, so keep it. The code is in `src/render/photos.ts`.

## Recorded sounds

Five recordings are not in this repository either. Put your own copies in `public/sounds`; without them the game uses its generated sounds.

- `moving.mp3`: "Spaceship Ambient SFX" by JCI21
- `rock.mp3`: "Rock Cinematic" by LordSonny. It is played from 0.93 seconds, where it is at full force; another recording needs its own `BREAKS` in `src/ship/sound.ts`
- `landing.mp3`: "Futuristic spaceship landing" by Epic Stock Media
- `explosion.mp3`: "Explosion FX" by SoundReality
- `gun.mp3`: "Scifi Gun Shoot 5" by Floraphonic. It is a burst with a shot every 0.125 seconds; another recording needs its own `BEAT` in `src/ship/sound.ts`

## Pilot

The astronaut in the seat works the real controls: hands follow the stick, lever and switches, feet the pedals. Pick one under Pilots on the home screen: [Astronaut by Javi_DaviYT](https://sketchfab.com/3d-models/astronaut-287589e324b942b8be57dbd6c539b2ab), CC BY 4.0, or [Astronaut by Jungle Jim](https://sketchfab.com/3d-models/astronaut-by-jungle-jim-c775a977606a4e4e990afe783c6bc845), CC BY 4.0, which came without a skeleton and got one from `scripts/rig-jungle-jim.mjs`. To add another, it needs a skeleton (bones for arms, legs and head):

```
node scripts/crew.mjs downloaded.glb public/crew/name.glb
```

Then add it to `src/data/crew.ts`. Without a model file, a pilot made in code flies.

## Tests

`npm test`

## What is real

Planets, moons, sizes, distances and named stars come from published data. The cruise and jump drives, the asteroids met on the way, the raiders and the guns are invented. Sources are listed in the game's credits.
