# Solar flight

A browser game: fly a small spacecraft through the real Solar System and out to real stars, dodging asteroids and fighting off raiders on the way.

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
| J | Jump to a star |
| N | Land on the nearest planet or moon, or take off. Over a giant planet the ship floats above the clouds |
| Arrow keys, W A S D | Steer and dodge |
| Space | Shoot |
| T | Next target, while travelling |
| V | Change camera |
| H | All controls |
| Esc | Settings, and back to the home screen |

## Ships

Pick one under Ships on the home screen. The Star Sparrow model is not in this repository, because its licence does not allow sharing the file. To use it, download the GLB from [its page](https://sketchfab.com/3d-models/star-sparrow-modular-spaceship-28806b168f8043bbb5c1c922f98452c9) and run:

```
node scripts/ship.mjs downloaded.glb public/ships/sparrow.glb
```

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
