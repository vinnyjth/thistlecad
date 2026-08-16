// Vendored from ../../../src/ui/viewUtils.ts @ 9d6ac27 (ThistleCAD).
// Verbatim apart from types and this header. See VENDORED.md.

import type { Vec2 } from './vec2';

/**
 * Closed outline path for a tapered polyline: 2D points + per-point radii.
 *
 * The per-vertex normal is perpendicular to the *averaged* adjacent directions,
 * which is what keeps a bend smooth instead of showing a seam. This is why a
 * Tube is a polyline through bend nodes rather than a chain of separate edges.
 */
export function taperedPath(pts: Vec2[], radii: number[]): string {
  const n = pts.length;
  if (n < 2) return '';
  const normals: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(n - 1, i + 1)]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    normals.push({ x: -dy / l, y: dx / l });
  }
  const up = pts.map((p, i) => `${p.x + normals[i]!.x * radii[i]!},${p.y + normals[i]!.y * radii[i]!}`);
  const dn = pts
    .map((p, i) => `${p.x - normals[i]!.x * radii[i]!},${p.y - normals[i]!.y * radii[i]!}`)
    .reverse();
  return `M ${up.join(' L ')} L ${dn.join(' L ')} Z`;
}

/**
 * The same outline as an explicit point ring, for hit-testing and clearance
 * checks that need geometry rather than a string.
 */
export function taperedOutline(pts: Vec2[], radii: number[]): Vec2[] {
  const n = pts.length;
  if (n < 2) return [];
  const normals: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(n - 1, i + 1)]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    normals.push({ x: -dy / l, y: dx / l });
  }
  const up = pts.map((p, i) => ({
    x: p.x + normals[i]!.x * radii[i]!,
    y: p.y + normals[i]!.y * radii[i]!,
  }));
  const dn = pts
    .map((p, i) => ({
      x: p.x - normals[i]!.x * radii[i]!,
      y: p.y - normals[i]!.y * radii[i]!,
    }))
    .reverse();
  return [...up, ...dn];
}

/**
 * Resample a polyline through a Catmull-Rom spline. Used when a Tube has
 * `curve: 'smooth'` — a chopper's swooping down tube is one tube with bend
 * nodes, and this is what rounds it off.
 *
 * Returns both the densified points and the radii interpolated to match.
 */
export function smoothPolyline(
  pts: Vec2[],
  radii: number[],
  perSegment = 8,
): { pts: Vec2[]; radii: number[] } {
  const n = pts.length;
  if (n < 3) return { pts: [...pts], radii: [...radii] };

  const outPts: Vec2[] = [];
  const outRadii: number[] = [];
  const at = (i: number): Vec2 => pts[Math.max(0, Math.min(n - 1, i))]!;
  const rAt = (i: number): number => radii[Math.max(0, Math.min(n - 1, i))]!;

  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const r1 = rAt(i);
    const r2 = rAt(i + 1);
    for (let s = 0; s < perSegment; s++) {
      const t = s / perSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      // Centripetal-ish Catmull-Rom with the standard 0.5 tension.
      outPts.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
      outRadii.push(r1 + (r2 - r1) * t);
    }
  }
  outPts.push(at(n - 1));
  outRadii.push(rAt(n - 1));
  return { pts: outPts, radii: outRadii };
}
