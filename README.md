# The Longest Night

An astronomer's study on a winter night, in real time 3D. Every control is an object in the scene.
The planets, the Moon's phase, the date and the globe's daylight follow the real sky.

## Run it

```
npm install
npm run dev        # http://localhost:5317
```

For the built version:

```
npm run build
npm run preview
```

## What you can touch

| Object | What it does |
| --- | --- |
| Orrery | Wind the crank to travel through time; touch a world to visit it |
| Telescope | Look at the Moon, Jupiter, Saturn, Orion or the Pleiades; turn the focus wheel |
| Field notes | Turn the pages |
| Star chart | Drag the reading glass to name constellations |
| Music box | Lift the lid, turn the cylinder, pluck the comb, wind the key |
| Pocket watch | Move the hands, wind it, close the lid |
| Window | Wipe the frost, lift the latch |
| Lamp and candle | Pull the chain, snuff and strike |
| Globe | Spin it, set a pin |
| Hourglass and drawer | Turn it over, pull it open |

The plate at the bottom holds sound, snowfall, clockwork, **Photograph** (a long exposure of
the current view that you can save as a print) and the guide. Drag to look around, scroll or
pinch to lean closer, Escape to step back.

## Graphics quality

The site picks a tier from the graphics card's name. To force one, add
`?quality=low`, `?quality=medium` or `?quality=high` to the address.

On a Windows laptop with two graphics chips, the browser may use the weaker one. To change that:
Settings, System, Display, Graphics, add your browser, then choose High performance.
