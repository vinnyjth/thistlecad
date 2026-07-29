import { copeTube } from './miter';
import type { MiterJoint } from './types';

type P = [number, number, number];
type Tri = [P, P, P];

/** Binary STL encoder. Units are mm (the slicer convention). */
export function binaryStl(tris: Tri[]): ArrayBuffer {
  const buf = new ArrayBuffer(84 + 50 * tris.length);
  const dv = new DataView(buf);
  // 80-byte header (left as zeros besides a signature), then triangle count.
  const sig = 'ThistleCAD binary STL';
  for (let i = 0; i < sig.length; i++) dv.setUint8(i, sig.charCodeAt(i));
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const [a, b, c] of tris) {
    // Normal from winding (right-hand rule).
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-12) {
      nx /= l; ny /= l; nz /= l;
    } else {
      nx = 0; ny = 0; nz = 1;
    }
    dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
    o += 12;
    for (const p of [a, b, c]) {
      dv.setFloat32(o, p[0], true);
      dv.setFloat32(o + 4, p[1], true);
      dv.setFloat32(o + 8, p[2], true);
      o += 12;
    }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}

/** Ring of points at `radius`, with per-sample height z(i). Local frame:
 * tube axis = +Z, φ=0 along +X (the cope's u direction). */
function ring(radius: number, n: number, z: (i: number) => number): P[] {
  const pts: P[] = [];
  for (let i = 0; i < n; i++) {
    const phi = -Math.PI + (2 * Math.PI * i) / n;
    pts.push([radius * Math.cos(phi), radius * Math.sin(phi), z(i)]);
  }
  return pts;
}

/** Side wall between two rings; `outward` flips winding for inner walls. */
function wall(lower: P[], upper: P[], tris: Tri[], outward = true): void {
  const n = lower.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (outward) {
      tris.push([lower[i], lower[j], upper[j]], [lower[i], upper[j], upper[i]]);
    } else {
      tris.push([lower[i], upper[j], lower[j]], [lower[i], upper[i], upper[j]]);
    }
  }
}

/**
 * Solid model of the coped tube end — for checking fit in a slicer/viewer or
 * printing a reference part. Tube axis = +Z, base (square) end at z=0.
 */
export function miteredTubeStl(joint: MiterJoint, extend = 40, segments = 128): ArrayBuffer {
  const cope = copeTube(joint.tube, joint.target, joint.tube.radius, segments);
  const r = joint.tube.radius;
  const zBase = cope.sMin - extend;
  const cut = cope.samples;
  const base = ring(r, segments, () => 0);
  const top = ring(r, segments, (i) => cut[i].s - zBase);

  const tris: Tri[] = [];
  wall(base, top, tris);

  // Base cap, normal −Z.
  const c0: P = [0, 0, 0];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tris.push([c0, base[j], base[i]]);
  }
  // Cut cap: fan from an axis point at the mean cut height.
  const zMean = cut.slice(0, segments).reduce((acc, s) => acc + s.s - zBase, 0) / segments;
  const cTop: P = [0, 0, zMean];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tris.push([cTop, top[i], top[j]]);
  }
  return binaryStl(tris);
}

/**
 * Printable saddle guide: a sleeve that slips over the tube; its end follows
 * the coping curve, so it can be used to scribe/check the miter.
 * Tube axis = +Z, square end of the sleeve at z=0.
 */
export function saddleGuideStl(
  joint: MiterJoint,
  opts: { wall?: number; clearance?: number; length?: number; segments?: number } = {},
): ArrayBuffer {
  const { wall: wallT = 2.4, clearance = 0.2, length = 35, segments = 128 } = opts;
  const ri = joint.tube.radius + clearance;
  const ro = ri + wallT;
  const inner = copeTube(joint.tube, joint.target, ri, segments);
  const outer = copeTube(joint.tube, joint.target, ro, segments);
  const zBase = Math.min(inner.sMin, outer.sMin) - length;

  const innerBase = ring(ri, segments, () => 0);
  const outerBase = ring(ro, segments, () => 0);
  const innerCut = ring(ri, segments, (i) => inner.samples[i].s - zBase);
  const outerCut = ring(ro, segments, (i) => outer.samples[i].s - zBase);

  const tris: Tri[] = [];
  wall(outerBase, outerCut, tris, true);
  wall(innerBase, innerCut, tris, false);
  // Base annulus, normal −Z.
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tris.push(
      [innerBase[i], outerBase[j], outerBase[i]],
      [innerBase[i], innerBase[j], outerBase[j]],
    );
  }
  // Cut face ribbon between the inner and outer cut curves.
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    tris.push(
      [innerCut[i], outerCut[i], outerCut[j]],
      [innerCut[i], outerCut[j], innerCut[j]],
    );
  }
  return binaryStl(tris);
}
