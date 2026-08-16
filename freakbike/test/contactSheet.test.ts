/**
 * A contact sheet of the whole parts library at default parameters.
 *
 * The registry invariant tests prove every part builds *valid* geometry. They
 * cannot tell you whether it builds geometry that looks like the thing it
 * claims to be — a fork with its blade on backwards passes every numeric
 * check. This renders the lot onto one page so that is obvious at a glance.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asPartId, DEFAULT_CANVAS, type PartInstance, type Sketch } from '../src/model/doc';
import { buildScene } from '../src/model/scene';
import { sceneToSvg } from '../src/model/sceneToSvg';
import { allParts } from '../src/parts/registry';
import { defaultParams } from '../src/parts/types';
import { renderScenePng } from './canvaskit';

const OUT = resolve(import.meta.dirname, 'out');
const COLS = 6;
const CELL = 900; // mm

function contactSheet(): Sketch {
  const parts: PartInstance[] = allParts().map((def, i) => {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    // Normalise each cell. At true relative scale a 275mm saddle next to a
    // 1321mm penny-farthing wheel is an unreadable speck, which tells you
    // nothing about whether the saddle is drawn correctly.
    const b = def.build(defaultParams(def)).bounds;
    const extent = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1);
    // Clamped: a part whose side-view profile is genuinely tiny (a flat bar
    // points away from the viewer) must not be magnified until its grip fills
    // the cell and looks like a bug.
    const scale = Math.min(3, (CELL * 0.72) / extent);
    // Centre the part in its cell rather than hanging it off its origin,
    // which for a fork is the crown and for a wheel is the hub.
    const cx = ((b.minX + b.maxX) / 2) * scale;
    const cy = ((b.minY + b.maxY) / 2) * scale;
    return {
      id: asPartId(`p${i}`),
      def: def.id,
      bindings: [],
      p: { x: col * CELL - cx, y: -row * CELL - cy },
      rotation: 0,
      scale,
      params: defaultParams(def),
      layer: 0,
    };
  });

  return {
    schema: 1,
    id: 'contact-sheet',
    name: 'Parts library',
    archetype: 'blank',
    nodes: {},
    tubes: [],
    parts,
    welds: [],
    drive: [],
    datum: 'bb' as Sketch['datum'],
    units: 'mm',
    canvas: { ...DEFAULT_CANVAS, showGround: false },
    createdAt: 0,
    updatedAt: 0,
  };
}

describe('parts contact sheet', () => {
  it('renders every part in the library', async () => {
    const doc = contactSheet();
    const scene = buildScene(doc, { noLevel: true });
    expect(doc.parts.length).toBeGreaterThanOrEqual(25);

    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, 'parts.svg'), sceneToSvg(scene, { background: '#12161c', width: 1600 }), 'utf8');
    writeFileSync(resolve(OUT, 'parts.png'), await renderScenePng(scene, { width: 1600 }));

    // Every part contributed something visible.
    expect(scene.body.length).toBeGreaterThan(doc.parts.length);
  }, 60_000);

  it('gives every part a non-degenerate footprint', () => {
    // A part that builds to a single point would pass the numeric invariants
    // and render as nothing at all.
    for (const def of allParts()) {
      const b = def.build(defaultParams(def)).bounds;
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      expect(Math.max(w, h), `${def.id} is invisibly small`).toBeGreaterThan(20);
    }
  });
});
