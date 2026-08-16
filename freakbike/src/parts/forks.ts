/**
 * Forks.
 *
 * Local origin is the CROWN, with the steering axis running along local -Y.
 * That means placement only has to align the crown with the head tube's lower
 * end and match the head angle — the axle then falls out of the fork's own
 * length and offset, which is exactly the relationship a builder thinks in.
 *
 * Axle-to-crown and offset ranges are real-world figures. They matter more
 * here than they look: trail is what decides whether a bike is rideable, and
 * on a chopper the difference between a 100mm and a 180mm tree offset is the
 * difference between "stable" and "steers the wrong way".
 */

import {
  boundsOfShapes,
  num,
  quad,
  str,
  taperRadii,
  type PartDef,
  type PartShape,
} from './types';
import type { Vec2 } from '../model/vec2';

/**
 * A blade running from the crown to the axle.
 *
 * `bend` pulls the bezier control point sideways: 0 gives a straight blade
 * (track fork), 1 gives the pronounced forward curve of a randonneur fork.
 * The offset is achieved by where the axle ends up, not by the curve alone,
 * so a straight-blade fork with offset still works — that is a raked crown,
 * which is how track and chopper forks actually get their offset.
 */
function blade(length: number, offset: number, bend: number, dia: number): PartShape {
  const crown: Vec2 = { x: 0, y: 0 };
  const axle: Vec2 = { x: offset, y: -length };
  // Control point sits down the steering axis, then pushed forward by bend.
  const ctrl: Vec2 = { x: offset * (1 - bend) * 0.15 + bend * offset * 0.2, y: -length * 0.62 };
  const pts = quad(crown, ctrl, axle, 14);
  return {
    kind: 'taper',
    pts,
    radii: taperRadii(dia / 2, Math.max(4, dia / 2 - 4), pts.length),
    fill: 'body',
  };
}

function crownBlock(width: number, height: number): PartShape {
  return {
    kind: 'poly',
    pts: [
      { x: -width / 2, y: height },
      { x: width / 2, y: height },
      { x: width / 2, y: -height * 0.5 },
      { x: -width / 2, y: -height * 0.5 },
    ],
    fill: 'body',
    closed: true,
  };
}

interface ForkOpts {
  id: string;
  name: string;
  tags: string[];
  suits: PartDef['suits'];
  a2c: { min: number; max: number; def: number };
  offset: { min: number; max: number; def: number };
  bend: number;
  dia: number;
  /** Extra shapes drawn on top, given the resolved geometry. */
  extra?: (g: { length: number; offset: number; dia: number }) => PartShape[];
  /** How far the steerer can run above the crown, for the mast check. */
  steererMax?: number;
}

function makeFork(o: ForkOpts): PartDef {
  return {
    id: o.id,
    name: o.name,
    category: 'fork',
    tags: o.tags,
    suits: o.suits,
    naturalSize: { w: Math.abs(o.offset.def) + o.dia * 2, h: o.a2c.def + 40 },
    params: [
      { key: 'length', label: 'Axle→crown', kind: 'number', min: o.a2c.min, max: o.a2c.max, step: 5, default: o.a2c.def, unit: 'mm' },
      { key: 'offset', label: 'Offset', kind: 'number', min: o.offset.min, max: o.offset.max, step: 1, default: o.offset.def, unit: 'mm' },
      { key: 'bend', label: 'Blade bend', kind: 'number', min: 0, max: 1, step: 0.05, default: o.bend },
      { key: 'dia', label: 'Blade Ø', kind: 'number', min: 12, max: 70, step: 1, default: o.dia, unit: 'mm' },
      { key: 'steerer', label: 'Steerer above crown', kind: 'number', min: 0, max: o.steererMax ?? 300, step: 5, default: 150, unit: 'mm' },
    ],
    build: (p) => {
      const length = num(p, 'length', o.a2c.def);
      const offset = num(p, 'offset', o.offset.def);
      const bend = num(p, 'bend', o.bend);
      const dia = num(p, 'dia', o.dia);
      const steerer = num(p, 'steerer', 150);
      const shapes: PartShape[] = [
        blade(length, offset, bend, dia),
        crownBlock(dia * 2.2, 14),
        { kind: 'line', a: { x: 0, y: 0 }, b: { x: 0, y: steerer }, width: 28.6, fill: 'body' },
        ...(o.extra ? o.extra({ length, offset, dia }) : []),
      ];
      return {
        shapes,
        mounts: [
          { id: 'crown', p: { x: 0, y: 0 }, dir: 90, accepts: ['headsetLower'], key: '1-1/8' },
          { id: 'steererTop', p: { x: 0, y: steerer }, dir: 90, accepts: ['steererTop'], key: '1-1/8' },
          { id: 'tip', p: { x: offset, y: -length }, dir: 0, accepts: ['forkTip', 'hubAxle'] },
        ],
        bounds: boundsOfShapes(shapes),
      };
    },
  };
}

export const forkRoad = makeFork({
  id: 'fork.road',
  name: 'Road fork',
  tags: ['road', 'rigid'],
  suits: ['blank', 'freakbike', 'tandem'],
  a2c: { min: 355, max: 412, def: 372 },
  offset: { min: 28, max: 72, def: 45 },
  bend: 0.45,
  dia: 26,
});

export const forkTrack = makeFork({
  id: 'fork.track',
  name: 'Track fork (straight blade)',
  tags: ['track', 'straight', 'rigid'],
  suits: ['blank', 'freakbike'],
  a2c: { min: 355, max: 385, def: 368 },
  offset: { min: 20, max: 45, def: 32 },
  bend: 0,
  dia: 26,
});

export const forkMtb = makeFork({
  id: 'fork.mtb',
  name: 'Rigid MTB fork',
  tags: ['mtb', 'rigid', 'unicrown', '26"'],
  suits: ['tallbike', 'longtail', 'freakbike', 'cruiser', 'blank'],
  a2c: { min: 390, max: 470, def: 418 },
  offset: { min: 30, max: 55, def: 43 },
  bend: 0.2,
  dia: 30,
  steererMax: 1800, // tall bikes run an extremely long steerer through a mast
});

export const forkSuspension = makeFork({
  id: 'fork.suspension',
  name: 'Suspension fork',
  tags: ['mtb', 'suspension'],
  suits: ['freakbike', 'blank'],
  a2c: { min: 440, max: 580, def: 478 },
  offset: { min: 37, max: 55, def: 44 },
  bend: 0,
  dia: 36,
  extra: ({ length, dia }) => [
    // Lowers: the fat section from roughly a third of the way down.
    {
      kind: 'line',
      a: { x: 0, y: -length * 0.42 },
      b: { x: 0, y: -length * 0.95 },
      width: dia * 1.5,
      fill: 'dark',
    },
  ],
});

export const forkBmx = makeFork({
  id: 'fork.bmx',
  name: 'BMX fork',
  tags: ['bmx', '20"', 'rigid'],
  suits: ['bmx', 'swingbike', 'freakbike', 'driftTrike'],
  a2c: { min: 310, max: 375, def: 340 },
  offset: { min: 20, max: 40, def: 32 },
  bend: 0.1,
  dia: 28,
});

export const forkCargo = makeFork({
  id: 'fork.cargo',
  name: 'Cargo / long-john blade',
  tags: ['cargo', 'small wheel'],
  suits: ['frontLoad', 'longtail'],
  a2c: { min: 330, max: 420, def: 375 },
  offset: { min: 30, max: 70, def: 48 },
  bend: 0.15,
  dia: 32,
});

/**
 * Springer fork. The "offset" here is the rocker's forward throw rather than
 * a blade curve, which is why the silhouette gets a second, shorter leg plus
 * the spring stack above the crown.
 */
export const forkSpringer: PartDef = {
  id: 'fork.springer',
  name: 'Springer fork',
  category: 'fork',
  tags: ['cruiser', 'chopper', 'vintage', 'sprung'],
  suits: ['chopper', 'cruiser', 'freakbike'],
  naturalSize: { w: 220, h: 460 },
  params: [
    { key: 'length', label: 'Axle→crown', kind: 'number', min: 340, max: 460, step: 5, default: 380, unit: 'mm' },
    { key: 'offset', label: 'Rocker throw', kind: 'number', min: 40, max: 160, step: 1, default: 95, unit: 'mm' },
    { key: 'dia', label: 'Leg Ø', kind: 'number', min: 14, max: 40, step: 1, default: 22, unit: 'mm' },
    { key: 'steerer', label: 'Steerer above crown', kind: 'number', min: 0, max: 400, step: 5, default: 170, unit: 'mm' },
  ],
  build: (p) => {
    const length = num(p, 'length', 380);
    const offset = num(p, 'offset', 95);
    const dia = num(p, 'dia', 22);
    const steerer = num(p, 'steerer', 170);
    const axle: Vec2 = { x: offset, y: -length };
    // Main (rigid) leg runs straight down; the rocker leg trails behind it.
    const mainBottom: Vec2 = { x: offset * 0.35, y: -length * 0.93 };
    const shapes: PartShape[] = [
      { kind: 'taper', pts: [{ x: 0, y: 0 }, mainBottom], radii: [dia / 2, dia / 2 - 3], fill: 'body' },
      { kind: 'taper', pts: [mainBottom, axle], radii: [dia / 2 - 3, dia / 2 - 4], fill: 'body' },
      // Sprung leg, parallel and ahead.
      { kind: 'taper', pts: [{ x: 12, y: 10 }, { x: offset * 0.55, y: -length * 0.9 }], radii: [dia / 2 - 4, dia / 2 - 5], fill: 'body' },
      { kind: 'line', a: { x: offset * 0.55, y: -length * 0.9 }, b: axle, width: dia - 8, fill: 'body' },
      // Coil stack above the crown.
      { kind: 'ring', c: { x: 16, y: 46 }, r: 20, width: 8, fill: 'accent' },
      crownBlock(dia * 2.4, 14),
      { kind: 'line', a: { x: 0, y: 0 }, b: { x: 0, y: steerer }, width: 28.6, fill: 'body' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'crown', p: { x: 0, y: 0 }, dir: 90, accepts: ['headsetLower'], key: '1-1/8' },
        { id: 'steererTop', p: { x: 0, y: steerer }, dir: 90, accepts: ['steererTop'], key: '1-1/8' },
        { id: 'tip', p: axle, dir: 0, accepts: ['forkTip', 'hubAxle'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

/**
 * Triple-tree chopper fork.
 *
 * Two trees clamp a pair of long parallel tubes. `treeOffset` is kept as its
 * own parameter rather than folded into a single "offset" because it is the
 * adjustment a builder actually reaches for: at a 48° head angle a 20" front
 * wheel gives +264mm of trail with no tree offset (dead, wallowing steering)
 * and −11mm at 180mm of offset (unrideable). The rideable window is roughly
 * 90–120mm, and the app should let you find it by dragging one slider.
 */
function makeTripleTree(id: string, name: string, tube: number, maxOffset: number): PartDef {
  return {
    id,
    name,
    category: 'fork',
    tags: ['chopper', 'triple-tree', 'long'],
    suits: ['chopper', 'freakbike', 'cruiser'],
    naturalSize: { w: 260, h: tube + 60 },
    params: [
      { key: 'length', label: 'Axle→crown', kind: 'number', min: tube * 0.75, max: tube * 1.35, step: 5, default: tube, unit: 'mm' },
      { key: 'treeOffset', label: 'Tree offset', kind: 'number', min: 0, max: maxOffset, step: 5, default: Math.round(maxOffset * 0.55), unit: 'mm' },
      { key: 'spread', label: 'Tube spread', kind: 'number', min: 40, max: 180, step: 2, default: 90, unit: 'mm' },
      { key: 'dia', label: 'Tube Ø', kind: 'number', min: 20, max: 50, step: 1, default: 32, unit: 'mm' },
      { key: 'steerer', label: 'Steerer above crown', kind: 'number', min: 0, max: 500, step: 5, default: 200, unit: 'mm' },
    ],
    build: (p) => {
      const length = num(p, 'length', tube);
      const treeOffset = num(p, 'treeOffset', maxOffset * 0.55);
      const dia = num(p, 'dia', 32);
      const steerer = num(p, 'steerer', 200);
      // The tubes hang from the trees, which sit forward of the steering axis
      // by treeOffset. Side-on, the pair reads as one tube.
      const top: Vec2 = { x: treeOffset, y: -10 };
      const axle: Vec2 = { x: treeOffset, y: -length };
      const shapes: PartShape[] = [
        { kind: 'taper', pts: [top, axle], radii: [dia / 2, dia / 2], fill: 'body' },
        // Upper and lower trees, bridging the steering axis to the tubes.
        { kind: 'line', a: { x: 0, y: 40 }, b: { x: treeOffset, y: 40 }, width: 26, fill: 'dark' },
        { kind: 'line', a: { x: 0, y: -30 }, b: { x: treeOffset, y: -30 }, width: 26, fill: 'dark' },
        { kind: 'line', a: { x: 0, y: -30 }, b: { x: 0, y: steerer }, width: 28.6, fill: 'body' },
      ];
      return {
        shapes,
        mounts: [
          { id: 'crown', p: { x: 0, y: 0 }, dir: 90, accepts: ['headsetLower'], key: '1-1/8' },
          { id: 'steererTop', p: { x: 0, y: steerer }, dir: 90, accepts: ['steererTop'], key: '1-1/8' },
          { id: 'tip', p: axle, dir: 0, accepts: ['forkTip', 'hubAxle'] },
        ],
        bounds: boundsOfShapes(shapes),
      };
    },
  };
}

export const forkTriple20 = makeTripleTree('fork.triple20', 'Chopper fork, 20" tube', 585, 120);
export const forkTriple30 = makeTripleTree('fork.triple30', 'Chopper fork, 30" tube', 780, 150);
export const forkTriple40 = makeTripleTree('fork.triple40', 'Chopper fork, 40" tube', 1040, 200);

/** Flat-plate segmented fork — the freak-bike default, because it can be cut
 *  from sheet with an angle grinder. */
export const forkSegmented: PartDef = {
  id: 'fork.segmented',
  name: 'Segmented / twin-plate fork',
  category: 'fork',
  tags: ['diy', 'plate', 'freakbike'],
  suits: ['freakbike', 'tallbike', 'driftTrike', 'chopper'],
  naturalSize: { w: 180, h: 520 },
  params: [
    { key: 'length', label: 'Axle→crown', kind: 'number', min: 300, max: 900, step: 5, default: 450, unit: 'mm' },
    { key: 'offset', label: 'Offset', kind: 'number', min: -20, max: 140, step: 1, default: 55, unit: 'mm' },
    { key: 'plate', label: 'Plate width', kind: 'number', min: 20, max: 90, step: 2, default: 44, unit: 'mm' },
    { key: 'steerer', label: 'Steerer above crown', kind: 'number', min: 0, max: 1800, step: 5, default: 160, unit: 'mm' },
  ],
  build: (p) => {
    const length = num(p, 'length', 450);
    const offset = num(p, 'offset', 55);
    const plate = num(p, 'plate', 44);
    const steerer = num(p, 'steerer', 160);
    // Two straight segments with a knee — the giveaway of a cut-and-welded fork.
    const knee: Vec2 = { x: offset * 0.25, y: -length * 0.55 };
    const axle: Vec2 = { x: offset, y: -length };
    const shapes: PartShape[] = [
      { kind: 'taper', pts: [{ x: 0, y: 0 }, knee, axle], radii: [plate / 2, plate / 2.2, plate / 3], fill: 'body' },
      crownBlock(plate * 1.6, 12),
      { kind: 'line', a: { x: 0, y: 0 }, b: { x: 0, y: steerer }, width: 28.6, fill: 'body' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'crown', p: { x: 0, y: 0 }, dir: 90, accepts: ['headsetLower'], key: '1-1/8' },
        { id: 'steererTop', p: { x: 0, y: steerer }, dir: 90, accepts: ['steererTop'], key: '1-1/8' },
        { id: 'tip', p: axle, dir: 0, accepts: ['forkTip', 'hubAxle'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

export const FORK_PARTS: PartDef[] = [
  forkRoad,
  forkTrack,
  forkMtb,
  forkSuspension,
  forkBmx,
  forkCargo,
  forkSpringer,
  forkTriple20,
  forkTriple30,
  forkTriple40,
  forkSegmented,
];

/** Exposed for the fork picker's "what wheel does this suit" hint. */
export const forkStyleLabel = (p: Record<string, number | string>): string =>
  str(p, 'legs', 'twin');
