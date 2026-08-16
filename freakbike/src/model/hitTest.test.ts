import { describe, expect, it } from 'vitest';
import { asNodeId, emptySketch, type Sketch } from './doc';
import { addNode, addPart, addTube } from './docOps';
import { hitTest } from './hitTest';
import { solvePlacements } from './placement';
import { tallbikeTemplate } from './templates/tallbike';

function fixture(): Sketch {
  let s = emptySketch('h');
  const a = addNode(s, { x: 400, y: 0 }, { id: asNodeId('a'), radius: 20 });
  s = a.sketch;
  s = addTube(s, [s.datum, a.id]).sketch;
  return s;
}

const opts = (s: Sketch, tol = 30) => ({ placements: solvePlacements(s), tol });

describe('hitTest', () => {
  it('finds a node', () => {
    const s = fixture();
    const h = hitTest(s, { x: 405, y: 5 }, opts(s));
    expect(h.kind).toBe('node');
    if (h.kind === 'node') expect(h.id).toBe('a');
  });

  it('prefers a node over the tube it sits on', () => {
    // Otherwise the endpoints of every tube become ungrabbable.
    const s = fixture();
    const h = hitTest(s, { x: 400, y: 0 }, opts(s));
    expect(h.kind).toBe('node');
  });

  it('finds a tube between its nodes, with the segment and parameter', () => {
    const s = fixture();
    const h = hitTest(s, { x: 200, y: 8 }, opts(s));
    expect(h.kind).toBe('tube');
    if (h.kind === 'tube') {
      expect(h.segment).toBe(0);
      expect(h.t).toBeCloseTo(0.5, 1);
    }
  });

  it('counts a touch inside a fat tube as a hit', () => {
    const s = fixture();
    // 15mm off the axis of a 20mm-radius tube: inside it.
    const h = hitTest(s, { x: 200, y: 15 }, { ...opts(s), tol: 2 });
    expect(h.kind).toBe('tube');
  });

  it('misses cleanly in open space', () => {
    const s = fixture();
    expect(hitTest(s, { x: 5000, y: 5000 }, opts(s)).kind).toBe('none');
  });

  it('finds a part when nothing sharper is under the touch', () => {
    let s = emptySketch('p');
    s = addPart(s, 'wheel.spoked', { x: 0, y: 0 }, {
      params: { bsd: 559, tireWidth: 50, spokes: 36 },
    }).sketch;
    const h = hitTest(s, { x: 100, y: 100 }, opts(s));
    expect(h.kind).toBe('part');
  });

  it('prefers a tube over a part behind it', () => {
    // A stay crossing a wheel has to stay grabbable.
    let s = fixture();
    s = addPart(s, 'wheel.spoked', { x: 200, y: 0 }, {
      params: { bsd: 559, tireWidth: 50, spokes: 36 },
    }).sketch;
    const h = hitTest(s, { x: 200, y: 5 }, opts(s));
    expect(h.kind).toBe('tube');
  });

  it('skips locked and hidden geometry', () => {
    let s = fixture();
    s = { ...s, tubes: s.tubes.map((t) => ({ ...t, locked: true })) };
    expect(hitTest(s, { x: 200, y: 8 }, opts(s)).kind).toBe('none');
  });

  it('works on the tall bike in drawing space', () => {
    // The BB is the datum at world (0,0), which is (0,0) in drawing space too.
    const doc = tallbikeTemplate();
    const h = hitTest(doc, { x: 0, y: 0 }, opts(doc, 25));
    expect(h.kind).toBe('node');
    if (h.kind === 'node') expect(h.id).toBe('bb');
  });

  it('finds the saddle clamp node, high up and negative in Y', () => {
    const doc = tallbikeTemplate();
    const st = doc.nodes['stTopU']!;
    const h = hitTest(doc, { x: st.p.x, y: -st.p.y }, opts(doc, 25));
    expect(h.kind).toBe('node');
    if (h.kind === 'node') expect(h.id).toBe('stTopU');
  });
});
