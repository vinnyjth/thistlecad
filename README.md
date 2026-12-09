# 🌿 ThistleCAD

Parametric CAD for bicycle frame builders — a browser-based take on
BikeCAD / rattleCAD. Design a frame from fit numbers, tune every tube's
diameter and placement, and export miter templates for the workshop.

```
npm install
npm run dev      # → http://localhost:5173
npm test         # vitest: geometry, miter math, STL, import parser, undo
npm run build    # production bundle in dist/
```

## Features

- **Parametric frame model** — stack/reach-driven front end, head/seat tube
  angles, chainstay length, BB drop, fork axle-to-crown & offset, wheel sizes
  (700c/650b/26"/24"/20") and tire widths. Derived readouts: wheelbase, front
  center, trail, effective top tube, standover, attitude. The whole bike is
  drawn **level**: rotated about the BB so both tires sit on the ground line
  (works with unequal wheels; the residual tilt is shown as *attitude*).
- **2D-first, 3D-capable** — Side (drafting) and Rear orthographic views,
  plus a full **3D view** (three.js): mitered-looking tube joins, tapered
  stays on both sides, tire tori, extruded dropout plates, orbitable camera,
  and clearance pinch markers colored by severity. The rear view keeps its
  measured clearance callouts.
- **Stay library** — one-click Columbus and Reynolds stock presets
  (Zona 22.2/fatbike/Life chainstays, Zona 16/19 + CX/29er S-bend seatstays,
  Reynolds 725 single/double-taper and double-bend, 853 S-bend chainstays)
  with real catalog diameters and walls; ovals are modeled at their nominal
  round OD.
- **True tire clearance** — the tire is modeled as a torus and the minimum
  gap to each stay and the seat tube is computed in 3D (not eyeballed),
  color-coded green/amber/red in the status bar and views.
- **Configurable tube placement** — every tube has an adjustable diameter,
  wall thickness, and endpoint offsets: top tube position along the head tube
  and seat tube (slope emerges naturally), down tube position on the head tube
  and aim at the BB, seatstay attachment height and lateral offset, chainstay
  offset at the BB shell.
- **Shapeable stays** — chainstays and seatstays are tapered 3D polylines:
  Ø at the dropout, Ø at the frame, and any number of bend (via) points with
  vertical and lateral offsets. Custom profiles paste in as JSON
  (`{"startDiameter":16,"endDiameter":22.2,"via":[{"t":0.55,"vertical":0,"lateral":12}]}`).
  Stay miters use the true end-segment direction, so they stay
  compound-angle correct. (This same system is the planned foundation for
  yokes.)
- **Dropout library** — selectable parametric styles covering the standard
  framebuilding families (flat plate thru-axle, hooded, breezer, track ends,
  road QR, sliding, rocker) plus a custom style that accepts an imported
  outline polygon (JSON, mm around the axle). Each style sets the chainstay
  and seatstay landing points relative to the axle — fully adjustable — and
  those feed the real stay geometry and miters.
- **BikeCAD dropout library** — 168 manufacturer dropouts (Paragon, Allotec,
  BFS, Breadwinner, Tange, UDH plates, sliders, rockers, track ends…),
  searchable with thumbnails. Each sets the stay socket points from the real
  part and is drawn aligned to the chainstay in the side and 3D views. The
  chosen outline is copied into the design, so saved files don't depend on
  the catalog, which loads on demand.
- **Quick start** — road / gravel / MTB hardtail / track presets, all
  dimensions editable afterwards.
- **BikeInsights import** — copy the geometry table from any
  [bikeinsights.com](https://bikeinsights.com) bike page and paste it in
  (raw JSON works too). Tolerant field matching with a preview before apply;
  derived values (wheelbase, ETT…) are recognized and skipped.
- **Color customization** — per-tube paint, fork, stays, and canvas
  background; one-click front-triangle paint.
- **Save / load** — `.thistle.json` files, plus automatic localStorage
  autosave; ⌘S / ⌘O shortcuts.
- **Undo / redo** — ⌘Z / ⇧⌘Z, with slider drags coalesced into single steps.
- **Miter templates** for all seven joints (TT→HT, TT→ST, DT→HT, DT→BB,
  ST→BB, SS→ST, CS→BB):
  - **Paper** — printed at exactly 1:1 (mm-true SVG) with a 100 mm
    calibration bar, datum edge, and quarter-circumference guides. Wrap
    around the tube and cut.
  - **STL** — a *mitered tube end* (reference model) and a *saddle guide*
    (printable sleeve that slips over the tube, its end following the cope
    curve) per joint.

## How it's built

| Layer | What |
|---|---|
| `src/core/solve.ts` | Pure parametric solver: params → leveled 3D frame skeleton, stay polylines, clearances, derived measurements |
| `src/core/miter.ts` | General cylinder–cylinder coping (quadratic per circumference angle; handles skew/compound joints, tangent grazes, overhang fallback) |
| `src/core/clearance.ts` | Point/segment ↔ tire-torus distance |
| `src/core/dropouts.ts` | Dropout style metadata + custom outline parsing |
| `src/core/bikecadDropouts.ts`, `src/data/` | BikeCAD dropout catalog (lazy-loaded) + SVG path → polygon conversion (`svgPath.ts`) |
| `src/core/stl.ts` | Binary STL mesh generation, no 3D library |
| `src/core/bikeinsights.ts` | Paste-import parser |
| `src/state/store.ts` | zustand store: history stacks, coalescing, autosave, file I/O |
| `src/ui/` | React: Side/Top/Rear SVG views (pan/zoom/dimensions), scrubbable inputs, stay & dropout editors, miter view, print sheets |

Coordinates: BB center at origin, X forward, Y up, Z to the drive side, mm.

## Notes

- Templates assume straight, round tubes. Ovalized/tapered sections and
  dropout-end cuts are out of scope for now.
- An ⚠ *overhang* badge on a joint means part of the tube's circumference
  misses its target (e.g. a seatstay wrapping past the seat tube side) — the
  curve falls back to closest approach there; check the fit before cutting.
- When printing, use 100% / "actual size" and verify the calibration bar.

## Credits

The dropout library in `src/data/bikecad-dropouts.json` comes from
[BikeCAD](https://www.bikecad.ca) by Brent Curry, used with permission. It is
built from [dropout-library](https://github.com/vinnyjth/dropout-library) by
`node scripts/build-bikecad-dropouts.mjs <dropout-library checkout>`.
