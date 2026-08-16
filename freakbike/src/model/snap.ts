// Vendored from ../../../src/core/snap.ts @ 9d6ac27 (ThistleCAD).
//
// Diverged from the original, deliberately (see VENDORED.md):
//   - 'worklet' directives, so snapping can run on the Reanimated UI thread
//   - SnapKind widened for sketch geometry and typed mount sockets
//   - ortho tolerance is distance-scaled for touch instead of a fixed 6° cone
//   - intersectRaySeg factored out of orthoAdjust so angleSnap can reuse it
//   - buildSnapModel dropped: it consumed a FrameSolution, which this app has
//     no equivalent of. snapIndex.ts builds candidates from the sketch graph.
//
// Everything here must stay worklet-safe: plain arithmetic over plain arrays
// and objects. No Map, no classes, no closures over React state.

import { clamp, rad2deg } from './vec2';

export type SnapKind =
  | 'node'
  | 'mid'
  | 'bend'
  | 'mount'
  | 'axle'
  | 'axis'
  | 'edge'
  | 'tire'
  | 'ground'
  | 'grid'
  | 'ortho';

export interface SnapPoint {
  x: number;
  y: number;
  kind: SnapKind;
  /** Set for 'mount' points: which part/mount this is, for binding. */
  ref?: string;
}

export interface SnapSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  kind: 'axis' | 'edge' | 'ground';
  ref?: string;
}

export interface SnapCircle {
  cx: number;
  cy: number;
  r: number;
  kind: 'tire' | 'edge';
  ref?: string;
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
   *  anchor-relative lock axes. */
  seg?: SnapSegment;
  /** Which lock engaged, for the HUD chip. */
  lock?: 'h' | 'v' | 'par' | 'perp' | 'angle';
  /** Locked heading in degrees, when an angle detent engaged. */
  angleDeg?: number;
  ref?: string;
}

interface P2 {
  x: number;
  y: number;
}

/** Default finger radius in points. ~44pt touch target, halved. */
export const SNAP_PX = 22;

/**
 * Snap tolerance in world mm for a given zoom.
 *
 * The clamp is not cosmetic. Uncapped, at extreme zoom-out the whole bike
 * collapses inside one snap radius and nothing can be placed distinctly; at
 * extreme zoom-in the radius shrinks below a pixel and nothing ever snaps.
 */
export function snapTolMm(pxPerMm: number, snapPx: number = SNAP_PX): number {
  'worklet';
  if (!(pxPerMm > 0)) return 12;
  return clamp(snapPx / pxPerMm, 2, 60);
}

/** Snap `p` to the model: points first, then centrelines/edges/circles. */
export function snapTo(model: SnapModel, p: P2, tol: number): SnapResult {
  'worklet';
  let best: SnapResult = { x: p.x, y: p.y, kind: null };
  let bestD = tol;

  const pts = model.points;
  for (let i = 0; i < pts.length; i++) {
    const sp = pts[i]!;
    const d = Math.hypot(sp.x - p.x, sp.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = { x: sp.x, y: sp.y, kind: sp.kind, ref: sp.ref };
    }
  }
  // An explicit point always beats an inferred constraint.
  if (best.kind !== null) return best;

  const segs = model.segments;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]!;
    const dx = seg.bx - seg.ax;
    const dy = seg.by - seg.ay;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-9) continue;
    let t = ((p.x - seg.ax) * dx + (p.y - seg.ay) * dy) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = seg.ax + t * dx;
    const qy = seg.ay + t * dy;
    const d = Math.hypot(qx - p.x, qy - p.y);
    if (d < bestD) {
      bestD = d;
      best = { x: qx, y: qy, kind: seg.kind, seg, ref: seg.ref };
    }
  }

  const circles = model.circles;
  for (let i = 0; i < circles.length; i++) {
    const c = circles[i]!;
    const vx = p.x - c.cx;
    const vy = p.y - c.cy;
    const l = Math.hypot(vx, vy);
    if (l < 1e-9) continue;
    const d = Math.abs(l - c.r);
    if (d < bestD) {
      bestD = d;
      best = { x: c.cx + (vx / l) * c.r, y: c.cy + (vy / l) * c.r, kind: c.kind, ref: c.ref };
    }
  }
  return best;
}

/** Kinds that represent a deliberately-placed point rather than a line hit. */
const POINT_KINDS: string[] = ['node', 'mid', 'bend', 'mount', 'axle', 'ground', 'tire'];

export interface OrthoOpts {
  /** Half-angle of the lock cone in degrees. Ignored when pxPerMm is given. */
  tolDeg?: number;
  /** Current zoom. When present the cone is distance-scaled for touch. */
  pxPerMm?: number;
  snapPx?: number;
  /** Lock unconditionally to the nearest axis. */
  force?: boolean;
  /** How far the raw touch was from the snapped point, mm. */
  rawDist?: number;
  /** Within this raw distance a named point counts as deliberately picked and
   *  is kept exact rather than projected onto the lock axis. */
  closeTol?: number;
  /** Extra lock directions in degrees — e.g. the headings of tubes already
   *  meeting the anchor, so "parallel to the down tube" is a real detent. */
  extraAxesDeg?: number[];
}

interface LockAxis {
  ux: number;
  uy: number;
  lock: 'h' | 'v' | 'par' | 'perp';
}

/**
 * Candidate lock directions for an anchor. If the anchor sits on a line, that
 * line's direction and normal come first — "along the tube I started from" and
 * "square off it". Screen axes are kept as fallbacks unless they duplicate the
 * line's own axes.
 */
export function lockAxesFor(anchor: { seg?: SnapSegment }, extraAxesDeg?: number[]): LockAxis[] {
  'worklet';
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
  const COS3 = Math.cos((3 * Math.PI) / 180);
  const dupe = (ux: number, uy: number): boolean => {
    for (let i = 0; i < axes.length; i++) {
      const a = axes[i]!;
      if (Math.abs(a.ux * ux + a.uy * uy) > COS3) return true;
    }
    return false;
  };
  if (extraAxesDeg) {
    for (let i = 0; i < extraAxesDeg.length; i++) {
      const r = (extraAxesDeg[i]! * Math.PI) / 180;
      const ux = Math.cos(r);
      const uy = Math.sin(r);
      if (!dupe(ux, uy)) axes.push({ ux, uy, lock: 'par' });
    }
  }
  if (!dupe(1, 0)) axes.push({ ux: 1, uy: 0, lock: 'h' });
  if (!dupe(0, 1)) axes.push({ ux: 0, uy: 1, lock: 'v' });
  return axes;
}

/**
 * Intersect the ray (origin + t·u) with segment ab.
 * Returns the point when the crossing lies within the segment (with a small
 * overshoot allowance), else null.
 */
export function intersectRaySeg(
  ox: number,
  oy: number,
  ux: number,
  uy: number,
  seg: SnapSegment,
): P2 | null {
  'worklet';
  const sdx = seg.bx - seg.ax;
  const sdy = seg.by - seg.ay;
  const denom = ux * sdy - uy * sdx;
  if (Math.abs(denom) < 1e-9) return null;
  const s = (ux * (oy - seg.ay) - uy * (ox - seg.ax)) / denom;
  if (s < -0.05 || s > 1.05) return null;
  return { x: seg.ax + s * sdx, y: seg.ay + s * sdy };
}

/**
 * Ortho lock relative to the measurement's anchor.
 *
 * Where ThistleCAD used a fixed 6° cone (right for a 1px mouse cursor), touch
 * needs the cone to shrink with distance: at 30 mm from the anchor, 22pt of
 * finger slop is roughly ±20° of angular error, so a fixed 6° cone is
 * unusable close in and far too grabby further out.
 */
export function orthoAdjust(
  r: SnapResult,
  anchor: P2 & { seg?: SnapSegment },
  opts: OrthoOpts = {},
): SnapResult {
  'worklet';
  const force = opts.force ?? false;
  const rawDist = opts.rawDist ?? Infinity;
  const closeTol = opts.closeTol ?? 0;
  const pxPerMm = opts.pxPerMm;
  const snapPx = opts.snapPx ?? SNAP_PX;

  const dx = r.x - anchor.x;
  const dy = r.y - anchor.y;
  const dist = Math.hypot(dx, dy);

  // Dead zone: too close to the anchor for a direction to mean anything.
  const tolMm = pxPerMm && pxPerMm > 0 ? snapPx / pxPerMm : 12;
  const minDist = force ? 2 : Math.max(8, tolMm);
  if (dist < minDist) return r;

  const tolDeg =
    pxPerMm && pxPerMm > 0
      ? clamp(rad2deg(Math.atan2(tolMm, dist)), 3, 25)
      : (opts.tolDeg ?? 6);

  const axes = lockAxesFor(anchor, opts.extraAxesDeg);
  let bestAxis: LockAxis | null = null;
  let bestDev = force ? Infinity : Math.sin((tolDeg * Math.PI) / 180);
  for (let i = 0; i < axes.length; i++) {
    const a = axes[i]!;
    const dev = Math.abs((dx * a.uy - dy * a.ux) / dist); // |sin| of deviation
    if (dev < bestDev) {
      bestDev = dev;
      bestAxis = a;
    }
  }
  if (!bestAxis) return r;

  // A named point the finger is directly on stays exact — a deliberate pick
  // must not be dragged onto an axis just because it was near one.
  if (!force && r.kind !== null && POINT_KINDS.indexOf(r.kind) >= 0 && !r.seg && rawDist <= closeTol) {
    return r;
  }

  const ux = bestAxis.ux;
  const uy = bestAxis.uy;
  const lock = bestAxis.lock;

  if (r.seg) {
    const hit = intersectRaySeg(anchor.x, anchor.y, ux, uy, r.seg);
    if (hit) return { x: hit.x, y: hit.y, kind: 'ortho', lock, ref: r.ref };
    // Line is (near-)parallel to the lock direction — fall through.
  }
  const along = dx * ux + dy * uy;
  return { x: anchor.x + ux * along, y: anchor.y + uy * along, kind: 'ortho', lock };
}
