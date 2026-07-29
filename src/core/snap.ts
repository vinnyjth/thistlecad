import type { FrameSolution, StayPath, Tube3D } from './types';
import type { Vec3 } from './vec';

/**
 * Snapping for the measure tool. A snap model is built per 2D view in
 * drawing space (x right, y screen-down, mm): named points (tube ends,
 * midpoints, via points, axles), centerline segments, tube-side (surface
 * edge) segments, and circles (tire edges, BB shell). Point snaps win over
 * line/circle snaps.
 */

export type SnapKind =
  | 'end'
  | 'mid'
  | 'via'
  | 'axle'
  | 'axis'
  | 'edge'
  | 'tire'
  | 'ground'
  | 'ortho';

export interface SnapPoint {
  x: number;
  y: number;
  kind: SnapKind;
}

export interface SnapSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  kind: 'axis' | 'edge' | 'ground';
}

export interface SnapCircle {
  cx: number;
  cy: number;
  r: number;
  kind: 'tire' | 'edge';
}

export interface SnapModel {
  points: SnapPoint[];
  segments: SnapSegment[];
  circles: SnapCircle[];
}

export interface SnapResult {
  x: number;
  y: number;
  kind: SnapKind | null;
  /** Set when the snap landed on a line — enables ortho intersection and
   * anchor-relative lock axes */
  seg?: SnapSegment;
  /** Which lock engaged (for the indicator label) */
  lock?: 'h' | 'v' | 'par' | 'perp';
}

type P2 = { x: number; y: number };

export function buildSnapModel(s: FrameSolution, view: 'side' | 'rear'): SnapModel {
  const points: SnapPoint[] = [];
  const segments: SnapSegment[] = [];
  const circles: SnapCircle[] = [];

  const addPoint = (p: P2, kind: SnapKind) => points.push({ x: p.x, y: p.y, kind });

  /** Centerline segment with end + mid snap points. */
  const addAxis = (a: P2, b: P2) => {
    segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, kind: 'axis' });
    addPoint(a, 'end');
    addPoint(b, 'end');
    addPoint({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'mid');
  };

  /** The two silhouette sides of a (possibly tapered) segment. */
  const addEdges = (a: P2, b: P2, ra: number, rb: number) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    for (const sign of [1, -1]) {
      segments.push({
        ax: a.x + nx * ra * sign,
        ay: a.y + ny * ra * sign,
        bx: b.x + nx * rb * sign,
        by: b.y + ny * rb * sign,
        kind: 'edge',
      });
    }
  };

  const addTube = (a: P2, b: P2, r: number) => {
    addAxis(a, b);
    addEdges(a, b, r, r);
  };

  const addStay = (sp: StayPath, pr: (p: Vec3) => P2) => {
    for (let i = 0; i < sp.points.length - 1; i++) {
      const a = pr(sp.points[i]);
      const b = pr(sp.points[i + 1]);
      addAxis(a, b);
      addEdges(a, b, sp.radii[i], sp.radii[i + 1]);
    }
    for (let i = 1; i < sp.points.length - 1; i++) addPoint(pr(sp.points[i]), 'via');
  };

  const P = s.points;

  if (view === 'side') {
    const pr = (p: Vec3): P2 => ({ x: p.x, y: -p.y });
    const tube = (t: Tube3D) => addTube(pr(t.a), pr(t.b), t.radius);
    tube(s.tubes.headTube);
    tube(s.tubes.topTube);
    tube(s.tubes.downTube);
    tube(s.tubes.seatTube);
    addAxis(pr(P.htTop), pr(P.crown)); // steerer / steering axis
    addAxis(pr(P.crown), pr(P.frontAxle)); // fork chord

    addStay(s.stays.chainstay, pr);
    addStay(s.stays.seatstay, pr);

    addPoint(pr(P.rearAxle), 'axle');
    addPoint(pr(P.frontAxle), 'axle');
    addPoint(pr(P.bb), 'axle'); // BB center is the datum everyone measures from

    // Tire outer edges + BB shell edge
    circles.push({ cx: P.rearAxle.x, cy: -P.rearAxle.y, r: s.derived.rearWheelRadius, kind: 'tire' });
    circles.push({ cx: P.frontAxle.x, cy: -P.frontAxle.y, r: s.derived.frontWheelRadius, kind: 'tire' });
    circles.push({ cx: 0, cy: 0, r: s.tubes.bbShell.radius, kind: 'edge' });

    const g = -s.derived.groundY;
    segments.push({ ax: P.rearAxle.x - 1000, ay: g, bx: P.frontAxle.x + 1000, by: g, kind: 'ground' });
    addPoint({ x: P.rearAxle.x, y: g }, 'ground');
    addPoint({ x: P.frontAxle.x, y: g }, 'ground');
  } else {
    // rear view: x = ±z, y = -y; both sides of the bike
    for (const side of [1, -1]) {
      const pr = (p: Vec3): P2 => ({ x: p.z * side, y: -p.y });
      addStay(s.stays.chainstay, pr);
      addStay(s.stays.seatstay, pr);
      addPoint(pr(P.rearAxle), 'axle');
    }
    // seat tube on the centerline, with its sides
    addTube({ x: 0, y: 0 }, { x: 0, y: -P.stTop.y }, s.tubes.seatTube.radius);
    // BB shell across the centerline, with top/bottom faces
    addTube(
      { x: s.tubes.bbShell.a.z, y: 0 },
      { x: s.tubes.bbShell.b.z, y: 0 },
      s.tubes.bbShell.radius,
    );
    // axle line across the dropouts
    addAxis({ x: -P.rearAxle.z, y: -P.rearAxle.y }, { x: P.rearAxle.z, y: -P.rearAxle.y });

    // Tire slab: side edges (the clearance-critical lines) + top edge
    const gY = -s.derived.groundY;
    const topY = -(P.rearAxle.y + s.derived.rearWheelRadius);
    const half = s.derived.rearTireHalfWidth;
    for (const sign of [1, -1]) {
      segments.push({ ax: sign * half, ay: topY, bx: sign * half, by: gY, kind: 'edge' });
    }
    segments.push({ ax: -half, ay: topY, bx: half, by: topY, kind: 'edge' });

    segments.push({ ax: -400, ay: gY, bx: 400, by: gY, kind: 'ground' });
    addPoint({ x: 0, y: gY }, 'ground');
  }

  return { points, segments, circles };
}

/** Snap `p` to the model: points first, then centerlines/edges/circles. */
export function snapTo(model: SnapModel, p: P2, tol: number): SnapResult {
  let best: SnapResult = { x: p.x, y: p.y, kind: null };
  let bestD = tol;
  for (const sp of model.points) {
    const d = Math.hypot(sp.x - p.x, sp.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = { x: sp.x, y: sp.y, kind: sp.kind };
    }
  }
  if (best.kind !== null) return best;

  for (const seg of model.segments) {
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p.x - seg.ax) * dx + (p.y - seg.ay) * dy) / len2));
    const qx = seg.ax + t * dx;
    const qy = seg.ay + t * dy;
    const d = Math.hypot(qx - p.x, qy - p.y);
    if (d < bestD) {
      bestD = d;
      best = { x: qx, y: qy, kind: seg.kind, seg };
    }
  }

  for (const c of model.circles) {
    const vx = p.x - c.cx;
    const vy = p.y - c.cy;
    const l = Math.hypot(vx, vy);
    if (l < 1e-9) continue;
    const d = Math.abs(l - c.r);
    if (d < bestD) {
      bestD = d;
      best = { x: c.cx + (vx / l) * c.r, y: c.cy + (vy / l) * c.r, kind: c.kind };
    }
  }
  return best;
}

const POINT_KINDS: (SnapKind | null)[] = ['end', 'mid', 'via', 'axle', 'ground', 'tire'];

export interface OrthoOpts {
  /** Half-angle of the lock cone, degrees */
  tolDeg?: number;
  /** Shift held: always lock to the nearest axis, overriding everything */
  force?: boolean;
  /** How far the raw cursor was from the snapped point (mm) */
  rawDist?: number;
  /** Within this raw distance a named point counts as deliberately hovered
   * and is kept exact instead of being projected onto the ortho axis */
  closeTol?: number;
}

interface LockAxis {
  ux: number;
  uy: number;
  lock: 'h' | 'v' | 'par' | 'perp';
}

/** Candidate lock directions for an anchor. If the anchor sits on a line
 * (tube centerline/edge/ground), its direction and normal come first —
 * "along the line I started from" and "square off it". Screen axes are kept
 * as fallbacks unless they duplicate the line's own axes. */
function lockAxesFor(anchor: { seg?: SnapSegment }): LockAxis[] {
  const axes: LockAxis[] = [];
  if (anchor.seg) {
    const dx = anchor.seg.bx - anchor.seg.ax;
    const dy = anchor.seg.by - anchor.seg.ay;
    const l = Math.hypot(dx, dy);
    if (l > 1e-9) {
      axes.push({ ux: dx / l, uy: dy / l, lock: 'par' });
      axes.push({ ux: -dy / l, uy: dx / l, lock: 'perp' });
    }
  }
  const dupe = (ux: number, uy: number) =>
    axes.some((a) => Math.abs(a.ux * ux + a.uy * uy) > Math.cos((3 * Math.PI) / 180));
  if (!dupe(1, 0)) axes.push({ ux: 1, uy: 0, lock: 'h' });
  if (!dupe(0, 1)) axes.push({ ux: 0, uy: 1, lock: 'v' });
  return axes;
}

/**
 * Ortho lock relative to the measurement's anchor. If the anchor was placed
 * on a line, the lock axes are that line's direction (∥) and its normal (⊥)
 * — so a measurement started on a sloped tube squares off the *tube*, not
 * the screen. Otherwise the axes are screen horizontal/vertical.
 *
 * - A named point the cursor is directly on (within `closeTol`) wins — a
 *   deliberate pick stays exact. A point merely captured at the edge of its
 *   snap radius while sweeping along an axis gets projected onto the axis.
 * - If the cursor snap landed on a line, the lock ray is intersected with
 *   that line (perpendicular foot) — e.g. squaring off the down tube onto
 *   the top tube's centerline measures the true parallel distance.
 * - `force` (Shift) locks unconditionally to the nearest axis.
 */
export function orthoAdjust(
  r: SnapResult,
  anchor: P2 & { seg?: SnapSegment },
  opts: OrthoOpts = {},
): SnapResult {
  const { tolDeg = 6, force = false, rawDist = Infinity, closeTol = 0 } = opts;
  const dx = r.x - anchor.x;
  const dy = r.y - anchor.y;
  const dist = Math.hypot(dx, dy);
  if (dist < (force ? 2 : 25)) return r;

  const axes = lockAxesFor(anchor);
  // Pick the axis with the smallest angular deviation from anchor→cursor.
  let bestAxis: LockAxis | null = null;
  let bestDev = force ? Infinity : Math.sin((tolDeg * Math.PI) / 180);
  for (const a of axes) {
    const dev = Math.abs((dx * a.uy - dy * a.ux) / dist); // |sin| of deviation
    if (dev < bestDev) {
      bestDev = dev;
      bestAxis = a;
    }
  }
  if (!bestAxis) return r;
  if (!force && POINT_KINDS.includes(r.kind) && !r.seg && rawDist <= closeTol) return r;

  const { ux, uy, lock } = bestAxis;
  if (r.seg) {
    // Intersect the lock ray (anchor + t·u) with the snapped line.
    const sdx = r.seg.bx - r.seg.ax;
    const sdy = r.seg.by - r.seg.ay;
    const denom = ux * sdy - uy * sdx;
    if (Math.abs(denom) > 1e-9) {
      const s = (ux * (anchor.y - r.seg.ay) - uy * (anchor.x - r.seg.ax)) / denom;
      if (s >= -0.05 && s <= 1.05) {
        return {
          x: r.seg.ax + s * sdx,
          y: r.seg.ay + s * sdy,
          kind: 'ortho',
          lock,
        };
      }
    }
    // Line is (near-)parallel to the lock direction — fall through.
  }
  const along = dx * ux + dy * uy;
  return { x: anchor.x + ux * along, y: anchor.y + uy * along, kind: 'ortho', lock };
}
