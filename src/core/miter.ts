import type { MiterJoint, Tube3D } from './types';
import { cross, dot, len, norm, scale, sub, v3, type Vec3 } from './vec';

/** One sample of a coping curve. `phi` is the angle around the cut tube
 * (0 = in the plane common to both tube axes, on the target-axis side);
 * `s` is the distance along the tube axis from `tube.a` to the cut edge. */
export interface CopeSample {
  phi: number;
  s: number;
  /** False if the surface line missed the target cylinder and the closest
   * approach was used instead (tube wider than target). */
  hit: boolean;
}

export interface Cope {
  samples: CopeSample[]; // φ from −π to π inclusive
  sMin: number;
  sMax: number;
  /** sMax − sMin: how much longer the long point is than the short point */
  depth: number;
  radius: number;
  circumference: number;
  /** Local frame: origin tube.a, w axis = tube direction (a→b) */
  frame: { origin: Vec3; d: Vec3; u: Vec3; v: Vec3 };
  anyMiss: boolean;
  degenerate: boolean; // axes (nearly) parallel — flat cut fallback
}

/**
 * Compute the coping (fishmouth) curve where `tube`'s far end meets the
 * `target` cylinder. Fully 3D: handles compound angles (e.g. stays).
 * `radius` overrides the cut-surface radius (used for saddle-guide walls).
 */
export function copeTube(
  tube: Tube3D,
  target: Tube3D,
  radius: number = tube.radius,
  n = 256,
): Cope {
  const d = norm(sub(tube.b, tube.a)); // toward the joint
  const dc = norm(sub(target.b, target.a));

  // Reference direction u: in the plane spanned by the two axes, ⊥ tube axis.
  let w = cross(d, dc);
  let degenerate = false;
  if (len(w) < 1e-9) {
    degenerate = true;
    w = Math.abs(d.z) < 0.9 ? cross(d, v3(0, 0, 1)) : cross(d, v3(1, 0, 0));
  }
  let u = norm(cross(w, d));
  if (dot(u, dc) < 0) u = scale(u, -1);
  const v = cross(d, u);

  const rc = target.radius;
  const samples: CopeSample[] = [];
  let sMin = Infinity;
  let sMax = -Infinity;
  let anyMiss = false;

  const nominal = dot(sub(tube.b, tube.a), d); // length of the tube

  for (let i = 0; i <= n; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / n;
    let s = nominal;
    let hit = true;

    if (!degenerate) {
      // Surface line: X(s) = A0 + s·d, distance to target axis must equal rc.
      const off = v3(
        radius * (Math.cos(phi) * u.x + Math.sin(phi) * v.x),
        radius * (Math.cos(phi) * u.y + Math.sin(phi) * v.y),
        radius * (Math.cos(phi) * u.z + Math.sin(phi) * v.z),
      );
      const m0 = sub(v3(tube.a.x + off.x, tube.a.y + off.y, tube.a.z + off.z), target.a);
      const md = sub(m0, scale(dc, dot(m0, dc)));
      const dd = sub(d, scale(dc, dot(d, dc)));
      const A = dot(dd, dd);
      const B = 2 * dot(md, dd);
      const C = dot(md, md) - rc * rc;
      if (A < 1e-12) {
        hit = false;
      } else {
        const disc = B * B - 4 * A * C;
        // Tolerance: tangent grazes (equal-diameter joints) dip a hair below
        // zero numerically — treat them as clean hits.
        const tol = 1e-6 * rc * rc * A;
        if (disc >= 0) {
          s = (-B - Math.sqrt(disc)) / (2 * A); // near-side (entry) intersection
        } else if (disc > -tol) {
          s = -B / (2 * A); // tangent point
        } else {
          s = -B / (2 * A); // closest approach — keeps the curve continuous
          hit = false;
          anyMiss = true;
        }
      }
    }

    samples.push({ phi, s, hit });
    if (s < sMin) sMin = s;
    if (s > sMax) sMax = s;
  }

  return {
    samples,
    sMin,
    sMax,
    depth: sMax - sMin,
    radius,
    circumference: 2 * Math.PI * radius,
    frame: { origin: tube.a, d, u, v },
    anyMiss,
    degenerate,
  };
}

export function copeJoint(j: MiterJoint, n = 256): Cope {
  return copeTube(j.tube, j.target, j.tube.radius, n);
}
