/**
 * Touch-specific snapping: angle detents, length quantisation, and the
 * resolution order that ties everything together.
 *
 * The governing rule is that an explicitly-placed point always wins and stops
 * the search. Only when the finger is in open space do the inferred
 * constraints — angle, then length, then intersections, then grid — get a
 * say. Getting that order wrong makes the tool feel like it is arguing.
 *
 * Worklet-safe throughout.
 */

import { intersectRaySeg, snapTolMm, type SnapKind, type SnapResult } from './snap';
import { nearestPoint, type SnapIndex } from './snapIndex';
import { clamp, type Vec2 } from './vec2';

export interface TouchSnapOpts {
  /** Points per mm; drives every tolerance. */
  pxPerMm: number;
  /** Where the current stroke started, when drawing. */
  anchor?: Vec2;
  /** Extra heading detents in degrees (tubes meeting the anchor). */
  extraAxesDeg?: number[];
  /** Angle detent spacing. 0 disables angle snapping. */
  stepDeg?: number;
  /** Force the angle lock on regardless of tolerance. */
  lockAngles?: boolean;
  /** Quantise distance from the anchor to a round number. */
  lengthSnap?: boolean;
  gridMm?: number;
  snapPx?: number;
  enabled?: boolean;
}

export interface TouchSnapResult extends SnapResult {
  /** Heading from the anchor, once one exists. */
  angleDeg?: number;
  /** Distance from the anchor. */
  lengthMm?: number;
}

const norm180 = (d: number): number => {
  'worklet';
  let x = d;
  while (x > 180) x -= 360;
  while (x <= -180) x += 360;
  return x;
};

/**
 * Snap a heading to the nearest detent.
 *
 * `orthoAdjust` only offers four axes (the anchor line, its normal, and the
 * screen axes). Freeform drawing wants a full protractor, plus the directions
 * of tubes already meeting the anchor.
 */
export function angleSnap(
  headingDeg: number,
  stepDeg: number,
  tolDeg: number,
  extraAxesDeg?: number[],
): { deg: number; locked: boolean } {
  'worklet';
  let best = headingDeg;
  let bestErr = tolDeg;
  let locked = false;

  // Extra axes are tested FIRST so that a tie goes to them. They are the
  // meaningful detents — "parallel to the down tube", "straight on from this
  // tube" — whereas a multiple of 15 degrees is just a convenience. Losing a
  // tie to the generic grid would make the useful detent feel unreliable.
  if (extraAxesDeg) {
    for (let i = 0; i < extraAxesDeg.length; i++) {
      const err = Math.abs(norm180(extraAxesDeg[i]! - headingDeg));
      if (err < bestErr) {
        bestErr = err;
        best = extraAxesDeg[i]!;
        locked = true;
      }
    }
  }
  if (stepDeg > 0) {
    const snapped = Math.round(headingDeg / stepDeg) * stepDeg;
    const err = Math.abs(norm180(snapped - headingDeg));
    if (err < bestErr) {
      bestErr = err;
      best = snapped;
      locked = true;
    }
  }
  return { deg: best, locked };
}

/**
 * Round a length to a ladder appropriate to the zoom.
 *
 * Zoomed out, 1mm precision is meaningless and the ladder is coarse; zoomed
 * in, it tightens. A fixed step would either be unusable at one end or
 * useless at the other.
 */
export function lengthStepFor(pxPerMm: number): number {
  'worklet';
  if (pxPerMm < 0.1) return 50;
  if (pxPerMm < 0.25) return 25;
  if (pxPerMm < 0.6) return 10;
  if (pxPerMm < 1.5) return 5;
  return 1;
}

export function lengthSnap(
  lengthMm: number,
  step: number,
  tolMm: number,
): { mm: number; locked: boolean } {
  'worklet';
  if (step <= 0) return { mm: lengthMm, locked: false };
  const snapped = Math.round(lengthMm / step) * step;
  return Math.abs(snapped - lengthMm) <= tolMm
    ? { mm: snapped, locked: true }
    : { mm: lengthMm, locked: false };
}

const POINT_KINDS: string[] = ['node', 'mid', 'bend', 'mount', 'axle', 'ground', 'tire'];

/**
 * Resolve a raw touch into a snapped world point.
 *
 * Order:
 *   1. an explicit point in range wins outright
 *   2. otherwise, with an anchor: lock the heading, quantise the length, and
 *      try to land on any tube the locked ray crosses
 *   3. otherwise the grid, if on
 *   4. otherwise the raw point
 */
export function resolveTouch(
  index: SnapIndex,
  raw: Vec2,
  opts: TouchSnapOpts,
): TouchSnapResult {
  'worklet';
  if (opts.enabled === false) return { x: raw.x, y: raw.y, kind: null };

  const tol = snapTolMm(opts.pxPerMm, opts.snapPx);

  const hit = nearestPoint(index, raw, tol);
  if (hit) {
    const r: TouchSnapResult = {
      x: hit.point.x,
      y: hit.point.y,
      kind: hit.point.kind,
    };
    if (hit.point.ref !== undefined) r.ref = hit.point.ref;
    if (opts.anchor) {
      r.angleDeg = (Math.atan2(r.y - opts.anchor.y, r.x - opts.anchor.x) * 180) / Math.PI;
      r.lengthMm = Math.hypot(r.x - opts.anchor.x, r.y - opts.anchor.y);
    }
    return r;
  }

  const anchor = opts.anchor;
  if (anchor) {
    const dx = raw.x - anchor.x;
    const dy = raw.y - anchor.y;
    const dist = Math.hypot(dx, dy);
    if (dist > Math.max(8, tol)) {
      const heading = (Math.atan2(dy, dx) * 180) / Math.PI;
      // The cone shrinks with distance: at 30mm out, 22pt of finger slop is
      // about 20 degrees of angular error, so a fixed cone is unusable close
      // in and far too grabby further out.
      const tolDeg = opts.lockAngles
        ? 90
        : clamp((Math.atan2(tol, dist) * 180) / Math.PI, 3, 25);
      const step = opts.stepDeg ?? 15;
      const a = angleSnap(heading, step, tolDeg, opts.extraAxesDeg);

      const rad = (a.deg * Math.PI) / 180;
      const ux = Math.cos(rad);
      const uy = Math.sin(rad);

      let length = dist;
      let lengthLocked = false;
      if (opts.lengthSnap !== false) {
        const ls = lengthSnap(dist, lengthStepFor(opts.pxPerMm), tol * 0.5);
        length = ls.mm;
        lengthLocked = ls.locked;
      }

      if (a.locked) {
        // Landing exactly on a tube the locked ray crosses is usually what
        // was meant — it beats a quantised length.
        for (let i = 0; i < index.segments.length; i++) {
          const seg = index.segments[i]!;
          if (seg.kind === 'edge') continue;
          const cross = intersectRaySeg(anchor.x, anchor.y, ux, uy, seg);
          if (!cross) continue;
          const d = Math.hypot(cross.x - raw.x, cross.y - raw.y);
          if (d <= tol) {
            const out: TouchSnapResult = {
              x: cross.x,
              y: cross.y,
              kind: 'ortho',
              lock: 'angle',
              angleDeg: a.deg,
              lengthMm: Math.hypot(cross.x - anchor.x, cross.y - anchor.y),
              seg,
            };
            if (seg.ref !== undefined) out.ref = seg.ref;
            return out;
          }
        }
        const out: TouchSnapResult = {
          x: anchor.x + ux * length,
          y: anchor.y + uy * length,
          kind: 'ortho',
          lock: 'angle',
          angleDeg: a.deg,
          lengthMm: length,
        };
        return out;
      }

      if (lengthLocked) {
        return {
          x: anchor.x + (dx / dist) * length,
          y: anchor.y + (dy / dist) * length,
          kind: 'ortho',
          angleDeg: heading,
          lengthMm: length,
        };
      }

      return { x: raw.x, y: raw.y, kind: null, angleDeg: heading, lengthMm: dist };
    }
  }

  const grid = opts.gridMm ?? 0;
  if (grid > 0) {
    return {
      x: Math.round(raw.x / grid) * grid,
      y: Math.round(raw.y / grid) * grid,
      kind: 'grid' as SnapKind,
    };
  }

  return { x: raw.x, y: raw.y, kind: null };
}

/** Short label for the snap HUD chip — the replacement for hover feedback. */
export function snapLabel(r: TouchSnapResult): string {
  const bits: string[] = [];
  if (r.angleDeg !== undefined) bits.push(`${Math.round(norm180(r.angleDeg))}°`);
  if (r.lengthMm !== undefined) bits.push(`${Math.round(r.lengthMm)} mm`);
  if (r.kind && POINT_KINDS.indexOf(r.kind) >= 0) bits.push(r.kind);
  else if (r.lock === 'angle') bits.push('locked');
  else if (r.kind === 'grid') bits.push('grid');
  return bits.join(' · ');
}
