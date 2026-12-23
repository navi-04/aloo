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

## A second gift: the bouquet

**See it live: https://navi-04.github.io/aloo/bouquet/**

A bouquet of lilies and roses drawn entirely with words. The roses are written with "rose", the lilies with "lily & bloom", the wrapping with "paper", the butterfly with "morpho & fly" and the ribbon with "aloo". It lives in the `bouquet` folder and shares nothing with the lake.

- **Pinch or double-tap** to come close enough to read the words.
- **Drag** to turn the flowers, or to move around while zoomed in.
- To change the words, edit `WORDS` at the top of `bouquet/main.js`.

Inspired by [a reel by diamondart.dev](https://www.instagram.com/reel/DhCXpo8tAAj/). Written from scratch, with none of the original code.

## A third gift: the rose

**See it live: https://navi-04.github.io/aloo/rose/**

Crimson dust gathers into a bud, and a red rose opens. "I love you" is written across its petals in 143 languages. It lives in the `rose` folder and shares nothing with the other two.

- **Tap a petal** to see which language you touched.
- **Pinch or double-tap** to come close enough to read the words.
- **Drag** to turn the rose, or to move around while zoomed in.
- To change a phrase, edit `rose/phrases.js`. Then open `rose/words.html` in a browser, download the two files it offers, and put them in the `rose` folder. The number in the title follows the list by itself.

Inspired by [a reel by aliyan_baig.ai](https://www.instagram.com/reel/DhQjIyzM9QR/). Written from scratch, with none of the original code.

## A fourth gift: the tulips

**See it live: https://navi-04.github.io/aloo/tulips/**

A portrait made of typed characters. She rains in from the top in black and white, and then red tulips open in colour behind her. It lives in the `tulips` folder and shares nothing with the others.

- **Touch or drag** to ripple the characters.
- **Pinch or double-tap** to come closer.
- To change the words at the start, edit the title in `tulips/index.html`.
- `her.webp` holds the portrait: light and dark on the left, the cut-out shape on the right. `tulips.webp` is the background.

Inspired by [a reel by id.shivansh](https://www.instagram.com/reel/DgZyWo2Rp9u/). Written from scratch, with none of the original code. The tulip photo belongs to its photographer, who published it on DeviantArt.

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
