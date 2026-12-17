# Splat Chess

A chess board that looks like it's lying on your desk behind your screen. Your webcam finds your eyes, and the screen shows exactly what you would see if it were a hole you could look through. Move your head and you see the board from there, as you would the real thing. Everything on the board is made of Gaussian splats (the same tech as phone 3D scans), and you can play a real game on it.

It's a fun personal project, inspired by "website feels too real" head-tracking demos.

**Play it online:** https://hellohouseline-lab.github.io/splat-chess/ (works on a computer or a phone; allow the camera when asked).

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

Then open **http://localhost:5188** in Chrome, click **Use my webcam** and allow the camera.

For the strongest effect: go full screen (press `F`), sit about an arm's length away, and close one eye. (With both eyes open your brain also uses stereo vision, which a flat screen can't fake.)

## Playing

Click a piece to pick it up, then click where it should go (or drag it). Glowing dots show legal moves; a ring shows a piece you can take. It's two players on one screen: White, then Black.

| Key | Does |
| --- | --- |
| `U` | Undo the last move |
| `N` | New game (press twice mid-game) |
| `B` | Turn the board round to the other side |
| `H` | Head tracking on or off (off = the mouse moves the view) |
| `C` | Show the camera picture |
| `S` | Settings |
| `F` | Full screen |
| `Esc` | Put a piece back down |

## Fitting it to your desk

The picture is worked out from your real room, so it looks most real when the app knows a few real measurements. Open **Settings** (`S`):

1. **Screen width**: measure the lit part of your screen, left edge to right edge, in centimetres.
2. **Screen lean**: how far your screen leans back from upright. Match your real screen and the board lies flat on your desk. Most laptops sit at 15° to 25°.
3. **Screen above the desk**: from the desk up to the bottom edge of the screen. About 3 cm on a laptop, more for a monitor on a stand.
4. **I'm sitting about 50 cm away**: sit at arm's length, look at the screen, press it. This corrects the distance reading.
5. **This is where I sit**: the board is laid out for where you were when the camera first found you. Press this to set it again and keep it.

To check left and right: lean to your right and look at the line at the top of Settings. It should say "right". If it says "left", tick **Flip left and right** (a few webcams send a mirror image).

**Board size** and **Board position** adjust the automatic layout. Lower on the screen means nearer to you on the desk. Settings are saved in the browser.

## How it works

- **Head tracking**: Google's MediaPipe Face Landmarker finds your irises in the webcam picture. How far apart your pupils look gives your distance; where they are gives left/right and up/down. A One Euro filter smooths out jitter. (`src/tracking/`)
- **True perspective**: the app keeps a model of the real room, in real centimetres. Your screen stands on the desk leaning back; a board lies flat on the desk behind it; your eye is wherever the webcam says. Each frame draws the pyramid of view from your eye through the four corners of the screen (an "off-axis" frustum). Nothing you do steers the picture, so nodding or leaning only changes where you look from. The board is sized so that it fills the screen from where you sit, which comes out close to a real board. (`src/math/desk.ts`, `src/math/offAxis.ts`, `src/scene/viewWindow.ts`)
- **Splats**: rendered with [Spark](https://sparkjs.dev) on top of three.js. For now the board, table and all six piece shapes are generated in code from splats (with lighting baked in, like a real scan). (`src/splats/`)
- **Rules**: [chess.js](https://github.com/jhlywa/chess.js) handles legal moves, check, mate and draws. `src/game/table.ts` keeps the pieces on screen in step with the game and animates every change.

## Swapping in a real scan

The stand-in board can be replaced with a real capture:

1. Scan a board with a phone app that exports Gaussian splats (Scaniverse, Polycam, Luma or similar) and export as `.spz` or `.ply`.
2. Put the file in `public/scans/` and load it with `new SplatMesh({ url: "scans/board.spz" })` instead of `boardSplats()` in `src/main.ts`.
3. For pieces that move, each piece type needs its own small scan (6 types, 2 colours), cleaned so only the piece is left. They then replace `pieceSplats()` in `src/splats/pieces.ts`.

## Where things live

- **Code**: `src/`. Tests sit next to the code as `*.test.ts`; run them with `npm test`.
- **Keys and secrets**: none. There's no server and no account.
- **Your data**: settings are kept in your browser (localStorage). The camera picture never leaves your computer.
- **Downloads at run time**: the face model (about 4 MB) comes from Google's MediaPipe storage the first time you turn on head tracking, then the browser caches it. MediaPipe's WebAssembly files are copied from `node_modules` into `public/mediapipe/` by `scripts/copy-mediapipe.mjs` before every `dev` or `build`.

## Putting it online

Every push to `main` rebuilds the site and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). It takes about two minutes, and you can watch it under the repo's **Actions** tab. The repo is public, so don't add anything private to it.

On a phone, use the front camera and hold the phone at arm's length. iPhones can't do full screen for web pages, so the browser bars stay visible.

## Build a static copy

```bash
npm run build
```

The finished site is in `dist/`. It works from any web host (it uses relative paths), but the camera only works over `https://` or on `localhost`.

## Credits

three.js (MIT), Spark by World Labs (MIT), chess.js (BSD-2-Clause), MediaPipe Tasks Vision (Apache-2.0).
