/**
 * Snap candidates, built from the sketch graph.
 *
 * This replaces ThistleCAD's buildSnapModel, which consumed a FrameSolution —
 * a thing this app has no equivalent of. Everything here comes out of the
 * drawing itself: node positions, tube bends and midpoints, silhouette edges,
 * part mount sockets, wheel rims, and the ground line.
 *
 * The output is plain arrays of plain objects so it can be handed to the
 * Reanimated UI thread once per document change and read from a worklet
 * thereafter — never rebuilt per frame.
 */

import { getPart } from '../parts/registry';
import type { Sketch } from './doc';
import { tubePoints, tubeRadii } from './doc';
import { levelPoint } from './level';
import type { Placements } from './placement';
import type { SnapCircle, SnapModel, SnapPoint, SnapSegment } from './snap';
import type { Vec2 } from './vec2';

export interface BuildIndexOpts {
  placements: Placements;
  /** Rotation to apply, so the index matches what is on screen. */
  theta?: number;
  groundY?: number;
  /** Omit these node ids — typically the node being dragged, which must not
   *  snap to itself. */
  exclude?: Set<string>;
  /** Include tube silhouette edges. Off while drawing, since landing on the
   *  side of a tube is rarely what you meant mid-stroke. */
  includeEdges?: boolean;
}

/** A spatial grid over the snap points, so a 300-node bike does not need a
 *  linear scan at display rate. */
export interface SnapIndex extends SnapModel {
  /** Cell size in mm. */
  cell: number;
  /** Cell key -> indices into `points`. */
  buckets: Record<string, number[]>;
}

const CELL = 50;
const key = (cx: number, cy: number): string => `${cx},${cy}`;

export function buildSnapIndex(s: Sketch, opts: BuildIndexOpts): SnapIndex {
  const theta = opts.theta ?? 0;
  const exclude = opts.exclude ?? new Set<string>();
  const points: SnapPoint[] = [];
  const segments: SnapSegment[] = [];
  const circles: SnapCircle[] = [];

  // Drawing space: level, then flip Y, exactly as scene.ts does. Snapping has
  // to agree with what is actually on screen or the indicator lands elsewhere
  // than the geometry it claims to be on.
  const at = (p: Vec2): Vec2 => {
    const l = levelPoint(p, theta);
    return { x: l.x, y: -l.y };
  };

  for (const [id, n] of Object.entries(s.nodes)) {
    if (exclude.has(id)) continue;
    const p = at(n.p);
    points.push({ x: p.x, y: p.y, kind: 'node', ref: `node:${id}` });
  }

  for (const tube of s.tubes) {
    if (tube.hidden) continue;
    const pts = tubePoints(s, tube).map(at);
    const radii = tubeRadii(s, tube);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      segments.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, kind: 'axis', ref: `tube:${tube.id}:${i}` });
      points.push({
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        kind: 'mid',
        ref: `tube:${tube.id}:${i}`,
      });
      if (opts.includeEdges) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const l = Math.hypot(dx, dy) || 1;
        const nx = -dy / l;
        const ny = dx / l;
        for (const sign of [1, -1]) {
          segments.push({
            ax: a.x + nx * radii[i]! * sign,
            ay: a.y + ny * radii[i]! * sign,
            bx: b.x + nx * radii[i + 1]! * sign,
            by: b.y + ny * radii[i + 1]! * sign,
            kind: 'edge',
            ref: `tube:${tube.id}:${i}`,
          });
        }
      }
    }
    // Interior vertices are bends the user can grab directly.
    for (let i = 1; i < pts.length - 1; i++) {
      points.push({ x: pts[i]!.x, y: pts[i]!.y, kind: 'bend', ref: `tube:${tube.id}:${i}` });
    }
  }

  for (const part of s.parts) {
    const pl = opts.placements[part.id];
    if (!pl?.build) continue;
    for (const m of pl.build.mounts) {
      const w = pl.mounts[m.id];
      if (!w) continue;
      const p = at(w.p);
      points.push({ x: p.x, y: p.y, kind: 'mount', ref: `part:${part.id}:${m.id}` });
    }
    // Tire rim, for measuring to the edge of a wheel.
    if (pl.groundRadius !== undefined) {
      const hub = pl.mounts['axle']?.p ?? pl.origin;
      const c = at(hub);
      circles.push({ cx: c.x, cy: c.y, r: pl.groundRadius, kind: 'tire', ref: `part:${part.id}` });
    }
    void getPart(part.def);
  }

  if (opts.groundY !== undefined) {
    const y = -opts.groundY;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
    }
    if (Number.isFinite(minX)) {
      segments.push({ ax: minX - 600, ay: y, bx: maxX + 600, by: y, kind: 'ground', ref: 'ground' });
    }
  }

  const buckets: Record<string, number[]> = {};
  points.forEach((p, i) => {
    const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL));
    (buckets[k] ??= []).push(i);
  });

  return { points, segments, circles, cell: CELL, buckets };
}

/**
 * Nearest point candidate using the grid.
 *
 * Only the cells within the tolerance are visited, so cost is proportional to
 * the snap radius rather than to how big the bike is.
 */
export function nearestPoint(
  index: SnapIndex,
  p: Vec2,
  tol: number,
): { point: SnapPoint; d: number } | null {
  'worklet';
  const r = Math.ceil(tol / index.cell);
  const cx = Math.floor(p.x / index.cell);
  const cy = Math.floor(p.y / index.cell);
  let best: SnapPoint | null = null;
  let bestD = tol;
  for (let ix = cx - r; ix <= cx + r; ix++) {
    for (let iy = cy - r; iy <= cy + r; iy++) {
      const ids = index.buckets[`${ix},${iy}`];
      if (!ids) continue;
      for (let n = 0; n < ids.length; n++) {
        const sp = index.points[ids[n]!]!;
        const d = Math.hypot(sp.x - p.x, sp.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = sp;
        }
      }
    }
  }
  return best ? { point: best, d: bestD } : null;
}

/** Headings, in degrees, of every tube meeting `at` — the detents that make
 *  "parallel to the down tube" and "straight on from here" real. */
export function headingsAt(index: SnapIndex, at: Vec2, tol = 1): number[] {
  const out: number[] = [];
  for (const seg of index.segments) {
    if (seg.kind !== 'axis') continue;
    const ends: [number, number][] = [
      [seg.ax, seg.ay],
      [seg.bx, seg.by],
    ];
    for (const [x, y] of ends) {
      if (Math.hypot(x - at.x, y - at.y) > tol) continue;
      const other = x === seg.ax && y === seg.ay ? [seg.bx, seg.by] : [seg.ax, seg.ay];
      const deg = (Math.atan2(other[1]! - at.y, other[0]! - at.x) * 180) / Math.PI;
      out.push(deg, deg + 180);
    }
  }
  return out;
}
