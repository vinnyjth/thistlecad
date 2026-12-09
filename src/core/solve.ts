import { stayTireClearance, tubeTireClearance } from './clearance';
import type {
  FrameParams,
  FrameSolution,
  MiterJoint,
  StayPath,
  StayShape,
  Tube3D,
} from './types';
import { addScaled, deg2rad, dist, norm, rad2deg, sub, v3, type Vec3 } from './vec';

const wheelRadius = (w: { bsd: number; tireWidth: number }): number =>
  w.bsd / 2 + w.tireWidth;

/** Solve the full frame skeleton from parameters. BB center at origin,
 * X forward, Y up, Z toward drive side. The whole assembly is rotated about
 * the BB so both tires sit on a horizontal ground line. */
export function solveFrame(p: FrameParams): FrameSolution {
  const bb = v3(0, 0, 0);

  // ---- Raw skeleton in frame coordinates ----

  const hta = deg2rad(p.headTubeAngle);
  const htDownRaw = v3(Math.cos(hta), -Math.sin(hta), 0);
  const htTopRaw = v3(p.reach, p.stack, 0);
  const htBottomRaw = addScaled(htTopRaw, htDownRaw, p.headTubeLength);

  const crownRaw = addScaled(htBottomRaw, htDownRaw, p.lowerHeadsetStack);
  const htPerp = v3(Math.sin(hta), Math.cos(hta), 0);
  const frontAxleRaw = addScaled(
    addScaled(crownRaw, htDownRaw, p.forkAxleToCrown),
    htPerp,
    p.forkOffset,
  );

  const sta = deg2rad(p.seatTubeAngle);
  const stUp = v3(-Math.cos(sta), Math.sin(sta), 0);
  const stTopRaw = addScaled(bb, stUp, p.seatTubeLength);

  const csRun = Math.sqrt(Math.max(0, p.chainstayLength ** 2 - p.bbDrop ** 2));
  const rearAxleRaw = v3(-csRun, p.bbDrop, p.rearSpacing / 2);

  // ---- Level the bike: rotate about the BB so both tires touch the ground ----

  const rF = wheelRadius(p.frontWheel);
  const rR = wheelRadius(p.rearWheel);
  const axleVec = sub(frontAxleRaw, rearAxleRaw);
  const dAxles = Math.hypot(axleVec.x, axleVec.y);
  const alpha = Math.atan2(axleVec.y, axleVec.x); // current axle-line angle
  const beta = Math.asin(Math.min(1, Math.max(-1, (rF - rR) / dAxles))); // required
  const theta = beta - alpha;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const rot = (q: Vec3): Vec3 => v3(q.x * cosT - q.y * sinT, q.x * sinT + q.y * cosT, q.z);

  const htTop = rot(htTopRaw);
  const htBottom = rot(htBottomRaw);
  const crown = rot(crownRaw);
  const frontAxle = rot(frontAxleRaw);
  const stTop = rot(stTopRaw);
  const rearAxle = rot(rearAxleRaw);
  const htDown = norm(sub(htBottom, htTop));
  const stUpL = norm(sub(stTop, bb));

  // ---- Tube endpoints from placement offsets (leveled space) ----

  const ttAtHt = addScaled(htTop, htDown, p.topTube.htOffset);
  const ttAtSt = addScaled(stTop, stUpL, -p.topTube.stOffset);
  const dtAtHt = addScaled(htBottom, htDown, -p.downTube.htOffset);
  const dtAtBb = rot(v3(p.downTube.bbOffsetX, p.downTube.bbOffsetY, 0));
  const ssOnAxis = addScaled(stTop, stUpL, -p.seatstay.stOffset);
  const ssAtSt = v3(ssOnAxis.x, ssOnAxis.y, p.seatstay.stLateralOffset);
  const csAtBb = v3(0, 0, p.chainstay.bbLateralOffset);

  // Stay landing points on the dropout. Parametric styles place them in
  // leveled space; library dropouts are drawn with +x along the axle→BB line
  // (as BikeCAD does), so their socket points rotate with it.
  const dropoutTheta =
    p.dropout.style === 'library' ? Math.atan2(bb.y - rearAxle.y, bb.x - rearAxle.x) : 0;
  const onDropout = (q: { x: number; y: number }): Vec3 => {
    const c = Math.cos(dropoutTheta);
    const s = Math.sin(dropoutTheta);
    return v3(rearAxle.x + q.x * c - q.y * s, rearAxle.y + q.x * s + q.y * c, rearAxle.z);
  };
  const csAtDropout = onDropout(p.dropout.csAttach);
  const ssAtDropout = onDropout(p.dropout.ssAttach);

  const tubes: FrameSolution['tubes'] = {
    headTube: { key: 'headTube', a: htTop, b: htBottom, radius: p.headTube.diameter / 2 },
    topTube: { key: 'topTube', a: ttAtSt, b: ttAtHt, radius: p.topTube.diameter / 2 },
    downTube: { key: 'downTube', a: dtAtBb, b: dtAtHt, radius: p.downTube.diameter / 2 },
    seatTube: { key: 'seatTube', a: bb, b: stTop, radius: p.seatTube.diameter / 2 },
    bbShell: {
      key: 'bbShell',
      a: v3(0, 0, -p.bbShell.width / 2),
      b: v3(0, 0, p.bbShell.width / 2),
      radius: p.bbShell.diameter / 2,
    },
  };

  const stays = {
    chainstay: buildStay('chainstay', csAtDropout, csAtBb, p.chainstay),
    seatstay: buildStay('seatstay', ssAtDropout, ssAtSt, p.seatstay),
  };

  // ---- Miter joints (stay joints use the frame-end segment) ----

  const flip = (t: Tube3D): Tube3D => ({ ...t, a: t.b, b: t.a });
  const stayEnd = (s: StayPath, key: Tube3D['key']): Tube3D => ({
    key,
    a: s.points[s.points.length - 2],
    b: s.points[s.points.length - 1],
    radius: s.radii[s.radii.length - 1],
  });
  const joints: MiterJoint[] = [
    joint('tt-ht', 'Top tube → Head tube', flip(tubes.topTube), tubes.headTube, p.topTube.wallThickness),
    joint('tt-st', 'Top tube → Seat tube', tubes.topTube, tubes.seatTube, p.topTube.wallThickness),
    joint('dt-ht', 'Down tube → Head tube', tubes.downTube, tubes.headTube, p.downTube.wallThickness),
    joint('dt-bb', 'Down tube → BB shell', flip(tubes.downTube), tubes.bbShell, p.downTube.wallThickness),
    joint('st-bb', 'Seat tube → BB shell', flip(tubes.seatTube), tubes.bbShell, p.seatTube.wallThickness),
    joint('ss-st', 'Seatstay → Seat tube', stayEnd(stays.seatstay, 'seatstay'), tubes.seatTube, p.seatstay.wallThickness),
    joint('cs-bb', 'Chainstay → BB shell', stayEnd(stays.chainstay, 'chainstay'), tubes.bbShell, p.chainstay.wallThickness),
  ];

  // ---- Clearances (rear wheel is centered on the bike midplane z = 0) ----

  const rearWheelCenter = { x: rearAxle.x, y: rearAxle.y };
  const csClear = stayTireClearance(stays.chainstay, rearWheelCenter, p.rearWheel.bsd, p.rearWheel.tireWidth);
  const ssClear = stayTireClearance(stays.seatstay, rearWheelCenter, p.rearWheel.bsd, p.rearWheel.tireWidth);
  const stClear = tubeTireClearance(tubes.seatTube, rearWheelCenter, p.rearWheel.bsd, p.rearWheel.tireWidth);

  // ---- Derived measurements (leveled space) ----

  const groundY = rearAxle.y - rR;
  const htaActual = Math.atan2(-htDown.y, htDown.x); // steering axis from horizontal
  const trail = (rF * Math.cos(htaActual) - p.forkOffset) / Math.sin(htaActual);
  const effectiveTopTube =
    htTop.x - (stTop.y !== 0 ? stTop.x * (htTop.y / stTop.y) : 0);
  const ttMid = addScaled(ttAtSt, sub(ttAtHt, ttAtSt), 0.5);
  const standoverHeight = ttMid.y + p.topTube.diameter / 2 - groundY;

  return {
    points: {
      bb,
      htTop,
      htBottom,
      crown,
      frontAxle,
      rearAxle,
      stTop,
      ttAtHt,
      ttAtSt,
      dtAtHt,
      dtAtBb,
      ssAtSt,
      csAtBb,
      csAtDropout,
      ssAtDropout,
    },
    tubes,
    stays,
    joints,
    clearances: {
      tireToChainstay: csClear.min,
      tireToSeatstay: ssClear.min,
      tireToSeatTube: stClear.min,
      tireToChainstayAt: csClear.at,
      tireToSeatstayAt: ssClear.at,
    },
    derived: {
      wheelbase: frontAxle.x - rearAxle.x,
      frontCenter: Math.hypot(frontAxle.x, frontAxle.y),
      trail,
      effectiveTopTube,
      standoverHeight,
      groundY,
      frontWheelRadius: rF,
      rearWheelRadius: rR,
      rearTireHalfWidth: p.rearWheel.tireWidth / 2,
      topTubeLength: dist(ttAtSt, ttAtHt),
      downTubeLength: dist(dtAtBb, dtAtHt),
      headTubeBottomHeight: htBottom.y - groundY,
      attitude: rad2deg(theta),
      dropoutAngle: rad2deg(dropoutTheta),
    },
  };
}

/** Build a stay polyline: chord A (dropout) → B (frame end), shaped by via
 * points; radii interpolate start→end diameter along t. */
function buildStay(key: StayPath['key'], a: Vec3, b: Vec3, shape: StayShape): StayPath {
  const chord = sub(b, a);
  const r0 = shape.startDiameter / 2;
  const r1 = shape.endDiameter / 2;
  const points: Vec3[] = [a];
  const radii: number[] = [r0];
  const vias = [...shape.via]
    .filter((v) => v.t > 0.001 && v.t < 0.999)
    .sort((x, y) => x.t - y.t);
  for (const v of vias) {
    const onChord = addScaled(a, chord, v.t);
    points.push(v3(onChord.x, onChord.y + v.vertical, onChord.z + v.lateral));
    radii.push(r0 + (r1 - r0) * v.t);
  }
  points.push(b);
  radii.push(r1);
  return { key, points, radii, wallThickness: shape.wallThickness };
}

function joint(
  id: string,
  label: string,
  tube: Tube3D,
  target: Tube3D,
  wallThickness: number,
): MiterJoint {
  return { id, label, tube, target, wallThickness };
}

/** Angle between a tube and its miter target, degrees (0..90). */
export function jointAngle(j: MiterJoint): number {
  const dTube = norm(sub(j.tube.b, j.tube.a));
  const dTarget = norm(sub(j.target.b, j.target.a));
  const c = Math.abs(dTube.x * dTarget.x + dTube.y * dTarget.y + dTube.z * dTarget.z);
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
}

export function wheelRadiusOf(w: { bsd: number; tireWidth: number }): number {
  return wheelRadius(w);
}

export type { Vec3 };
