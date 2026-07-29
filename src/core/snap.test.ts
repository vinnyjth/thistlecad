import { describe, expect, it } from 'vitest';
import { defaultParams } from './defaults';
import { buildSnapModel, orthoAdjust, snapTo } from './snap';
import { solveFrame } from './solve';

describe('snap engine', () => {
  const s = solveFrame(defaultParams());
  const side = buildSnapModel(s, 'side');

  it('includes ends, midpoints, axles, and centerlines for the side view', () => {
    expect(side.points.some((p) => p.kind === 'end')).toBe(true);
    expect(side.points.some((p) => p.kind === 'mid')).toBe(true);
    expect(side.points.some((p) => p.kind === 'axle')).toBe(true);
    expect(side.segments.length).toBeGreaterThan(8);
  });

  it('snaps to the nearest endpoint within tolerance', () => {
    const htTop = { x: s.points.htTop.x, y: -s.points.htTop.y };
    const r = snapTo(side, { x: htTop.x + 6, y: htTop.y - 5 }, 15);
    expect(r.kind).toBe('end');
    expect(r.x).toBeCloseTo(htTop.x);
    expect(r.y).toBeCloseTo(htTop.y);
  });

  it('prefers a point snap over a nearby centerline', () => {
    // A spot near the top tube's midpoint: both the axis and the mid point
    // qualify — the mid point must win.
    const a = s.tubes.topTube.a;
    const b = s.tubes.topTube.b;
    const mid = { x: (a.x + b.x) / 2, y: -(a.y + b.y) / 2 };
    const r = snapTo(side, { x: mid.x + 4, y: mid.y + 4 }, 15);
    expect(r.kind).toBe('mid');
    expect(r.x).toBeCloseTo(mid.x);
  });

  it('snaps onto a tube centerline when away from named points', () => {
    // Quarter of the way along the down tube, offset perpendicular a bit.
    const a = s.tubes.downTube.a;
    const b = s.tubes.downTube.b;
    const q = { x: a.x + (b.x - a.x) * 0.25, y: -(a.y + (b.y - a.y) * 0.25) };
    const r = snapTo(side, { x: q.x + 8, y: q.y }, 12);
    expect(r.kind).toBe('axis');
    // The snapped point lies on the tube axis (distance from the line ≈ 0):
    const dx = b.x - a.x;
    const dy = -(b.y - a.y) - -(a.y - a.y); // projected dy in drawing space
    const t = ((r.x - a.x) * dx + (r.y - -a.y) * (-(b.y - a.y))) / (dx * dx + (b.y - a.y) ** 2);
    const px = a.x + t * dx;
    const py = -a.y + t * -(b.y - a.y);
    expect(Math.hypot(px - r.x, py - r.y)).toBeLessThan(0.5);
    void dy;
  });

  it('ortho-locks near-horizontal and near-vertical directions', () => {
    const anchor = { x: 0, y: 0 };
    // 3° off horizontal, no snap → locks to y = anchor.y
    const h = orthoAdjust({ x: 200, y: 200 * Math.tan((3 * Math.PI) / 180), kind: null }, anchor);
    expect(h.kind).toBe('ortho');
    expect(h.y).toBe(0);
    expect(h.x).toBe(200);
    // 3° off vertical → locks to x = anchor.x
    const v = orthoAdjust({ x: 150 * Math.tan((3 * Math.PI) / 180), y: 150, kind: null }, anchor);
    expect(v.kind).toBe('ortho');
    expect(v.x).toBe(0);
    // 20° off → untouched
    const free = orthoAdjust({ x: 200, y: 200 * Math.tan((20 * Math.PI) / 180), kind: null }, anchor);
    expect(free.kind).toBeNull();
  });

  it('keeps a deliberately hovered point, projects an incidentally captured one', () => {
    const anchor = { x: 0, y: 0 };
    // Cursor right on the point (rawDist ≤ closeTol): keep it exact even
    // though it is 0.8° off the horizontal.
    const hovered = orthoAdjust(
      { x: 300, y: 4, kind: 'end' },
      anchor,
      { rawDist: 3, closeTol: 9 },
    );
    expect(hovered.kind).toBe('end');
    expect(hovered.y).toBe(4);
    // Same point captured from 14 mm away while sweeping along the axis:
    // project it onto the exact horizontal so the line is truly square.
    const swept = orthoAdjust(
      { x: 300, y: 4, kind: 'end' },
      anchor,
      { rawDist: 14, closeTol: 9 },
    );
    expect(swept.kind).toBe('ortho');
    expect(swept.y).toBe(0);
    expect(swept.x).toBe(300);
    // Short moves never lock.
    const short = orthoAdjust({ x: 10, y: 0.5, kind: null }, anchor);
    expect(short.kind).toBeNull();
  });

  it('locks square to the line the measurement started from, not the screen', () => {
    // Anchor on a 30° sloped line (like a down tube).
    const seg = { ax: 0, ay: 0, bx: 200, by: 200 * Math.tan((30 * Math.PI) / 180), kind: 'axis' as const };
    const anchor = { x: 100, y: 100 * Math.tan((30 * Math.PI) / 180), seg };
    const d = { x: Math.cos((30 * Math.PI) / 180), y: Math.sin((30 * Math.PI) / 180) };
    const n = { x: -d.y, y: d.x };
    // Cursor 3° off the line's NORMAL → lock exactly perpendicular to the line.
    const off = (3 * Math.PI) / 180;
    const cursorDir = {
      x: n.x * Math.cos(off) - n.y * Math.sin(off),
      y: n.x * Math.sin(off) + n.y * Math.cos(off),
    };
    const probe = { x: anchor.x + cursorDir.x * 150, y: anchor.y + cursorDir.y * 150, kind: null };
    const locked = orthoAdjust(probe, anchor);
    expect(locked.kind).toBe('ortho');
    expect(locked.lock).toBe('perp');
    // Locked direction is exactly perpendicular to the anchor line:
    const v = { x: locked.x - anchor.x, y: locked.y - anchor.y };
    expect(Math.abs(v.x * d.x + v.y * d.y)).toBeLessThan(1e-9);

    // And 3° off the line's own direction → lock along the line (∥).
    const alongDir = {
      x: d.x * Math.cos(off) - d.y * Math.sin(off),
      y: d.x * Math.sin(off) + d.y * Math.cos(off),
    };
    const probe2 = { x: anchor.x + alongDir.x * 150, y: anchor.y + alongDir.y * 150, kind: null };
    const par = orthoAdjust(probe2, anchor);
    expect(par.lock).toBe('par');
    const v2 = { x: par.x - anchor.x, y: par.y - anchor.y };
    expect(Math.abs(v2.x * n.x + v2.y * n.y)).toBeLessThan(1e-9);
  });

  it('measures the true parallel distance between two sloped lines', () => {
    // Two parallel 30° lines, 50mm apart (measured perpendicular).
    const ang = (30 * Math.PI) / 180;
    const d = { x: Math.cos(ang), y: Math.sin(ang) };
    const n = { x: -d.y, y: d.x };
    const segA = { ax: 0, ay: 0, bx: 400 * d.x, by: 400 * d.y, kind: 'axis' as const };
    const segB = {
      ax: 50 * n.x, ay: 50 * n.y,
      bx: 50 * n.x + 400 * d.x, by: 50 * n.y + 400 * d.y,
      kind: 'axis' as const,
    };
    const anchor = { x: 200 * d.x, y: 200 * d.y, seg: segA };
    // Cursor snapped somewhere on line B, roughly (~4.5° off) square:
    const sloppy = {
      x: anchor.x + 50 * n.x + 4 * d.x,
      y: anchor.y + 50 * n.y + 4 * d.y,
      kind: 'axis' as const,
      seg: segB,
    };
    const locked = orthoAdjust(sloppy, anchor);
    expect(locked.lock).toBe('perp');
    // Perpendicular foot: the measured length is exactly the 50mm gap.
    expect(Math.hypot(locked.x - anchor.x, locked.y - anchor.y)).toBeCloseTo(50, 6);
  });

  it('force (Shift) locks to the nearest axis regardless of angle or snaps', () => {
    const anchor = { x: 0, y: 0 };
    // 30° off horizontal — far outside the cone — still locks when forced.
    const f = orthoAdjust({ x: 200, y: 115, kind: 'end' }, anchor, { force: true });
    expect(f.kind).toBe('ortho');
    expect(f.y).toBe(0);
    // Steeper than 45° → locks vertical instead.
    const fv = orthoAdjust({ x: 115, y: 200, kind: null }, anchor, { force: true });
    expect(fv.kind).toBe('ortho');
    expect(fv.x).toBe(0);
  });

  it('drops a true perpendicular foot onto a snapped line (BB → ground)', () => {
    const anchor = { x: 0, y: 0 }; // BB in drawing space
    const g = -s.derived.groundY;
    // Cursor slightly off-vertical, snapped onto the ground line:
    const res = snapTo(side, { x: 6, y: g - 3 }, 15);
    expect(res.seg).toBeDefined();
    const locked = orthoAdjust(res, anchor);
    expect(locked.kind).toBe('ortho');
    expect(locked.x).toBeCloseTo(0); // exactly below the BB
    expect(locked.y).toBeCloseTo(g); // exactly on the ground line
    // …which makes the measured distance exactly the BB height:
    expect(Math.hypot(locked.x - anchor.x, locked.y - anchor.y)).toBeCloseTo(-anchor.y + g);
  });

  it('returns the raw point when nothing is within tolerance', () => {
    const r = snapTo(side, { x: 5000, y: 5000 }, 15);
    expect(r.kind).toBeNull();
    expect(r.x).toBe(5000);
  });

  it('snaps to the side (surface edge) of a tube', () => {
    // Above the top tube's midpoint by roughly its radius → the upper edge.
    const a = s.tubes.topTube.a;
    const b = s.tubes.topTube.b;
    const r = s.tubes.topTube.radius;
    const mid = { x: (a.x + b.x) / 2, y: -(a.y + b.y) / 2 };
    // Move perpendicular to the tube, past the surface, and offset along the
    // tube so the 'mid' point snap is out of range.
    const dx = b.x - a.x;
    const dy = -(b.y - a.y);
    const l = Math.hypot(dx, dy);
    const n = { x: -dy / l, y: dx / l };
    const probe = {
      x: mid.x + dx / l * 40 + n.x * (r + 3),
      y: mid.y + dy / l * 40 + n.y * (r + 3),
    };
    const res = snapTo(side, probe, 10);
    expect(res.kind).toBe('edge');
    // Snapped point sits one radius off the axis:
    const t = ((res.x - a.x) * dx + (res.y - -a.y) * dy) / (l * l);
    const axisPt = { x: a.x + t * dx, y: -a.y + t * dy };
    expect(Math.hypot(res.x - axisPt.x, res.y - axisPt.y)).toBeCloseTo(r, 1);
  });

  it('snaps to the tire edge circle', () => {
    const axle = { x: s.points.rearAxle.x, y: -s.points.rearAxle.y };
    const R = s.derived.rearWheelRadius;
    // A point just outside the tire, behind the axle:
    const res = snapTo(side, { x: axle.x - R - 6, y: axle.y }, 12);
    expect(res.kind).toBe('tire');
    expect(Math.hypot(res.x - axle.x, res.y - axle.y)).toBeCloseTo(R, 5);
  });

  it('rear view has tire slab side edges at the half-width', () => {
    const rear = buildSnapModel(s, 'rear');
    const half = s.derived.rearTireHalfWidth;
    const axleY = -s.points.rearAxle.y;
    const res = snapTo(rear, { x: half + 5, y: axleY + 40 }, 10);
    expect(res.kind).toBe('edge');
    expect(res.x).toBeCloseTo(half);
  });

  it('builds a two-sided model for the rear view', () => {
    const rear = buildSnapModel(s, 'rear');
    const axles = rear.points.filter((p) => p.kind === 'axle');
    expect(axles.length).toBe(2);
    expect(axles[0].x).toBeCloseTo(-axles[1].x); // mirrored
    // Ground snap exists
    expect(rear.points.some((p) => p.kind === 'ground')).toBe(true);
  });
});
