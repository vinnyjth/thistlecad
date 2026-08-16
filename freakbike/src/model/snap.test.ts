// Adapted from ../../../src/core/snap.test.ts @ 9d6ac27 (ThistleCAD).
//
// The orthoAdjust behavioural tests port essentially verbatim — they only ever
// needed an anchor and a probe point. The snapTo tests did not: the originals
// built their model with buildSnapModel(solveFrame(...)), which has no
// equivalent here, so they are rebuilt against a hand-written SnapModel that
// exercises the same precedence rules.

import { describe, expect, it } from 'vitest';
import {
  intersectRaySeg,
  lockAxesFor,
  orthoAdjust,
  snapTo,
  snapTolMm,
  type SnapModel,
  type SnapSegment,
} from './snap';

const deg = (d: number): number => (d * Math.PI) / 180;

/** A small synthetic sketch: one sloped tube, a wheel, and a ground line. */
function model(): SnapModel {
  const a = { x: 0, y: 0 };
  const b = { x: 300, y: -200 };
  const r = 15;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  const nx = -dy / l;
  const ny = dx / l;
  return {
    points: [
      { x: a.x, y: a.y, kind: 'node' },
      { x: b.x, y: b.y, kind: 'node' },
      { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, kind: 'mid' },
      { x: -400, y: 100, kind: 'axle' },
      { x: 120, y: -60, kind: 'mount', ref: 'part:fork/steerer' },
    ],
    segments: [
      { ax: a.x, ay: a.y, bx: b.x, by: b.y, kind: 'axis' },
      { ax: a.x + nx * r, ay: a.y + ny * r, bx: b.x + nx * r, by: b.y + ny * r, kind: 'edge' },
      { ax: a.x - nx * r, ay: a.y - ny * r, bx: b.x - nx * r, by: b.y - ny * r, kind: 'edge' },
      { ax: -1000, ay: 430, bx: 1000, by: 430, kind: 'ground' },
    ],
    circles: [{ cx: -400, cy: 100, r: 330, kind: 'tire' }],
  };
}

describe('snapTolMm', () => {
  it('converts a finger radius to world mm and clamps both ends', () => {
    expect(snapTolMm(1)).toBeCloseTo(22);
    expect(snapTolMm(2)).toBeCloseTo(11);
    // Zoomed way in: would be sub-mm, clamped so free placement stays possible.
    expect(snapTolMm(100)).toBe(2);
    // Zoomed way out: would swallow the whole bike, clamped.
    expect(snapTolMm(0.05)).toBe(60);
    // Degenerate zoom must not produce NaN/Infinity.
    expect(snapTolMm(0)).toBe(12);
  });
});

describe('snapTo', () => {
  const m = model();

  it('snaps to the nearest named point within tolerance', () => {
    const r = snapTo(m, { x: 306, y: -205 }, 15);
    expect(r.kind).toBe('node');
    expect(r.x).toBeCloseTo(300);
    expect(r.y).toBeCloseTo(-200);
  });

  it('prefers a point snap over a nearby centreline', () => {
    // Near the midpoint: both the axis and the mid point qualify; mid wins.
    const r = snapTo(m, { x: 150 + 4, y: -100 + 4 }, 15);
    expect(r.kind).toBe('mid');
    expect(r.x).toBeCloseTo(150);
  });

  it('carries the ref through on a mount snap, for binding', () => {
    const r = snapTo(m, { x: 123, y: -63 }, 15);
    expect(r.kind).toBe('mount');
    expect(r.ref).toBe('part:fork/steerer');
  });

  it('snaps onto a centreline when away from named points', () => {
    // A quarter along the tube, pushed 4mm off perpendicular — closer to the
    // centreline than to either 15mm surface edge, so the axis must win.
    const l = Math.hypot(300, 200);
    const n = { x: 200 / l, y: 300 / l };
    const q = { x: 75, y: -50 };
    const r = snapTo(m, { x: q.x + n.x * 4, y: q.y + n.y * 4 }, 12);
    expect(r.kind).toBe('axis');
    expect(r.seg).toBeDefined();
    // Result lies on the line y = -2x/3.
    expect(r.y).toBeCloseTo((-2 / 3) * r.x, 6);
  });

  it('snaps to the surface edge of a tube', () => {
    const l = Math.hypot(300, -200);
    const ux = 300 / l;
    const uy = -200 / l;
    const nx = 200 / l;
    const ny = 300 / l;
    // 40mm along the tube from the midpoint (so 'mid' is out of range), then
    // just outside the 15mm surface.
    const probe = {
      x: 150 + ux * 40 + nx * 18,
      y: -100 + uy * 40 + ny * 18,
    };
    const r = snapTo(m, probe, 10);
    expect(r.kind).toBe('edge');
    // Sits exactly one radius off the axis.
    const t = (r.x * 300 + r.y * -200) / (l * l);
    const axis = { x: 300 * t, y: -200 * t };
    expect(Math.hypot(r.x - axis.x, r.y - axis.y)).toBeCloseTo(15, 1);
  });

  it('snaps to a tire circle', () => {
    const r = snapTo(m, { x: -400 - 330 - 6, y: 100 }, 12);
    expect(r.kind).toBe('tire');
    expect(Math.hypot(r.x + 400, r.y - 100)).toBeCloseTo(330, 5);
  });

  it('returns the raw point when nothing is in range', () => {
    const r = snapTo(m, { x: 9000, y: 9000 }, 15);
    expect(r.kind).toBeNull();
    expect(r.x).toBe(9000);
    expect(r.y).toBe(9000);
  });
});

describe('orthoAdjust', () => {
  const anchor = { x: 0, y: 0 };

  it('locks near-horizontal and near-vertical, leaves the rest alone', () => {
    const h = orthoAdjust({ x: 200, y: 200 * Math.tan(deg(3)), kind: null }, anchor);
    expect(h.kind).toBe('ortho');
    expect(h.y).toBe(0);
    expect(h.x).toBe(200);

    const v = orthoAdjust({ x: 150 * Math.tan(deg(3)), y: 150, kind: null }, anchor);
    expect(v.kind).toBe('ortho');
    expect(v.x).toBe(0);

    const free = orthoAdjust({ x: 200, y: 200 * Math.tan(deg(20)), kind: null }, anchor);
    expect(free.kind).toBeNull();
  });

  it('keeps a deliberately picked point but projects an incidental one', () => {
    const hovered = orthoAdjust({ x: 300, y: 4, kind: 'node' }, anchor, { rawDist: 3, closeTol: 9 });
    expect(hovered.kind).toBe('node');
    expect(hovered.y).toBe(4);

    const swept = orthoAdjust({ x: 300, y: 4, kind: 'node' }, anchor, { rawDist: 14, closeTol: 9 });
    expect(swept.kind).toBe('ortho');
    expect(swept.y).toBe(0);
    expect(swept.x).toBe(300);
  });

  it('never locks inside the dead zone', () => {
    const short = orthoAdjust({ x: 10, y: 0.5, kind: null }, anchor);
    expect(short.kind).toBeNull();
  });

  it('locks square to the line it started from, not to the screen', () => {
    const seg: SnapSegment = { ax: 0, ay: 0, bx: 200, by: 200 * Math.tan(deg(30)), kind: 'axis' };
    const a = { x: 100, y: 100 * Math.tan(deg(30)), seg };
    const d = { x: Math.cos(deg(30)), y: Math.sin(deg(30)) };
    const n = { x: -d.y, y: d.x };
    const off = deg(3);

    const perpDir = {
      x: n.x * Math.cos(off) - n.y * Math.sin(off),
      y: n.x * Math.sin(off) + n.y * Math.cos(off),
    };
    const locked = orthoAdjust(
      { x: a.x + perpDir.x * 150, y: a.y + perpDir.y * 150, kind: null },
      a,
    );
    expect(locked.lock).toBe('perp');
    const v = { x: locked.x - a.x, y: locked.y - a.y };
    expect(Math.abs(v.x * d.x + v.y * d.y)).toBeLessThan(1e-9);

    const alongDir = {
      x: d.x * Math.cos(off) - d.y * Math.sin(off),
      y: d.x * Math.sin(off) + d.y * Math.cos(off),
    };
    const par = orthoAdjust(
      { x: a.x + alongDir.x * 150, y: a.y + alongDir.y * 150, kind: null },
      a,
    );
    expect(par.lock).toBe('par');
    const v2 = { x: par.x - a.x, y: par.y - a.y };
    expect(Math.abs(v2.x * n.x + v2.y * n.y)).toBeLessThan(1e-9);
  });

  it('measures the true perpendicular gap between two parallel lines', () => {
    const ang = deg(30);
    const d = { x: Math.cos(ang), y: Math.sin(ang) };
    const n = { x: -d.y, y: d.x };
    const segA: SnapSegment = { ax: 0, ay: 0, bx: 400 * d.x, by: 400 * d.y, kind: 'axis' };
    const segB: SnapSegment = {
      ax: 50 * n.x,
      ay: 50 * n.y,
      bx: 50 * n.x + 400 * d.x,
      by: 50 * n.y + 400 * d.y,
      kind: 'axis',
    };
    const a = { x: 200 * d.x, y: 200 * d.y, seg: segA };
    const sloppy = {
      x: a.x + 50 * n.x + 4 * d.x,
      y: a.y + 50 * n.y + 4 * d.y,
      kind: 'axis' as const,
      seg: segB,
    };
    const locked = orthoAdjust(sloppy, a);
    expect(locked.lock).toBe('perp');
    expect(Math.hypot(locked.x - a.x, locked.y - a.y)).toBeCloseTo(50, 6);
  });

  it('force-locks to the nearest axis regardless of angle', () => {
    const f = orthoAdjust({ x: 200, y: 115, kind: 'node' }, anchor, { force: true });
    expect(f.kind).toBe('ortho');
    expect(f.y).toBe(0);
    const fv = orthoAdjust({ x: 115, y: 200, kind: null }, anchor, { force: true });
    expect(fv.kind).toBe('ortho');
    expect(fv.x).toBe(0);
  });

  it('drops a true perpendicular foot onto a snapped ground line', () => {
    const m = model();
    const res = snapTo(m, { x: 6, y: 433 }, 15);
    expect(res.seg).toBeDefined();
    const locked = orthoAdjust(res, anchor);
    expect(locked.kind).toBe('ortho');
    expect(locked.x).toBeCloseTo(0);
    expect(locked.y).toBeCloseTo(430);
  });

  // --- Behaviour that is new here, not inherited ---

  it('scales the lock cone with distance when a zoom is supplied', () => {
    // 22pt of finger slop at 1 px/mm is ±22mm of positional error. Close to
    // the anchor that is a wide angle; far away it is a narrow one. A single
    // fixed cone cannot serve both, which is why touch needs this.
    const near = orthoAdjust({ x: 60, y: 60 * Math.tan(deg(15)), kind: null }, anchor, {
      pxPerMm: 1,
    });
    expect(near.kind).toBe('ortho'); // 15° off still locks at 60mm out

    const far = orthoAdjust({ x: 600, y: 600 * Math.tan(deg(15)), kind: null }, anchor, {
      pxPerMm: 1,
    });
    expect(far.kind).toBeNull(); // the same 15° does not lock at 600mm out
  });

  it('clamps the scaled cone so it never becomes absurd', () => {
    // Very close in, the raw formula would allow a ~60° cone; capped at 25°.
    const wild = orthoAdjust({ x: 30, y: 30 * Math.tan(deg(40)), kind: null }, anchor, {
      pxPerMm: 1,
    });
    expect(wild.kind).toBeNull();
  });

  it('accepts extra lock axes so "parallel to that tube" is a real detent', () => {
    // A tube heading 33°; without it as an axis, 33° is free.
    const plain = orthoAdjust({ x: 200, y: 200 * Math.tan(deg(33)), kind: null }, anchor);
    expect(plain.kind).toBeNull();

    const withAxis = orthoAdjust({ x: 200, y: 200 * Math.tan(deg(33)), kind: null }, anchor, {
      extraAxesDeg: [33],
    });
    expect(withAxis.kind).toBe('ortho');
    expect(withAxis.lock).toBe('par');
  });
});

describe('lockAxesFor', () => {
  it('offers the anchor line first, then screen axes', () => {
    const seg: SnapSegment = { ax: 0, ay: 0, bx: 100, by: 100, kind: 'axis' };
    const axes = lockAxesFor({ seg });
    expect(axes[0]!.lock).toBe('par');
    expect(axes[1]!.lock).toBe('perp');
    expect(axes.map((a) => a.lock)).toContain('h');
    expect(axes.map((a) => a.lock)).toContain('v');
  });

  it('does not duplicate a screen axis the anchor line already covers', () => {
    // A horizontal anchor line: 'par' is already horizontal, so 'h' is dropped
    // and 'perp' already covers vertical, so 'v' is dropped too.
    const seg: SnapSegment = { ax: 0, ay: 0, bx: 100, by: 0, kind: 'axis' };
    const axes = lockAxesFor({ seg });
    expect(axes.length).toBe(2);
    expect(axes.map((a) => a.lock)).toEqual(['par', 'perp']);
  });

  it('falls back to screen axes with no anchor line', () => {
    const axes = lockAxesFor({});
    expect(axes.map((a) => a.lock)).toEqual(['h', 'v']);
  });
});

describe('intersectRaySeg', () => {
  it('finds the crossing inside the segment', () => {
    const seg: SnapSegment = { ax: 100, ay: -50, bx: 100, by: 50, kind: 'axis' };
    const hit = intersectRaySeg(0, 0, 1, 0, seg);
    expect(hit).not.toBeNull();
    expect(hit!.x).toBeCloseTo(100);
    expect(hit!.y).toBeCloseTo(0);
  });

  it('rejects a crossing beyond the segment ends', () => {
    const seg: SnapSegment = { ax: 100, ay: 200, bx: 100, by: 300, kind: 'axis' };
    expect(intersectRaySeg(0, 0, 1, 0, seg)).toBeNull();
  });

  it('rejects a parallel segment', () => {
    const seg: SnapSegment = { ax: 0, ay: 50, bx: 100, by: 50, kind: 'axis' };
    expect(intersectRaySeg(0, 0, 1, 0, seg)).toBeNull();
  });
});
