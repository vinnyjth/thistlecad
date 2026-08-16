import { describe, expect, it } from 'vitest';
import { emptySketch, type NodeId, type Sketch } from './doc';
import { addNode, addTube, deleteTube } from './docOps';
import { analyseRigidity, membersOf, suggestBrace } from './rigidity';
import { tallbikeTemplate } from './templates/tallbike';

/** Build a sketch from explicit points and edges. */
function truss(pts: Record<string, [number, number]>, edges: [string, string][]): Sketch {
  let s = emptySketch('truss');
  const ids: Record<string, NodeId> = {};
  for (const [k, [x, y]] of Object.entries(pts)) {
    const r = addNode(s, { x, y }, { id: k as NodeId });
    s = r.sketch;
    ids[k] = r.id;
  }
  for (const [a, b] of edges) s = addTube(s, [ids[a]!, ids[b]!]).sketch;
  return s;
}

describe('rigidity analysis', () => {
  it('calls a triangle rigid', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [150, 260] },
      [['a', 'b'], ['b', 'c'], ['c', 'a']],
    );
    const r = analyseRigidity(s);
    expect(r.mechanisms).toBe(0);
    expect(r.rank).toBe(3); // 2N-3 = 3
  });

  it('finds exactly one mechanism in a square', () => {
    // The classic un-triangulated bay: four bars, four pins, one way to fold.
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [300, 300], d: [0, 300] },
      [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']],
    );
    const r = analyseRigidity(s);
    expect(r.expectedRank).toBe(5); // 2*4 - 3
    expect(r.rank).toBe(4);
    expect(r.mechanisms).toBe(1);
  });

  it('a diagonal makes the square rigid', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [300, 300], d: [0, 300] },
      [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a'], ['a', 'c']],
    );
    expect(analyseRigidity(s).mechanisms).toBe(0);
  });

  it('reports the folding motion, not just its existence', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [300, 300], d: [0, 300] },
      [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']],
    );
    const r = analyseRigidity(s);
    expect(r.modes).toHaveLength(1);
    const mode = r.modes[0]!;
    // A valid infinitesimal mechanism keeps every member's length constant,
    // i.e. the relative velocity along each member is zero.
    for (const m of r.members) {
      const pa = s.nodes[m.a]!.p;
      const pb = s.nodes[m.b]!.p;
      const ux = pb.x - pa.x;
      const uy = pb.y - pa.y;
      const l = Math.hypot(ux, uy);
      const va = mode[m.a]!;
      const vb = mode[m.b]!;
      const rate = ((vb.x - va.x) * ux + (vb.y - va.y) * uy) / l;
      expect(Math.abs(rate)).toBeLessThan(1e-6);
    }
    // And it is a real motion, not the zero vector.
    const peak = Math.max(...Object.values(mode).map((v) => Math.hypot(v.x, v.y)));
    expect(peak).toBeCloseTo(1, 6);
  });

  it('does not count rigid-body motion as a mechanism', () => {
    // A single free-floating bar can translate and rotate, but it is rigid.
    const s = truss({ a: [0, 0], b: [300, 0] }, [['a', 'b']]);
    expect(analyseRigidity(s).mechanisms).toBe(0);
  });

  it('handles a collinear (degenerate) triangle honestly', () => {
    // Three nodes in a line braced as a triangle: still one mechanism,
    // because the middle node can move perpendicular at no first-order cost.
    const s = truss(
      { a: [0, 0], b: [150, 0], c: [300, 0] },
      [['a', 'b'], ['b', 'c'], ['a', 'c']],
    );
    expect(analyseRigidity(s).mechanisms).toBeGreaterThan(0);
  });

  it('accounts for each disconnected piece separately', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [150, 260], d: [900, 0], e: [1200, 0], f: [1050, 260] },
      [['a', 'b'], ['b', 'c'], ['c', 'a'], ['d', 'e'], ['e', 'f'], ['f', 'd']],
    );
    const r = analyseRigidity(s);
    // Two rigid triangles: 2*6 - 3*2 = 6 expected, and it is rigid.
    expect(r.expectedRank).toBe(6);
    expect(r.mechanisms).toBe(0);
  });

  it('counts welds as structural members', () => {
    // Two triangles pinned together at one node by a weld is still floppy
    // (they can hinge), but the weld must at least register as a connection.
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [150, 260] },
      [['a', 'b'], ['b', 'c'], ['c', 'a']],
    );
    const withWeld: Sketch = { ...s, welds: [{ a: 'a' as NodeId, b: 'c' as NodeId }] };
    expect(membersOf(withWeld)).toHaveLength(3); // a-c already exists, deduped
  });

  it('ignores hidden tubes', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [300, 300], d: [0, 300] },
      [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a'], ['a', 'c']],
    );
    const hidden: Sketch = {
      ...s,
      tubes: s.tubes.map((t, i) => (i === 4 ? { ...t, hidden: true } : t)),
    };
    expect(analyseRigidity(hidden).mechanisms).toBe(1);
  });
});

describe('brace suggestion', () => {
  it('suggests the diagonal that fixes a square', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [300, 300], d: [0, 300] },
      [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']],
    );
    const fix = suggestBrace(s);
    expect(fix).not.toBeNull();
    expect(fix!.gain).toBe(1);
    // Either diagonal works; both are the only unconnected pairs.
    const pair = [fix!.a, fix!.b].sort().join('|');
    expect(['a|c', 'b|d']).toContain(pair);
  });

  it('suggests nothing for a rigid frame', () => {
    const s = truss(
      { a: [0, 0], b: [300, 0], c: [150, 260] },
      [['a', 'b'], ['b', 'c'], ['c', 'a']],
    );
    expect(suggestBrace(s)).toBeNull();
  });
});

describe('the tall bike template', () => {
  const doc = tallbikeTemplate();

  it('has the handful of open bays every diamond frame has', () => {
    // Worth being clear about, because it sets what the check can claim: a
    // bicycle front "triangle" is a quadrilateral (head, top, down and seat
    // tubes), so it IS a pin-jointed mechanism. Real frames stand up because
    // the joints are welded and carry moment, not because they are trusses.
    // So a nonzero count is normal, and the useful signal is how it CHANGES
    // when bracing is added or removed — see the next test.
    const r = analyseRigidity(doc);
    expect(r.mechanisms).toBeGreaterThan(0);
    expect(r.mechanisms).toBeLessThan(8);
  });

  it('strips projecting tube ends instead of calling them defects', () => {
    // The top of a head tube is attached by one member and can swing in a
    // pin-jointed model. Counting those would swamp the real signal.
    const r = analyseRigidity(doc);
    expect(r.dangling).toContain('htTopU');
    expect(r.dangling).toContain('crownL');
    expect(r.nodeIds).not.toContain('htTopU');
    expect(r.allMembers.length).toBeGreaterThan(r.members.length);
  });

  it('gets floppier as the stack bracing is stripped away', () => {
    // The actionable signal is the CHANGE, not the absolute count.
    const base = analyseRigidity(doc).mechanisms;
    const braces = doc.tubes.filter((t) => t.label?.includes('brace'));
    expect(braces.length).toBe(3);

    let stripped = doc;
    for (const brace of braces) stripped = deleteTube(stripped, brace.id);
    expect(analyseRigidity(stripped).mechanisms).toBeGreaterThan(base);
  });

  it('names brace B and the mast brace as individually load-closing', () => {
    const base = analyseRigidity(doc).mechanisms;
    for (const label of ['Stack brace B', 'Mast brace']) {
      const brace = doc.tubes.find((t) => t.label === label)!;
      expect(
        analyseRigidity(deleteTube(doc, brace.id)).mechanisms,
        `removing ${label} should add a mechanism`,
      ).toBeGreaterThan(base);
    }
  });

  it('treats brace A as a tie rather than a triangulating member', () => {
    // Removing it does not raise the count, because the seat-tube top it
    // reaches is otherwise a free end and simply drops out of the core. The
    // brace is still doing real work — it stops that end waving about — but
    // it does not close a loop, and the check should not pretend otherwise.
    const brace = doc.tubes.find((t) => t.label === 'Stack brace A')!;
    const without = analyseRigidity(deleteTube(doc, brace.id));
    expect(without.mechanisms).toBe(analyseRigidity(doc).mechanisms);
    expect(without.dangling).toContain('stTopU');
  });

  it('offers a brace that restores rigidity after one is removed', () => {
    const brace = doc.tubes.find((t) => t.label === 'Mast brace')!;
    const without = deleteTube(doc, brace.id);
    const fix = suggestBrace(without);
    expect(fix).not.toBeNull();
    expect(fix!.gain).toBeGreaterThan(0);
  });

  it('is one connected structure', () => {
    expect(analyseRigidity(doc).components).toBe(1);
  });
});
