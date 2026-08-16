import { describe, expect, it } from 'vitest';
import { asNodeId, emptySketch, type Sketch } from './doc';
import { addNode, addTube } from './docOps';
import { solvePlacements } from './placement';
import { buildSnapIndex, headingsAt, nearestPoint } from './snapIndex';
import { angleSnap, lengthSnap, lengthStepFor, resolveTouch, snapLabel } from './snapTouch';
import { tallbikeTemplate } from './templates/tallbike';

/** bb at origin, one node up-right, joined by a tube. Drawing space flips Y,
 *  so a node at world (300, 200) sits at (300, -200). */
function fixture(): { s: Sketch; index: ReturnType<typeof buildSnapIndex> } {
  let s = emptySketch('t');
  const a = addNode(s, { x: 300, y: 200 }, { id: asNodeId('a'), radius: 15 });
  s = a.sketch;
  const b = addNode(s, { x: 600, y: 0 }, { id: asNodeId('b'), radius: 15 });
  s = b.sketch;
  s = addTube(s, [s.datum, a.id]).sketch;
  s = addTube(s, [a.id, b.id]).sketch;
  const index = buildSnapIndex(s, { placements: solvePlacements(s), includeEdges: true });
  return { s, index };
}

describe('buildSnapIndex', () => {
  const { index } = fixture();

  it('flips Y into drawing space so snapping agrees with what is drawn', () => {
    // A node 200mm UP in world space must be at NEGATIVE y here, or the
    // indicator lands somewhere other than the geometry it claims to be on.
    const node = index.points.find((p) => p.ref === 'node:a')!;
    expect(node.x).toBe(300);
    expect(node.y).toBe(-200);
  });

  it('offers nodes, midpoints and axis segments', () => {
    expect(index.points.some((p) => p.kind === 'node')).toBe(true);
    expect(index.points.some((p) => p.kind === 'mid')).toBe(true);
    expect(index.segments.some((s) => s.kind === 'axis')).toBe(true);
  });

  it('includes silhouette edges only when asked', () => {
    const { s } = fixture();
    const without = buildSnapIndex(s, { placements: solvePlacements(s) });
    expect(without.segments.some((x) => x.kind === 'edge')).toBe(false);
    expect(index.segments.some((x) => x.kind === 'edge')).toBe(true);
  });

  it('can exclude the node being dragged, so it cannot snap to itself', () => {
    const { s } = fixture();
    const idx = buildSnapIndex(s, {
      placements: solvePlacements(s),
      exclude: new Set(['a']),
    });
    expect(idx.points.some((p) => p.ref === 'node:a')).toBe(false);
  });

  it('exposes part mounts as snap targets', () => {
    const doc = tallbikeTemplate();
    const idx = buildSnapIndex(doc, { placements: solvePlacements(doc) });
    const mounts = idx.points.filter((p) => p.kind === 'mount');
    expect(mounts.length).toBeGreaterThan(5);
    expect(mounts.some((m) => m.ref?.includes('pFork'))).toBe(true);
  });

  it('buckets every point for the grid lookup', () => {
    const total = Object.values(index.buckets).reduce((n, b) => n + b.length, 0);
    expect(total).toBe(index.points.length);
  });
});

describe('nearestPoint', () => {
  const { index } = fixture();

  it('finds a point through the spatial grid', () => {
    const hit = nearestPoint(index, { x: 304, y: -204 }, 20)!;
    expect(hit).not.toBeNull();
    expect(hit.point.ref).toBe('node:a');
  });

  it('returns null beyond the tolerance', () => {
    expect(nearestPoint(index, { x: 5000, y: 5000 }, 20)).toBeNull();
  });

  it('agrees with a brute-force scan', () => {
    // The grid is an optimisation; if it ever disagrees it is a bug.
    for (const probe of [
      { x: 0, y: 0 }, { x: 150, y: -100 }, { x: 610, y: 5 }, { x: -80, y: 40 },
    ]) {
      const tol = 60;
      const grid = nearestPoint(index, probe, tol);
      let bestD = tol;
      let best: string | undefined;
      for (const p of index.points) {
        const d = Math.hypot(p.x - probe.x, p.y - probe.y);
        if (d < bestD) {
          bestD = d;
          best = p.ref;
        }
      }
      expect(grid?.point.ref).toBe(best);
    }
  });
});

describe('angleSnap', () => {
  it('snaps to the nearest multiple of the step', () => {
    expect(angleSnap(44, 15, 10).deg).toBe(45);
    expect(angleSnap(44, 15, 10).locked).toBe(true);
  });

  it('leaves a heading alone outside the tolerance', () => {
    const r = angleSnap(37, 15, 5);
    expect(r.locked).toBe(false);
    expect(r.deg).toBe(37);
  });

  it('prefers a closer extra axis over the grid of detents', () => {
    // "Parallel to that tube" should beat "a multiple of 15 degrees".
    const r = angleSnap(44, 15, 10, [43]);
    expect(r.deg).toBe(43);
    expect(r.locked).toBe(true);
  });

  it('handles the wrap at +/-180', () => {
    expect(angleSnap(179, 15, 10).deg).toBe(180);
    expect(angleSnap(-179, 15, 10).deg).toBe(-180);
  });
});

describe('lengthSnap', () => {
  it('rounds within tolerance and leaves alone outside it', () => {
    expect(lengthSnap(103, 10, 5).mm).toBe(100);
    expect(lengthSnap(103, 10, 1).mm).toBe(103);
    expect(lengthSnap(103, 10, 1).locked).toBe(false);
  });

  it('picks a coarser ladder as you zoom out', () => {
    expect(lengthStepFor(2)).toBe(1);
    expect(lengthStepFor(0.8)).toBe(5);
    expect(lengthStepFor(0.3)).toBe(10);
    expect(lengthStepFor(0.05)).toBe(50);
  });
});

describe('resolveTouch', () => {
  const { index } = fixture();

  it('lets an explicit point win outright', () => {
    const r = resolveTouch(index, { x: 303, y: -203 }, { pxPerMm: 1 });
    expect(r.kind).toBe('node');
    expect(r.x).toBe(300);
    expect(r.y).toBe(-200);
  });

  it('prefers the point even when an angle lock is available', () => {
    // Explicit geometry beats an inferred constraint, always.
    const r = resolveTouch(index, { x: 302, y: -202 }, {
      pxPerMm: 1,
      anchor: { x: 0, y: 0 },
      stepDeg: 15,
    });
    expect(r.kind).toBe('node');
  });

  it('locks the heading to a detent in open space', () => {
    const r = resolveTouch(index, { x: 400, y: -398 }, {
      pxPerMm: 1,
      anchor: { x: 0, y: 0 },
      stepDeg: 15,
    });
    expect(r.lock).toBe('angle');
    expect(Math.round(r.angleDeg!)).toBe(-45);
    // Exactly on the 45 degree ray.
    expect(r.x).toBeCloseTo(-r.y, 6);
  });

  it('does not lock a heading well away from any detent', () => {
    const r = resolveTouch(index, { x: 900, y: -170 }, {
      pxPerMm: 2,
      anchor: { x: 0, y: 0 },
      stepDeg: 15,
      lengthSnap: false,
    });
    expect(r.lock).toBeUndefined();
    expect(r.kind).toBeNull();
  });

  it('widens the cone close to the anchor and narrows it far away', () => {
    // A heading of -7.5 degrees sits exactly between the 0 and -15 detents,
    // so whether it locks depends only on how wide the cone is.
    const rad = (-7.5 * Math.PI) / 180;
    const at = (d: number): { x: number; y: number } => ({
      x: Math.cos(rad) * d,
      y: Math.sin(rad) * d,
    });
    const opts = { pxPerMm: 1, anchor: { x: 0, y: 0 }, stepDeg: 15, lengthSnap: false };
    // 42mm out, 22pt of finger slop is a ~28 degree cone: it locks.
    expect(resolveTouch(index, at(42), opts).lock).toBe('angle');
    // 940mm out, the same slop is under 1.5 degrees: it stays free.
    expect(resolveTouch(index, at(940), opts).lock).toBeUndefined();
  });

  it('lands on a tube the locked ray crosses', () => {
    // Straight up from the origin at 90 degrees crosses nothing here, but
    // along -45 the ray passes through the a->b tube.
    const r = resolveTouch(index, { x: 296, y: -196 }, {
      pxPerMm: 0.5, anchor: { x: 0, y: 0 }, stepDeg: 15,
    });
    expect(r.x).toBeCloseTo(300, 0);
  });

  it('forces the lock when the user asks for it', () => {
    const r = resolveTouch(index, { x: 900, y: -170 }, {
      pxPerMm: 2, anchor: { x: 0, y: 0 }, stepDeg: 15, lockAngles: true,
    });
    expect(r.lock).toBe('angle');
  });

  it('falls back to the grid with no anchor', () => {
    const r = resolveTouch(index, { x: 1007, y: 993 }, { pxPerMm: 1, gridMm: 100 });
    expect(r.kind).toBe('grid');
    expect(r.x).toBe(1000);
    expect(r.y).toBe(1000);
  });

  it('returns the raw point when snapping is off', () => {
    const r = resolveTouch(index, { x: 301, y: -201 }, { pxPerMm: 1, enabled: false });
    expect(r.kind).toBeNull();
    expect(r.x).toBe(301);
  });

  it('never returns a non-finite coordinate', () => {
    for (const pxPerMm of [0, 1e-9, 1e9]) {
      const r = resolveTouch(index, { x: 12, y: -8 }, { pxPerMm, anchor: { x: 0, y: 0 } });
      expect(Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true);
    }
  });
});

describe('headingsAt', () => {
  it('reports the directions of tubes meeting a joint', () => {
    const { index } = fixture();
    // Node 'a' at (300,-200) joins the bb tube and the b tube.
    const hs = headingsAt(index, { x: 300, y: -200 }).map((d) => Math.round(d));
    expect(hs.length).toBeGreaterThanOrEqual(4);
    // Back down to the origin is about 146 degrees in drawing space.
    expect(hs.some((d) => Math.abs(d - 146) <= 1)).toBe(true);
  });
});

describe('snapLabel', () => {
  it('reads like the HUD chip it feeds', () => {
    expect(snapLabel({ x: 0, y: 0, kind: 'node', angleDeg: 45, lengthMm: 320 }))
      .toBe('45° · 320 mm · node');
    expect(snapLabel({ x: 0, y: 0, kind: null })).toBe('');
  });
});
