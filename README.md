# 🎢 Marvelous Marbles

**Random, exciting building instructions for Hubelino-compatible marble runs that match the pieces you have.**

A family project: the generator invents marble-run plans in the style of the official instructions, the family builds them, tests them with real marbles, and says whether the track was good. That feedback feeds the next track.

> **Note:** Unofficial fan project. Hubelino is a trademark of Hubelino GmbH; this project is not affiliated. It works with any compatible building-brick marble-run system (Hubelino, Duplo combinations, and similar).

---

## Requirements & vision

These requirements are the original family wish list (December 2026). They are the yardstick for everything added here. The detailed write-up with status is in **[docs/SPEC.md](docs/SPEC.md)**.

1. **A plan like the original:** The site shows the bricks as a finished building plan, like the Hubelino instructions on their website.
2. **Always new ideas:** The app must randomly generate new plans, ideas and whole builds, so instructions never run out.
3. **Wild and exciting:** Tracks should be surprising, exciting and interesting (curves, U-turns, tunnels, over- and under-crossings).
4. **Adjustable size:** small, medium, large.
5. **Adjustable set:** Choose the Hubelino set you own (default: maxi set). The generator only uses pieces you have.
6. **Rebuild and verify:** We build the plans and tell the app whether they were a good idea or what should improve.

## Features (v0.1)

- 🎲 **Random generator** with a name, fun score and difficulty score per track
- 🗺️ **Plan view**: Real 3D view with Three.js – track pieces as solid bricks with a recessed channel like the original parts (smooth tops, no studs), brick support towers, tunnel roofs as bricks with studs, slopes and a rolling marble, with four perspectives (Instructions, Top view, Bird's-eye, Side view), rotate and zoom buttons (no drag/scroll) and a build-progress slider
- 🧱 **Step-by-step instructions**: Support-tower phase, then each piece with position (column/row), facing, level and a highlighted 3D view
- 📋 **Parts list**: needed vs. available, including estimated support bricks
- 🔍 **Marble check**: downhill-only routing, collision-free placement, channel continuity, and a **physics model** (gravity on slides, friction on flats, minimum speed for turns) so random tracks should roll in real life
- 🎨 **Color inventory**: track pieces use the mixed yellow/red/blue/green box colors; counts per color are respected when generating
- 🏆 **Verify and history**: rate built tracks; every track can be rebuilt exactly from its code
- 📖 **Ready-made instructions**: Fixed model library (8 original designs from mini to giant) with 3D mini preview, 3D view, step-by-step and parts list – including three **giant tracks with over 200 pieces** (up to 32 floors, 180 over/under crossings, 61 cm tall) – plus a link to the official Hubelino PDFs (copyrighted, so linked rather than copied)
- ✅ **Track checker**: Every ready-made track is recalculated before it is shown (grid, collisions, levels, channel join, inventory). The large tracks are text in a track notation and are read by a parser; `npm test` checks everything.
- 🧰 **Inventory**: Set presets for Hubelino marble-run sets (mini/basic/maxi/mega, 55- and 128-piece track sets) and free counters per piece type. Start and finish terminals are not used.
- 🐭🦊🐲 **Sizes** small/medium/large and **styles** (Mixed, Curvy, Fast)
- 🇬🇧 **English UI** by default

## Quick start

```bash
npm install
npm run dev      # development server
npm run build    # production build to dist/
npm run preview  # preview the build locally
npm test         # check all ready-made tracks (parser + trace, Node 22+)
```

## Docker

```bash
docker compose up --build
```

The app is then at `http://localhost:8421`. The production build uses the root URL `/`, so the container does not need a GitHub Pages subpath.

## Colors

In the official Hubelino box the track pieces are mixed yellow, red, blue and green; no piece type has a fixed color. Bricks and tunnel roofs are white, the baseplate is light green. The generator colors the track like the box, not by piece type.

## Project structure

```
marvelous-marbles/
├── docs/
│   └── SPEC.md        # requirements, domain model, algorithm, roadmap
├── src/
│   ├── engine.js      # core: geometry, collision checks, random generator (pure logic, no React)
│   ├── models.js      # ready-made instructions: handmade models + builder (uses the engine)
│   ├── trackParser.js # track notation: parser and checker (traces the piece sequence)
│   ├── trackTexts.js  # the large ready-made tracks as text in the track notation
│   ├── track3d.js     # 3D geometry of the track pieces (Three.js, from engine data)
│   ├── Scene3D.jsx    # 3D view: camera, light, orbit controls, rolling marble
│   ├── App.jsx        # UI: plan, ready-made, step by step, parts list, inventory, history
│   ├── index.css      # Tailwind
│   └── main.jsx       # entry
├── scripts/
│   └── check-tracks.mjs  # npm test: checks all ready-made tracks
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
└── postcss.config.js
```

## How the generator works (short version)

The engine plans on a Duplo stud grid (top view) with levels: each track piece has a footprint, entry and exit, and a drop (slides lower the track by one brick height). A weighted random walk runs from the first track piece on level N to the last track piece on level 0:

- **Drop planning** spreads the slides evenly along the path (a budget per level) so the marble keeps rolling
- **Collision checks** prevent overlaps on the same level and keep at least one brick height of clearance at crossings (over/under crossings are allowed and wanted)
- **Inventory limits**: only piece types (and colors) you still have are used
- **Physics filter**: each candidate path is traced with a marble speed model; stalls and under-powered turns are rejected
- **Retry**: if the path gets stuck, the attempt starts over (deterministic via seed)
- **Finalize**: colors from stock, support towers, tunnels, height profile, parts list, fun score and track name

### Physics (short)

Slides add speed from a one-brick drop; flats and curves bleed speed through friction. The generator keeps only plans where the marble stays above stall speed and can enter each turn. Constants live in `src/physics.js` and are tuned for Hubelino-scale pieces (1 stud ≈ one grid cell); they are a model, not a CFD simulation.

### Repository

This app is meant to run **on your home server via Docker**, not on public hosting. The GitHub repository should be **private** and detached from the upstream `pomogranato/marvelous-marbles` fork — do that in GitHub settings if this clone is still linked.

## Add a new (large) track

The large ready-made tracks live in **[src/trackTexts.js](src/trackTexts.js)** as text; they have at least
200 pieces (`npm test` checks that) and need the **XXL collection** (4× mega set + 2× 128-piece track set,
listed as a recommendation on the My pieces tab). An entry looks like this:

```
id: giant-snake
name: Giant snake
beschreibung: Short text for the model card.
set: mega585
start: 23 20 west 9
tunnel: 3 4 6 10
teile: c2l s8 r4 c4r s8 wr6
  c4l cr4r s4 c4r r4 c4r s8
  cr4r s8 c4r cr4l x2 c4l cr4l s2
  c2l c2r c2l r2 c2l s4 r2 c4r s4
```

- `start:` column, row, direction (`e/east`, `s/south`, `w/west`, `n/north` or `0–3`), start level = number of slides.
- `teile:` piece keys from [src/pieces.json](src/pieces.json) in travel order; `s8*3` means “this piece three times”, `#` is a comment,
  lines without a key continue the list.
- `tunnel:` indices (from 1) of pieces that get a tunnel roof – only medium/long tracks and slides.

Then run `npm test`: the checker traces the sequence piece by piece and reports collisions, level jumps,
channel gaps, forbidden tunnel roofs and missing pieces in the set – with a line or piece number. Tracks under
200 pieces count as an error there.

## Roadmap

Ideas for later (order open):

- [ ] Hubelino **pi-system** pieces as extra piece types
- [ ] Track editor: draw your own tracks and let the marble check inspect them
- [ ] 3D preview of the track (three.js)
- [ ] PDF export of the step-by-step instructions for printing
- [ ] Better marble physics (speed model per track piece)
- [ ] Attach photos of built tracks to the history result
- [ ] Two-player mode: two tracks with a shared finish

## Safety

All plans are suggestions. Always build support towers so nothing can tip over, and keep the build stable around small children.

---

*Happy marble-run building!* ⚽
