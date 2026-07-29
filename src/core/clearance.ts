import type { StayPath, Tube3D } from './types';
import { addScaled, sub, type Vec3 } from './vec';

/**
 * Tire ↔ tube clearance. The tire is modeled as a torus: ring radius
 * bsd/2 + tireWidth/2, tube radius tireWidth/2, axis along Z through the
 * wheel center (the wheel is centered on the bike's midplane, z = 0).
 */

/** Distance from a point to the tire *surface* (negative = inside). */
export function tireSurfaceDistance(
  p: Vec3,
  wheelCenter: { x: number; y: number },
  bsd: number,
  tireWidth: number,
): number {
  const ringR = bsd / 2 + tireWidth / 2;
  const rho = Math.hypot(p.x - wheelCenter.x, p.y - wheelCenter.y);
  const dRing = Math.hypot(rho - ringR, p.z); // wheel midplane is z = 0
  return dRing - tireWidth / 2;
}

export interface ClearanceResult {
  /** Min gap between the two surfaces, mm (negative = collision) */
  min: number;
  /** Point on the stay centerline where the minimum occurs */
  at: Vec3;
}

/** Minimum clearance between a stay (polyline w/ per-point radii) and the tire. */
export function stayTireClearance(
  stay: StayPath,
  wheelCenter: { x: number; y: number },
  bsd: number,
  tireWidth: number,
  samplesPerSegment = 40,
): ClearanceResult {
  let min = Infinity;
  let at = stay.points[0];
  for (let i = 0; i < stay.points.length - 1; i++) {
    const a = stay.points[i];
    const d = sub(stay.points[i + 1], a);
    for (let k = 0; k <= samplesPerSegment; k++) {
      const t = k / samplesPerSegment;
      const p = addScaled(a, d, t);
      const r = stay.radii[i] + (stay.radii[i + 1] - stay.radii[i]) * t;
      const c = tireSurfaceDistance(p, wheelCenter, bsd, tireWidth) - r;
      if (c < min) {
        min = c;
        at = p;
      }
    }
  }
  return { min, at };
}

/** Minimum clearance between a straight tube and the tire. */
export function tubeTireClearance(
  tube: Tube3D,
  wheelCenter: { x: number; y: number },
  bsd: number,
  tireWidth: number,
  samples = 100,
): ClearanceResult {
  let min = Infinity;
  let at = tube.a;
  const d = sub(tube.b, tube.a);
  for (let k = 0; k <= samples; k++) {
    const p = addScaled(tube.a, d, k / samples);
    const c = tireSurfaceDistance(p, wheelCenter, bsd, tireWidth) - tube.radius;
    if (c < min) {
      min = c;
      at = p;
    }
  }
  return { min, at };
}
