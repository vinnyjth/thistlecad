import { describe, expect, it } from 'vitest';
import { defaultParams } from './defaults';
import { copeJoint, copeTube } from './miter';
import { solveFrame } from './solve';
import { binaryStl, miteredTubeStl, saddleGuideStl } from './stl';
import type { Tube3D } from './types';
import { v3 } from './vec';

const tube = (a: [number, number, number], b: [number, number, number], r: number): Tube3D => ({
  key: 'topTube',
  a: v3(...a),
  b: v3(...b),
  radius: r,
});

describe('copeTube', () => {
  it('matches the analytic solution for a perpendicular joint', () => {
    // Tube along +X (r=10) meets a cylinder on the Z axis (R=20) at the origin:
    // s(φ) = 100 − sqrt(R² − r²·sin²φ), measuring s from x=−100.
    const t = tube([-100, 0, 0], [0, 0, 0], 10);
    const target = tube([0, 0, -50], [0, 0, 50], 20);
    const cope = copeTube(t, target);
    for (const { phi, s, hit } of cope.samples) {
      const expected = 100 - Math.sqrt(20 ** 2 - 10 ** 2 * Math.sin(phi) ** 2);
      expect(hit).toBe(true);
      expect(s).toBeCloseTo(expected, 6);
    }
    expect(cope.sMin).toBeCloseTo(80);
    expect(cope.sMax).toBeCloseTo(100 - Math.sqrt(300));
    expect(cope.depth).toBeCloseTo(20 - Math.sqrt(300));
  });

  it('equal radii, perpendicular: depth equals the shared radius', () => {
    const t = tube([-100, 0, 0], [0, 0, 0], 15);
    const target = tube([0, 0, -50], [0, 0, 50], 15);
    const cope = copeTube(t, target);
    expect(cope.depth).toBeCloseTo(15, 3);
    expect(cope.anyMiss).toBe(false);
  });

  it('in-plane angled joints are symmetric about φ=0', () => {
    // 60° joint in the XY plane.
    const t = tube([-100, -100, 0], [0, 0, 0], 12);
    const target = tube([0, -50, 0], [0, 50, 0], 18);
    const cope = copeTube(t, target);
    const n = cope.samples.length - 1;
    for (let i = 0; i < n / 2; i++) {
      expect(cope.samples[i].s).toBeCloseTo(cope.samples[n - i].s, 6);
    }
  });

  it('falls back to closest approach when the tube overhangs the target', () => {
    const t = tube([-100, 0, 0], [0, 0, 0], 30); // wider than target
    const target = tube([0, 0, -50], [0, 0, 50], 12);
    const cope = copeTube(t, target);
    expect(cope.anyMiss).toBe(true);
    for (const s of cope.samples) expect(Number.isFinite(s.s)).toBe(true);
  });

  it('handles every joint of the default frame without NaN', () => {
    const s = solveFrame(defaultParams());
    for (const j of s.joints) {
      const cope = copeJoint(j);
      expect(cope.degenerate).toBe(false);
      for (const smp of cope.samples) expect(Number.isFinite(smp.s)).toBe(true);
      expect(cope.depth).toBeGreaterThan(0);
      expect(cope.depth).toBeLessThan(200);
    }
  });

  it('compound (skew-axis) joints produce asymmetric curves', () => {
    const s = solveFrame(defaultParams());
    // The seatstay meets the seat tube offset laterally — skew axes — so the
    // cope should NOT be mirror-symmetric. (cs-bb stays symmetric: its BB
    // endpoint lies on the shell axis, making that joint planar.)
    const ssSt = s.joints.find((j) => j.id === 'ss-st')!;
    const cope = copeJoint(ssSt);
    const n = cope.samples.length - 1;
    let maxAsym = 0;
    for (let i = 0; i < n / 2; i++) {
      maxAsym = Math.max(maxAsym, Math.abs(cope.samples[i].s - cope.samples[n - i].s));
    }
    expect(maxAsym).toBeGreaterThan(0.01);
  });
});

describe('STL generation', () => {
  const s = solveFrame(defaultParams());
  const ttHt = s.joints.find((j) => j.id === 'tt-ht')!;

  it('encodes valid binary STL', () => {
    const buf = binaryStl([
      [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    ]);
    expect(buf.byteLength).toBe(84 + 50);
    const dv = new DataView(buf);
    expect(dv.getUint32(80, true)).toBe(1);
    // Normal of that triangle is +Z.
    expect(dv.getFloat32(84 + 8, true)).toBeCloseTo(1);
  });

  it('mitered tube end has the right size and finite coordinates', () => {
    const buf = miteredTubeStl(ttHt, 40, 64);
    const dv = new DataView(buf);
    const n = dv.getUint32(80, true);
    expect(buf.byteLength).toBe(84 + 50 * n);
    expect(n).toBe(64 * 4); // wall(128) + base fan(64) + cut fan(64)
    let maxR = 0;
    for (let t = 0; t < n; t++) {
      for (let vi = 0; vi < 3; vi++) {
        const o = 84 + 50 * t + 12 + 12 * vi;
        const x = dv.getFloat32(o, true);
        const y = dv.getFloat32(o + 4, true);
        const z = dv.getFloat32(o + 8, true);
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        maxR = Math.max(maxR, Math.hypot(x, y));
        expect(z).toBeGreaterThanOrEqual(-1e-3);
      }
    }
    expect(maxR).toBeCloseTo(ttHt.tube.radius, 3);
  });

  it('saddle guide stays within its outer radius', () => {
    const buf = saddleGuideStl(ttHt, { segments: 64 });
    const dv = new DataView(buf);
    const n = dv.getUint32(80, true);
    const ro = ttHt.tube.radius + 0.2 + 2.4;
    for (let t = 0; t < n; t++) {
      for (let vi = 0; vi < 3; vi++) {
        const o = 84 + 50 * t + 12 + 12 * vi;
        const r = Math.hypot(dv.getFloat32(o, true), dv.getFloat32(o + 4, true));
        expect(r).toBeLessThanOrEqual(ro + 1e-3);
        expect(r).toBeGreaterThanOrEqual(ttHt.tube.radius + 0.2 - 1e-3);
      }
    }
  });
});
