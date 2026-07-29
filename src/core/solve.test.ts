import { describe, expect, it } from 'vitest';
import { stayTireClearance, tireSurfaceDistance } from './clearance';
import { defaultParams } from './defaults';
import { jointAngle, solveFrame } from './solve';
import { dist, dot, norm, sub } from './vec';

describe('solveFrame', () => {
  const p = defaultParams();
  const s = solveFrame(p);

  it('keeps the BB at the origin and levels the bike only slightly', () => {
    expect(s.points.bb).toEqual({ x: 0, y: 0, z: 0 });
    expect(Math.abs(s.derived.attitude)).toBeLessThan(0.5); // consistent preset
  });

  it('both tires touch the same horizontal ground line (exactly)', () => {
    const rearGround = s.points.rearAxle.y - s.derived.rearWheelRadius;
    const frontGround = s.points.frontAxle.y - s.derived.frontWheelRadius;
    expect(frontGround).toBeCloseTo(rearGround, 6);
    expect(s.derived.groundY).toBeCloseTo(rearGround, 6);
  });

  it('levels correctly with very unequal wheels', () => {
    const odd = solveFrame({
      ...p,
      frontWheel: { bsd: 622, tireWidth: 60 },
      rearWheel: { bsd: 559, tireWidth: 25 },
    });
    const rearGround = odd.points.rearAxle.y - odd.derived.rearWheelRadius;
    const frontGround = odd.points.frontAxle.y - odd.derived.frontWheelRadius;
    expect(frontGround).toBeCloseTo(rearGround, 6);
    expect(Math.abs(odd.derived.attitude)).toBeGreaterThan(1); // visibly tilted frame
  });

  it('preserves rigid dimensions under leveling', () => {
    expect(dist(s.points.htTop, s.points.bb)).toBeCloseTo(Math.hypot(p.stack, p.reach));
    expect(dist(s.points.htTop, s.points.htBottom)).toBeCloseTo(p.headTubeLength);
    expect(dist(s.points.stTop, s.points.bb)).toBeCloseTo(p.seatTubeLength);
    expect(Math.hypot(s.points.rearAxle.x, s.points.rearAxle.y)).toBeCloseTo(p.chainstayLength, 5);
    expect(s.points.rearAxle.z).toBeCloseTo(p.rearSpacing / 2);
  });

  it('head/seat tube angles shift only by the attitude (nose-up slackens both)', () => {
    const d = sub(s.points.htTop, s.points.htBottom);
    const htaActual = (Math.atan2(d.y, -d.x) * 180) / Math.PI;
    expect(htaActual).toBeCloseTo(p.headTubeAngle - s.derived.attitude, 3);
    const st = s.points.stTop;
    const staActual = (Math.atan2(st.y, -st.x) * 180) / Math.PI;
    expect(staActual).toBeCloseTo(p.seatTubeAngle - s.derived.attitude, 3);
  });

  it('front axle is forkOffset off the steering axis, axleToCrown along it', () => {
    const axis = norm(sub(s.points.htBottom, s.points.htTop));
    const rel = sub(s.points.frontAxle, s.points.crown);
    const along = dot(rel, axis);
    const perp = Math.hypot(rel.x - axis.x * along, rel.y - axis.y * along);
    expect(along).toBeCloseTo(p.forkAxleToCrown);
    expect(perp).toBeCloseTo(p.forkOffset);
  });

  it('computes effective top tube and trail (hand-checked)', () => {
    expect(s.derived.effectiveTopTube).toBeCloseTo(555.3, 0);
    expect(s.derived.trail).toBeCloseTo(58.2, 0);
  });

  it('tube placement offsets land on the parent tube axes', () => {
    expect(dist(s.points.ttAtHt, s.points.htTop)).toBeCloseTo(p.topTube.htOffset);
    expect(dist(s.points.ttAtSt, s.points.stTop)).toBeCloseTo(p.topTube.stOffset);
  });

  it('stay paths include via points with interpolated radii', () => {
    const cs = s.stays.chainstay;
    expect(cs.points.length).toBe(3); // dropout + 1 via + BB
    expect(cs.radii[0]).toBeCloseTo(p.chainstay.startDiameter / 2);
    expect(cs.radii[2]).toBeCloseTo(p.chainstay.endDiameter / 2);
    // via point bows outboard:
    expect(cs.points[1].z).toBeGreaterThan(cs.points[2].z);
    // radii interpolate monotonically for a taper:
    expect(cs.radii[1]).toBeGreaterThan(cs.radii[0]);
    expect(cs.radii[1]).toBeLessThan(cs.radii[2]);
  });

  it('dropout attach offsets move the stay ends off the axle', () => {
    const moved = solveFrame({
      ...p,
      dropout: { ...p.dropout, csAttach: { x: -12, y: 5 }, ssAttach: { x: 0, y: 18 } },
    });
    const dCs = sub(moved.points.csAtDropout, moved.points.rearAxle);
    expect(dCs.x).toBeCloseTo(-12);
    expect(dCs.y).toBeCloseTo(5);
    const dSs = sub(moved.points.ssAtDropout, moved.points.rearAxle);
    expect(dSs.y).toBeCloseTo(18);
  });

  it('exposes all seven miter joints with sensible angles', () => {
    expect(s.joints.map((j) => j.id)).toEqual([
      'tt-ht', 'tt-st', 'dt-ht', 'dt-bb', 'st-bb', 'ss-st', 'cs-bb',
    ]);
    for (const j of s.joints) {
      const a = jointAngle(j);
      expect(a).toBeGreaterThan(5);
      expect(a).toBeLessThanOrEqual(90);
    }
  });
});

describe('tire clearance', () => {
  it('matches an analytic point-to-torus distance', () => {
    // Ring radius 326 (622/2 + 30/2), tube radius 15 → tire OD radius 341.
    // A point straight behind the axle at radius 361, z=0 → 361-341 = 20.
    const d = tireSurfaceDistance({ x: -361, y: 0, z: 0 }, { x: 0, y: 0 }, 622, 30);
    expect(d).toBeCloseTo(20);
    // A point directly beside the ring (ρ = 326) at z = 40 → 40 - 15 = 25.
    const side = tireSurfaceDistance({ x: -326, y: 0, z: 40 }, { x: 0, y: 0 }, 622, 30);
    expect(side).toBeCloseTo(25);
  });

  it('reports plausible clearances for the default road frame', () => {
    const s = solveFrame(defaultParams());
    const c = s.clearances;
    for (const v of [c.tireToChainstay, c.tireToSeatstay, c.tireToSeatTube]) {
      expect(v).toBeGreaterThan(0); // no collision on the stock preset
      expect(v).toBeLessThan(120);
    }
  });

  it('clearance shrinks when the tire grows', () => {
    const p = defaultParams();
    const s30 = solveFrame(p);
    const s45 = solveFrame({ ...p, rearWheel: { bsd: 622, tireWidth: 45 } });
    expect(s45.clearances.tireToChainstay).toBeLessThan(s30.clearances.tireToChainstay);
    expect(s45.clearances.tireToSeatstay).toBeLessThan(s30.clearances.tireToSeatstay);
  });

  it('a wider lateral bow increases chainstay clearance', () => {
    const p = defaultParams();
    const narrow = solveFrame({
      ...p,
      chainstay: { ...p.chainstay, via: [{ t: 0.55, vertical: 0, lateral: 4 }] },
    });
    const wide = solveFrame({
      ...p,
      chainstay: { ...p.chainstay, via: [{ t: 0.55, vertical: 0, lateral: 20 }] },
    });
    expect(wide.clearances.tireToChainstay).toBeGreaterThan(narrow.clearances.tireToChainstay);
  });

  it('stayTireClearance finds the true minimum along a bent path', () => {
    const stay = {
      key: 'chainstay' as const,
      points: [
        { x: -420, y: 0, z: 60 },
        { x: -210, y: 0, z: 25 }, // pinch point near the tire
        { x: 0, y: 0, z: 30 },
      ],
      radii: [8, 10, 11],
      wallThickness: 0.9,
    };
    const res = stayTireClearance(stay, { x: -420, y: 0 }, 622, 30);
    expect(Number.isFinite(res.min)).toBe(true);
    // The minimum should be somewhere mid-stay, not at the ends.
    expect(res.at.x).toBeGreaterThan(-420);
    expect(res.at.x).toBeLessThan(0);
  });
});
