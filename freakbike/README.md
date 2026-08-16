# Freakbike

An iOS app for designing **alt bikes** — tall bikes, longtail cargo, choppers,
drift trikes, swing bikes, and whatever else comes out of a pile of donor
frames and an angle grinder.

It sits alongside [ThistleCAD](../README.md) in this repo but inverts its
model. ThistleCAD solves a road frame from fit numbers: you supply stack,
reach, head angle and chainstay, and a solver produces the frame. Nobody
designs a tall bike that way. Here you **draw tubes freehand with snapping**
and hang **library parts** off them, and the geometry — wheelbase, trail,
bottom bracket height — comes *out* of the drawing rather than going into it.

Then the app tells you whether the result would actually ride.

## Status

Everything in v1 is built. The pure layers are fully tested, and the editor
has been driven end to end in a browser: draw, place parts, read the numbers,
back out, reopen. The share sheet is the one thing that cannot be exercised
here — it needs a device.

| | |
|---|---|
| Document model, graph edits, welds | done |
| Placement solver and mount sockets | done |
| Parts library (32 defs) | done |
| Scene / SVG / headless raster | done |
| Plausibility checks and rigidity | done |
| Skia canvas, pan and pinch | done |
| Undo/redo store | done |
| Gallery and editor screens | done |
| Drawing tools, touch snapping | done |
| Parts onto the canvas | done |
| Save/load and gallery | done |
| PNG share to the iOS share sheet | written, needs a device |

## Running it

```sh
cd freakbike
npm install
npm run web        # iterate in a browser — Skia runs on CanvasKit/wasm
```

For a device, Skia needs a **development build** — it is not in Expo Go:

```sh
npx expo run:ios   # requires a Mac with Xcode
```

## Checks

```sh
npm run typecheck  # tsc, covers the JSX too
npm test           # vitest over the pure layers
npm run lint       # oxlint
npm run doctor     # validates native deps against the SDK pins
```

`npm test` writes `test/out/tallbike.png`, `tallbike.svg` and a contact sheet
of the whole parts library. Opening those is the fastest way to see whether a
change to the geometry did what you meant — no simulator involved.

**What cannot be checked here:** the iOS build itself, gesture *feel* (snap
tolerances, precision, haptics), Skia's GPU performance on a real device, and
the share sheet — `expo-sharing` reports itself unavailable on the web.

**Always run these from `freakbike/`.** Run vitest from the repo root and it
walks up, finds ThistleCAD's `vite.config.ts`, and fails confusingly.

## Layout

```
src/model/    pure TypeScript: document, geometry, checks, scene. No RN.
src/parts/    the pattern library. Also pure.
src/render/   the only place Skia is imported.
src/store/    zustand: document + history, and ephemeral UI state.
src/ui/       React Native chrome.
app/          expo-router screens.
test/         headless CanvasKit rasteriser and image tests.
```

Two rules hold this together:

**`src/model` and `src/parts` import nothing from React Native.** That is what
lets ~80% of the app be unit-tested at full speed on a machine with no phone
attached, and it is what makes the headless renderer possible.

**`scene.ts` is a renderer-agnostic seam.** A `Sketch` becomes a flat
`DrawCmd[]` display list, which Skia draws on device, an SVG writer turns into
a file, and CanvasKit rasterises in tests. If Skia's dev-build requirement ever
becomes a problem, a `react-native-svg` renderer is a small addition here
rather than a rewrite.

## Conventions

Millimetres. **X forward, Y up, bottom-bracket centre at the origin** — the
same as ThistleCAD, so numbers are comparable between the two apps. The flip
into screen space (Y down) happens exactly once, in `scene.ts`.

## Notes on the design

A few decisions that are easy to undo by accident:

- **Welds are stored, not inferred from coincident coordinates.** If snapping
  only equalised positions, dragging one node of a joint would silently pull
  it apart and the rigidity check would start seeing a broken frame.
- **`docOps` shares structure and never deep-clones.** Undo keeps 120
  snapshots; a 300-node sketch is ~80 KB, so cloning would cost megabytes per
  session. `docOps.test.ts` asserts the sharing directly.
- **An unknown `PartDefId` must never throw.** The library will churn. Old
  sketches render a placeholder and keep their parameters untouched, so
  re-saving loses nothing. Never delete a part id — alias it in `registry.ts`.
- **Rigidity is calibrated, not raw.** A bicycle front "triangle" is really a
  quadrilateral, so every normal frame has open bays and stands up because the
  joints are welded rather than pinned. Projecting tube ends are stripped
  first, and the finding is informational except on load-carrying archetypes.
  The useful signal is how the count *changes* as bracing is added or removed.

- **Screens must not import anything that touches Skia.** On the web, Skia is
  CanvasKit-wasm and the binding does not exist until `LoadSkiaWeb` has run;
  an eager import from a screen captures it as `undefined` and the canvas dies
  with "Cannot read properties of undefined (reading 'Matrix')". Only the
  lazily-loaded `SketchCanvas` may import it. That is why the camera hook
  lives in `useCamera.ts`, the overlay is passed as data (`overlayData.ts`),
  and `exportImage.ts` imports Skia `type`-only.
- **Storage is platform-split.** `fileStore.ts` uses expo-file-system on
  device; `fileStore.web.ts` uses localStorage, because the web build of
  expo-file-system has no synchronous read or write and the native path would
  silently save nothing. Saves are synchronous so the background flush can
  finish before iOS suspends the process.

Code copied from ThistleCAD is listed in [VENDORED.md](VENDORED.md). It was
copied rather than imported for reasons documented there; do not re-sync it
blindly.
