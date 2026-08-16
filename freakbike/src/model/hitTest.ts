/**
 * What did the user just touch?
 *
 * Pure and testable, in drawing space (Y down), so the tool state machines
 * hold no geometry of their own.
 *
 * Order matters: nodes beat tubes beat parts. A node sitting on a tube must
 * be grabbable, and a tube crossing a wheel must be grabbable — otherwise the
 * thing on top is always the big flat part behind everything.
 */

import type { NodeId, PartId, Sketch, TubeId } from './doc';
import { tubePoints, tubeRadii } from './doc';
import { levelPoint } from './level';
import type { Placements } from './placement';
import { closestOnSegment, type Vec2 } from './vec2';

export type Hit =
  | { kind: 'node'; id: NodeId; p: Vec2 }
  | { kind: 'tube'; id: TubeId; segment: number; t: number; p: Vec2 }
  | { kind: 'part'; id: PartId; p: Vec2 }
  | { kind: 'none' };

export interface HitOpts {
  placements: Placements;
  theta?: number;
  /** Grab radius in world mm — derive from zoom so it is a constant 44pt. */
  tol: number;
}

export function hitTest(s: Sketch, at: Vec2, opts: HitOpts): Hit {
  const theta = opts.theta ?? 0;
  const to = (p: Vec2): Vec2 => {
    const l = levelPoint(p, theta);
    return { x: l.x, y: -l.y };
  };

  let best: Hit = { kind: 'none' };
  let bestD = opts.tol;

  for (const [id, n] of Object.entries(s.nodes)) {
    const p = to(n.p);
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = { kind: 'node', id: id as NodeId, p };
    }
  }
  if (best.kind === 'node') return best;

  for (const tube of s.tubes) {
    if (tube.hidden || tube.locked) continue;
    const pts = tubePoints(s, tube).map(to);
    const radii = tubeRadii(s, tube);
    for (let i = 0; i < pts.length - 1; i++) {
      const seg = closestOnSegment(at, pts[i]!, pts[i + 1]!);
      // Inside the tube counts as a hit, so fat tubes are easy to grab.
      const half = (radii[i]! + radii[i + 1]!) / 2;
      const d = Math.max(0, seg.d - half);
      if (d < bestD) {
        bestD = d;
        best = { kind: 'tube', id: tube.id, segment: i, t: seg.t, p: seg.p };
      }
    }
  }
  if (best.kind === 'tube') return best;

  // Parts last, and in reverse document order so the topmost wins.
  for (let i = s.parts.length - 1; i >= 0; i--) {
    const part = s.parts[i]!;
    if (part.locked) continue;
    const pl = opts.placements[part.id];
    if (!pl?.bounds) continue;
    const b = pl.bounds;
    // Bounds are in world space; convert the touch back rather than the box.
    const inv = levelPoint({ x: at.x, y: -at.y }, -theta);
    if (inv.x >= b.minX - opts.tol && inv.x <= b.maxX + opts.tol &&
        inv.y >= b.minY - opts.tol && inv.y <= b.maxY + opts.tol) {
      return { kind: 'part', id: part.id, p: to(pl.origin) };
    }
  }

  return best;
}
