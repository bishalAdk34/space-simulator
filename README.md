# Solar flight

A browser game: fly a small spacecraft through the real Solar System and out to real stars, dodging asteroids and fighting off raiders on the way.

## Run it

Needs Node.js 22 or later.

```
npm install
npm run assets   # downloads about 2 GB of source maps and prepares them, needed once
npm run dev
```

The planet maps are not in this repository because some are larger than GitHub allows.

## Controls

| Key | What it does |
|---|---|
| Tab | Choose a destination |
| G | Autopilot |
| C / J | Cruise / jump to a star |
| Arrow keys, W A S D | Steer and dodge |
| Space | Shoot |
| V | Change camera |
| H | All controls |

## Tests

`npm test`

## What is real

Planets, moons, sizes, distances and named stars come from published data. The cruise and jump drives, the asteroids met on the way, the raiders and the guns are invented. Sources are listed in the game's credits.
