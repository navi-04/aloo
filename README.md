# Ice Bloom

Flowers that only bloom on ice. A frozen lake wakes up under the northern lights: cracks run through the ice, one large flower opens, and then the whole lake follows.

**See it live: https://navi-04.github.io/aloo/**

![A field of glowing ice flowers on a frozen lake](preview.jpg)

Everything is drawn live in the browser with WebGL 2. There are no images, 3D models or libraries behind the picture.

## Controls

- **Click the first screen** to open the lake.
- **Tap the ice** to grow a flower there.
- **Drag** sideways to look around.
- **Replay** appears once every flower is open. It puts the lake back to sleep and starts again.
- Add `?t=20` to the address to freeze the picture 20 seconds in, for example to save a wallpaper. This skips the first screen.

If your system asks for reduced motion, the lake opens as a still picture. Replay still plays it.

## Run it on your computer

The page uses JavaScript modules, so it needs a small web server:

```
python -m http.server 8000
```

Then open http://localhost:8000.

## Where things are

| File | What it does |
| --- | --- |
| `src/garden.js` | Where each flower stands and how its petals are shaped |
| `src/shaders.js` | Sky, mountains, ice, petals, snow and light (GLSL) |
| `src/main.js` | Drawing, timing, taps and automatic quality |

## Credit

Inspired by [a reel by Koinox](https://www.instagram.com/reel/DhQVowhgKoW/), who drew the original in Python. This is a separate version written from scratch for the web. It uses none of the original code.
