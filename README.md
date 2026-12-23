# The Longest Night - Single Prompt Test

An interactive 3D study of an astronomer on a winter night, built with three.js. The buttons and
panels are 3D objects too, and the planets, the Moon's phase, the date and the globe's daylight
follow the real sky.

![The study, captured with the Photograph button](docs/room.jpg)

| The orrery | The telescope | The music box |
| --- | --- | --- |
| ![Orrery with planet labels](docs/orrery.jpg) | ![Saturn through the eyepiece](docs/telescope.jpg) | ![Open music box](docs/musicbox.jpg) |

## Run it

You need Node.js 20.19 or newer (22.12 or newer on the 22 line) and a browser with WebGL 2.

```bash
git clone https://github.com/Swapnil-Biswas/3d-with-sonnet-5.6.git
cd 3d-with-sonnet-5.6
npm install
npm run dev
```

Then open http://localhost:5317. Headphones help: the sound is synthesised in the browser and is
part of the room.

To build a static copy and try it locally:

```bash
npm run build      # writes dist/
npm run preview
```

## What you can touch

| Object | What it does |
| --- | --- |
| Orrery | Wind the crank to travel through time; touch a world to visit it |
| Telescope | Look at the Moon, Jupiter, Saturn, Orion or the Pleiades; magnify and focus |
| Field notes | Turn the pages |
| Star chart | Drag the reading glass to name constellations |
| Music box | Lift the lid, turn the cylinder, pluck the comb, wind the spring |
| Pocket watch | Move the hands, wind it, shut the cover |
| Window | Wipe the frost, lift the latch and let the snow in |
| Lamp and candle | Pull the chain; snuff and strike |
| Globe | Spin it, then set a pin to see whether it is day or night there |
| Hourglass and drawer | Turn it over; pull it open |

The plate at the bottom holds sound, snowfall, clockwork, **Photograph** and the guide.
Photograph takes a long exposure of the current view, with soft shadows, depth of field and
bounced light, which you can save as a print.

## Controls

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Look around | Drag | Arrow keys |
| Lean closer | Scroll or pinch | `+` and `-` |
| Step back | The round arrow button | `Esc` |
| Go to an object | Click or tap it | `1` to `9` (orrery, globe, window, lamp, candle, hourglass, drawer, notes, chart), `m` music box, `p` watch, `t` telescope, `0` whole room |
| Focus the eyepiece | Turn the brass wheel | `[` and `]` |

## Graphics quality

The site picks a level from the graphics card's name. To force one, add `?quality=low`,
`?quality=medium` or `?quality=high` to the address. The high level adds depth of field and costs
a lot on integrated graphics.

On a Windows laptop with two graphics chips, the browser may use the weaker one. To change that,
open Settings, System, Display, Graphics, add your browser and choose High performance.

## How it is made

The models are built from code and the surfaces are painted or baked when the page loads, so
there are no downloaded models, textures or sound files.

| Folder | Contents |
| --- | --- |
| `src/core` | Renderer, camera, picking, audio and the astronomy calculations |
| `src/materials` | Procedural textures and materials |
| `src/scene` | The room and each object in it |
| `src/photo` | The long exposure mode |
| `src/ui` | The 3D panels, buttons and labels |

## Credits

- [three.js](https://threejs.org/), [postprocessing](https://github.com/pmndrs/postprocessing),
  [N8AO](https://github.com/N8python/n8ao) and
  [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) for rendering
- Coastlines on the globe from [world-atlas](https://github.com/topojson/world-atlas)
  (Natural Earth data), drawn with d3-geo and topojson-client
- IM Fell English and Pinyon Script fonts, under the SIL Open Font License
