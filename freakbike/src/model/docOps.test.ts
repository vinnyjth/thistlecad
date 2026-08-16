import { describe, expect, it } from 'vitest';
import { asNodeId, emptySketch, type Sketch } from './doc';
import {
  addNode,
  addPart,
  addTube,
  addWeld,
  bindPart,
  deleteNode,
  deletePart,
  extendTube,
  moveNode,
  setDatum,
  setNodeRadius,
  setTubeRadiusAt,
  splitTubeAt,
} from './docOps';
import { applyWelds, connectedComponents, pruneWelds, weldGroups } from './weld';

/** A minimal frame: bb -> a -> b, plus a loose node. */
function fixture() {
  let s: Sketch = emptySketch('test');
  const a = addNode(s, { x: 400, y: 500 }, { radius: 18 });
  s = a.sketch;
  const b = addNode(s, { x: 450, y: 350 }, { radius: 18 });
  s = b.sketch;
  const loose = addNode(s, { x: -300, y: -100 });
  s = loose.sketch;
  const t = addTube(s, [asNodeId('bb'), a.id, b.id]);
  s = t.sketch;
  return { s, a: a.id, b: b.id, loose: loose.id, tube: t.id };
}

describe('structural sharing', () => {
  it('shares tubes and parts across a node move', () => {
    const { s, a } = fixture();
    const next = moveNode(s, a, { x: 401, y: 500 });
    expect(next).not.toBe(s);
    expect(next.nodes).not.toBe(s.nodes);
    // The expensive collections must be the SAME references. 200 undo
    // snapshots of an 80KB doc is 16MB if this ever regresses to a deep clone.
    expect(next.tubes).toBe(s.tubes);
    expect(next.parts).toBe(s.parts);
    expect(next.welds).toBe(s.welds);
    // Untouched nodes are shared too.
    expect(next.nodes['bb']).toBe(s.nodes['bb']);
  });

  it('shares nodes across a tube edit', () => {
    const { s, tube } = fixture();
    const next = setTubeRadiusAt(s, tube, 1, 30);
    expect(next.nodes).toBe(s.nodes);
    expect(next.tubes).not.toBe(s.tubes);
  });

  it('returns the identical object for a no-op', () => {
    const { s, a } = fixture();
    expect(moveNode(s, a, { x: 400, y: 500 })).toBe(s);
    expect(setNodeRadius(s, a, 18)).toBe(s);
    expect(moveNode(s, asNodeId('nope'), { x: 0, y: 0 })).toBe(s);
  });
});

describe('node deletion repairs the graph', () => {
  it('drops the vertex from a tube but keeps the tube', () => {
    const { s, a, tube } = fixture();
    const next = deleteNode(s, a);
    expect(next.nodes[a]).toBeUndefined();
    const t = next.tubes.find((x) => x.id === tube)!;
    expect(t.path).toHaveLength(2);
    expect(t.path).not.toContain(a);
  });

  it('removes a tube that would fall below two vertices', () => {
    let { s } = fixture();
    const p = addNode(s, { x: 10, y: 10 });
    s = p.sketch;
    const q = addNode(s, { x: 20, y: 20 });
    s = q.sketch;
    const t = addTube(s, [p.id, q.id]);
    s = t.sketch;
    const next = deleteNode(s, p.id);
    expect(next.tubes.find((x) => x.id === t.id)).toBeUndefined();
  });

  it('keeps radii aligned with the path when a vertex is removed', () => {
    const { s, a, tube } = fixture();
    const withRadii = setTubeRadiusAt(setTubeRadiusAt(s, tube, 0, 25), tube, 2, 12);
    const next = deleteNode(withRadii, a);
    const t = next.tubes.find((x) => x.id === tube)!;
    expect(t.radii).toHaveLength(t.path.length);
    expect(t.radii![0]).toBe(25);
    expect(t.radii![1]).toBe(12);
  });

  it('unbinds a part but does not delete it', () => {
    const { s, a } = fixture();
    const withPart = addPart(s, 'fork.rigid', { x: 0, y: 0 });
    const bound = bindPart(withPart.sketch, withPart.id, {
      mount: 'steerer',
      to: { kind: 'node', id: a },
    });
    const next = deleteNode(bound, a);
    const part = next.parts.find((p) => p.id === withPart.id);
    expect(part).toBeDefined();
    expect(part!.bindings).toHaveLength(0);
  });

  it('refuses to delete the datum', () => {
    const { s } = fixture();
    expect(deleteNode(s, s.datum)).toBe(s);
  });
});

describe('tube editing', () => {
  it('splitTubeAt inserts a bend at the midpoint of a segment', () => {
    const { s, tube } = fixture();
    const res = splitTubeAt(s, tube, 0, 0.5);
    expect(res.id).not.toBeNull();
    const t = res.sketch.tubes.find((x) => x.id === tube)!;
    expect(t.path).toHaveLength(4);
    const inserted = res.sketch.nodes[res.id!]!;
    expect(inserted.p.x).toBeCloseTo(200);
    expect(inserted.p.y).toBeCloseTo(250);
  });

  it('splitTubeAt interpolates the radius', () => {
    const { s, tube } = fixture();
    // bb radius 20, a radius 18 -> midpoint 19
    const res = splitTubeAt(s, tube, 0, 0.5);
    expect(res.sketch.nodes[res.id!]!.radius).toBeCloseTo(19);
  });

  it('rejects an out-of-range segment index', () => {
    const { s, tube } = fixture();
    expect(splitTubeAt(s, tube, 9).id).toBeNull();
  });

  it('extendTube appends and keeps radii aligned', () => {
    const { s, tube, loose } = fixture();
    const withRadii = setTubeRadiusAt(s, tube, 0, 25);
    const next = extendTube(withRadii, tube, loose);
    const t = next.tubes.find((x) => x.id === tube)!;
    expect(t.path).toHaveLength(4);
    expect(t.radii).toHaveLength(4);
    expect(t.radii![3]).toBeNull();
  });

  it('addTube rejects a dangling node reference', () => {
    const { s } = fixture();
    expect(() => addTube(s, [asNodeId('bb'), asNodeId('ghost')])).toThrow(/unknown node/);
  });
});

describe('parts', () => {
  it('bindPart replaces rather than duplicates a mount binding', () => {
    const { s, a, b } = fixture();
    const p = addPart(s, 'fork.rigid', { x: 0, y: 0 });
    let next = bindPart(p.sketch, p.id, { mount: 'steerer', to: { kind: 'node', id: a } });
    next = bindPart(next, p.id, { mount: 'steerer', to: { kind: 'node', id: b } });
    const part = next.parts.find((x) => x.id === p.id)!;
    expect(part.bindings).toHaveLength(1);
    expect(part.bindings[0]!.to).toEqual({ kind: 'node', id: b });
  });

  it('deleting a part releases anything bound to it', () => {
    const { s } = fixture();
    const fork = addPart(s, 'fork.rigid', { x: 0, y: 0 });
    const wheel = addPart(fork.sketch, 'wheel.spoked', { x: 0, y: 0 });
    const bound = bindPart(wheel.sketch, wheel.id, {
      mount: 'axle',
      to: { kind: 'part', id: fork.id, mount: 'tip' },
    });
    const next = deletePart(bound, fork.id);
    const w = next.parts.find((p) => p.id === wheel.id)!;
    expect(w.bindings).toHaveLength(0);
  });
});

describe('welds', () => {
  it('moves welded nodes onto the representative', () => {
    const { s, a, loose } = fixture();
    const welded = addWeld(s, a, loose);
    const applied = applyWelds(welded);
    expect(applied.nodes[loose]!.p).toEqual(applied.nodes[a]!.p);
  });

  it('a weld survives dragging one of its nodes', () => {
    const { s, a, loose } = fixture();
    let doc = applyWelds(addWeld(s, a, loose));
    doc = applyWelds(moveNode(doc, a, { x: 999, y: -111 }));
    // The whole point: the joint moved, it did not come apart.
    expect(doc.nodes[loose]!.p).toEqual({ x: 999, y: -111 });
  });

  it('picks a stable representative regardless of weld order', () => {
    const { s, a, b, loose } = fixture();
    const one = weldGroups(addWeld(addWeld(s, a, b), b, loose));
    const two = weldGroups(addWeld(addWeld(s, loose, b), b, a));
    expect(one.rep[a]).toBe(two.rep[a]);
    expect(one.rep[loose]).toBe(two.rep[loose]);
  });

  it('prefers a pinned node as the representative', () => {
    const { s, a } = fixture();
    // 'bb' is pinned by emptySketch.
    const g = weldGroups(addWeld(s, a, asNodeId('bb')));
    expect(g.rep[a]).toBe('bb');
  });

  it('prunes welds pointing at deleted nodes', () => {
    const { s, a, loose } = fixture();
    const welded = addWeld(s, a, loose);
    const next = deleteNode(welded, loose);
    expect(next.welds).toHaveLength(0);
  });

  it('de-duplicates an unordered pair', () => {
    const { s, a, loose } = fixture();
    const doubled = { ...s, welds: [{ a, b: loose }, { a: loose, b: a }] };
    expect(pruneWelds(doubled).welds).toHaveLength(1);
  });

  it('treats a weld as connectivity, joining two stacked frames', () => {
    let { s, loose } = fixture();
    const far = addNode(s, { x: -600, y: -400 });
    s = far.sketch;
    const t2 = addTube(s, [loose, far.id]);
    s = t2.sketch;
    expect(connectedComponents(s)).toHaveLength(2);
    // Weld the two sub-frames together and they become one structure.
    expect(connectedComponents(addWeld(s, asNodeId('bb'), loose))).toHaveLength(1);
  });

  it('applyWelds is a no-op when there are none', () => {
    const { s } = fixture();
    expect(applyWelds(s)).toBe(s);
  });
});

describe('setDatum', () => {
  it('re-roots the sketch so the chosen node is the origin', () => {
    const { s, a } = fixture();
    const next = setDatum(s, a);
    expect(next.nodes[a]!.p).toEqual({ x: 0, y: 0 });
    // Everything else shifted by the same vector.
    expect(next.nodes['bb']!.p).toEqual({ x: -400, y: -500 });
    expect(next.datum).toBe(a);
  });

  it('translates parts along with the nodes', () => {
    const { s, a } = fixture();
    const withPart = addPart(s, 'saddle.road', { x: 100, y: 700 });
    const next = setDatum(withPart.sketch, a);
    expect(next.parts[0]!.p).toEqual({ x: -300, y: 200 });
  });
});
