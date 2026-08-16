# Vendored code

Freakbike copies a small amount of pure TypeScript from its sibling app,
ThistleCAD, which lives in the repo root (`../src`). The copies are deliberate:
they are **forks, not mirrors**, and they will diverge.

## Why copy instead of import across the tree

Importing `../src/core/*` would require making the repo root a Metro
`watchFolder`, which in turn lets Metro resolve out of the root `node_modules`.
That directory holds a *web* React (plus `react-dom`, `three`, `vite`). Two
React instances in one bundle surface on device as "Invalid hook call" and are
very hard to diagnose over a phone. `metro.config.js` sets
`disableHierarchicalLookup: true` specifically to make that impossible.

Three further reasons:

1. The snap functions need `'worklet'` directives added so they can run on the
   Reanimated UI thread. The original files must not be edited.
2. The two tsconfigs disagree — the root compiles with `lib: ["DOM"]` and
   `verbatimModuleSyntax`; this app compiles against `expo/tsconfig.base`.
3. The products' snap semantics diverge immediately: Freakbike needs
   distance-scaled tolerance, 15° angle detents, and typed mount sockets, none
   of which belong in a parametric framebuilding CAD.

## What was copied, from where

All copies are from commit `9d6ac27` ("First stab at bike cad").

| Here | Origin | Divergence |
|---|---|---|
| `src/model/snap.ts` | `src/core/snap.ts` — `snapTo`, `orthoAdjust`, `lockAxesFor` | `'worklet'` directives; widened `SnapKind`; distance-scaled ortho tolerance; `intersectRaySeg` factored out; `buildSnapModel` dropped entirely (it consumed a `FrameSolution`, which does not exist here) |
| `src/model/snap.test.ts` | `src/core/snap.test.ts` | Adapted to the widened `SnapKind` and the new tolerance model |
| `src/model/tapered.ts` | `src/ui/viewUtils.ts` — `taperedPath` | Verbatim |
| `src/model/level.ts` | `src/core/solve.ts:43-54` | Extracted from the solver; generalised to N ground contacts |
| `src/parts/wheels.ts` | `src/core/defaults.ts:162` — `WHEEL_SIZES` | Seeded, then extended with alt-bike sizes and non-ETRTO wheels |

Each copied file carries a header comment naming its origin.

## Rule

**Do not re-sync blindly.** If a bug is fixed upstream, port the fix by hand and
check it against this app's tests. The copies have their own test suite for
exactly this reason.

## What was deliberately NOT copied

`solve.ts` (the parametric solver — this app has no solver), `miter.ts`,
`stl.ts`, `clearance.ts` (formula referenced, reimplemented for 2D),
`dropouts.ts`, `stayLibrary.ts`, `bikeinsights.ts`, every React/SVG/three.js
component, `usePanZoom` (built on `DOMPoint`/`getScreenCTM`), and all browser
file I/O.
