import type { Vec3 } from './vec';

/** A wheel: bead seat diameter (622 = 700c/29", 584 = 650b/27.5", 559 = 26")
 * plus tire width, which approximates tire height above the bead seat. */
export interface WheelParams {
  bsd: number;
  tireWidth: number;
}

export interface TubeProfile {
  /** Outside diameter, mm */
  diameter: number;
  /** Wall thickness, mm (informational; shown on templates) */
  wallThickness: number;
}

/** A via point shaping a stay, at fraction t along the chord
 * (0 = dropout end, 1 = frame end). Offsets are from the straight chord. */
export interface StayVia {
  t: number;
  /** + up, mm (world Y) */
  vertical: number;
  /** + outboard, mm (world Z, drive side) */
  lateral: number;
}

/** Shapeable stay: tapered diameter and an arbitrary list of via points.
 * Custom profiles are imported as JSON of this same shape. */
export interface StayShape {
  /** OD at the dropout end */
  startDiameter: number;
  /** OD at the frame end (BB shell / seat tube) */
  endDiameter: number;
  wallThickness: number;
  via: StayVia[];
}

export type DropoutStyle =
  | 'flatPlate'
  | 'hooded'
  | 'breezer'
  | 'track'
  | 'roadQR'
  | 'sliding'
  | 'rocker'
  | 'custom';

export interface DropoutParams {
  style: DropoutStyle;
  /** Axle diameter: 12 = thru-axle, 10 = QR */
  axleDiameter: number;
  /** Chainstay centerline landing point relative to the axle, side view mm
   * (+x forward, +y up) */
  csAttach: { x: number; y: number };
  /** Seatstay centerline landing point relative to the axle */
  ssAttach: { x: number; y: number };
  /** For style 'custom': closed outline polygon, mm relative to the axle */
  customOutline?: [number, number][];
}

export type TubeColorKey =
  | 'headTube'
  | 'topTube'
  | 'downTube'
  | 'seatTube'
  | 'chainstay'
  | 'seatstay'
  | 'fork'
  | 'background';

export interface FrameParams {
  name: string;

  // ---- Fit / primary geometry (mm / degrees) ----
  stack: number;
  reach: number;
  /** From horizontal, e.g. 73 */
  headTubeAngle: number;
  /** Effective (through BB), from horizontal */
  seatTubeAngle: number;
  headTubeLength: number;
  /** BB center to top of seat tube, along the tube (center-to-top) */
  seatTubeLength: number;
  /** BB center to rear axle, side view */
  chainstayLength: number;
  /** Rear axle height above BB center */
  bbDrop: number;

  // ---- Fork / headset ----
  forkAxleToCrown: number;
  forkOffset: number;
  /** Crown race to bottom of head tube, along steering axis */
  lowerHeadsetStack: number;

  // ---- Wheels / rear end ----
  frontWheel: WheelParams;
  rearWheel: WheelParams;
  /** Rear dropout spacing (OLD), e.g. 142 */
  rearSpacing: number;
  dropout: DropoutParams;

  // ---- Tubes & placement ----
  headTube: TubeProfile;
  topTube: TubeProfile & {
    /** TT centerline intersection, measured down the HT axis from HT top */
    htOffset: number;
    /** TT centerline intersection, measured down the ST axis from ST top */
    stOffset: number;
  };
  downTube: TubeProfile & {
    /** DT centerline intersection, measured up the HT axis from HT bottom */
    htOffset: number;
    /** Where the DT aims relative to BB center: forward(+x)/up(+y) offsets */
    bbOffsetX: number;
    bbOffsetY: number;
  };
  seatTube: TubeProfile;
  bbShell: { diameter: number; width: number };
  chainstay: StayShape & {
    /** Lateral (z) offset of the chainstay centerline where it meets the BB */
    bbLateralOffset: number;
  };
  seatstay: StayShape & {
    /** SS centerline intersection with ST, measured down the ST axis from ST top */
    stOffset: number;
    /** Lateral (z) offset of the seatstay centerline at the seat tube */
    stLateralOffset: number;
  };

  colors: Record<TubeColorKey, string>;
}

// ---- Solved geometry ----

export type TubeKey =
  | 'headTube'
  | 'topTube'
  | 'downTube'
  | 'seatTube'
  | 'chainstay'
  | 'seatstay'
  | 'bbShell';

export interface Tube3D {
  key: TubeKey;
  a: Vec3;
  b: Vec3;
  radius: number;
}

/** A solved stay: 3D polyline (drive side) with per-point radii. */
export interface StayPath {
  key: 'chainstay' | 'seatstay';
  points: Vec3[];
  radii: number[];
  wallThickness: number;
}

/** A miter: `tube` gets coped where it meets `target`. The tube axis is
 * oriented a → b with b at the joint. */
export interface MiterJoint {
  id: string;
  label: string;
  tube: Tube3D;
  target: Tube3D;
  wallThickness: number;
}

export interface FrameSolution {
  points: {
    bb: Vec3;
    htTop: Vec3;
    htBottom: Vec3;
    crown: Vec3;
    frontAxle: Vec3;
    rearAxle: Vec3; // drive side (z = rearSpacing/2); mirror for non-drive
    stTop: Vec3;
    ttAtHt: Vec3;
    ttAtSt: Vec3;
    dtAtHt: Vec3;
    dtAtBb: Vec3;
    ssAtSt: Vec3;
    csAtBb: Vec3;
    csAtDropout: Vec3;
    ssAtDropout: Vec3;
  };
  tubes: Record<Exclude<TubeKey, 'chainstay' | 'seatstay'>, Tube3D>;
  stays: { chainstay: StayPath; seatstay: StayPath };
  joints: MiterJoint[];
  clearances: {
    /** Min distance from tire surface to stay/tube surface, mm */
    tireToChainstay: number;
    tireToSeatstay: number;
    tireToSeatTube: number;
    /** Location of the chainstay minimum (drive side), for callouts */
    tireToChainstayAt: Vec3;
    tireToSeatstayAt: Vec3;
  };
  derived: {
    wheelbase: number;
    frontCenter: number;
    trail: number;
    effectiveTopTube: number;
    standoverHeight: number;
    groundY: number;
    frontWheelRadius: number;
    rearWheelRadius: number;
    rearTireHalfWidth: number;
    topTubeLength: number;
    downTubeLength: number;
    headTubeBottomHeight: number;
    /** How far the whole bike was rotated to sit level, degrees (+ = nose up) */
    attitude: number;
  };
}
