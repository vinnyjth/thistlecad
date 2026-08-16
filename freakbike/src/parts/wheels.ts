/**
 * Wheels.
 *
 * The BSD table is seeded from ../../../src/core/defaults.ts:162 (ThistleCAD's
 * WHEEL_SIZES, five road-relevant entries) and extended across the range alt
 * bikes actually use — 12" kids' wheels under a mini chopper, 36" novelty
 * wheels, fat bike rubber, and non-ETRTO oddities.
 *
 * Local origin is the hub. Outer radius is `bsd/2 + tireWidth * heightRatio`,
 * matching ThistleCAD's `solve.ts:12` so the two apps agree on wheel size.
 * The ratio exists because that approximation is good to ~3mm for a round
 * road tire but overshoots a 4" fat tire by ~10mm, and is meaningless for a
 * solid or PVC-sleeved wheel.
 */

import {
  boundsOfShapes,
  num,
  pitchRadius,
  type PartDef,
  type PartShape,
} from './types';

export interface WheelSize {
  label: string;
  bsd: number;
  /** Realistic tire width range in mm, and a sensible default. */
  minTire: number;
  maxTire: number;
  tire: number;
  /** Multiplier on tire width when computing outer radius. */
  heightRatio: number;
  family: 'road' | 'mtb' | 'bmx' | 'small' | 'fat' | 'novelty';
}

export const WHEEL_SIZES: WheelSize[] = [
  { label: '36"', bsd: 787, minTire: 35, maxTire: 55, tire: 40, heightRatio: 1, family: 'novelty' },
  { label: '32"', bsd: 686, minTire: 35, maxTire: 50, tire: 40, heightRatio: 1, family: 'novelty' },
  { label: '28 x 1½ (635)', bsd: 635, minTire: 35, maxTire: 44, tire: 40, heightRatio: 1, family: 'road' },
  { label: '27" (630)', bsd: 630, minTire: 25, maxTire: 35, tire: 28, heightRatio: 1, family: 'road' },
  { label: '700c / 29"', bsd: 622, minTire: 18, maxTire: 65, tire: 32, heightRatio: 1, family: 'road' },
  { label: '650b / 27.5"', bsd: 584, minTire: 32, maxTire: 80, tire: 47, heightRatio: 0.95, family: 'mtb' },
  { label: '650C (571)', bsd: 571, minTire: 20, maxTire: 28, tire: 23, heightRatio: 1, family: 'road' },
  { label: '26"', bsd: 559, minTire: 25, maxTire: 65, tire: 50, heightRatio: 1, family: 'mtb' },
  { label: '26" fat', bsd: 559, minTire: 75, maxTire: 122, tire: 100, heightRatio: 0.85, family: 'fat' },
  { label: '24 x 1⅜ (540)', bsd: 540, minTire: 32, maxTire: 38, tire: 35, heightRatio: 1, family: 'small' },
  { label: '24"', bsd: 507, minTire: 25, maxTire: 65, tire: 50, heightRatio: 1, family: 'bmx' },
  { label: '22" (457)', bsd: 457, minTire: 35, maxTire: 55, tire: 47, heightRatio: 1, family: 'small' },
  { label: '20" (451)', bsd: 451, minTire: 20, maxTire: 35, tire: 28, heightRatio: 1, family: 'bmx' },
  { label: '20" BMX (406)', bsd: 406, minTire: 28, maxTire: 100, tire: 54, heightRatio: 1, family: 'bmx' },
  { label: '20" fat', bsd: 406, minTire: 75, maxTire: 110, tire: 100, heightRatio: 0.85, family: 'fat' },
  { label: '16" (349)', bsd: 349, minTire: 32, maxTire: 44, tire: 35, heightRatio: 1, family: 'small' },
  { label: '16" (305)', bsd: 305, minTire: 35, maxTire: 60, tire: 47, heightRatio: 1, family: 'small' },
  { label: '14" (254)', bsd: 254, minTire: 35, maxTire: 50, tire: 40, heightRatio: 1, family: 'small' },
  { label: '12½" (203)', bsd: 203, minTire: 44, maxTire: 57, tire: 50, heightRatio: 1, family: 'small' },
];

const sizeFor = (bsd: number): WheelSize =>
  WHEEL_SIZES.find((w) => w.bsd === bsd) ?? WHEEL_SIZES[7]!;

/** Outer radius, the one number the ground solver and clearance checks need. */
export function wheelRadius(bsd: number, tireWidth: number, heightRatio?: number): number {
  const ratio = heightRatio ?? sizeFor(bsd).heightRatio;
  return bsd / 2 + tireWidth * ratio;
}

function wheelShapes(rim: number, outer: number, tireWidth: number, spokes: number): PartShape[] {
  const tread = (rim + outer) / 2;
  return [
    // Tire as a thick ring so the silhouette pass reads it as one solid.
    { kind: 'ring', c: { x: 0, y: 0 }, r: tread, width: outer - rim, fill: 'tire' },
    { kind: 'ring', c: { x: 0, y: 0 }, r: rim - 5, width: 10, fill: 'rim' },
    { kind: 'spokes', c: { x: 0, y: 0 }, r: rim - 10, count: Math.max(0, Math.round(spokes / 2)), hubR: 14, fill: 'spoke' },
    { kind: 'circle', c: { x: 0, y: 0 }, r: 15, fill: 'rim' },
    ...(tireWidth >= 70
      // Fat tires read as a slab in side view; a lighter inner ring hints at
      // the tread block pattern so they don't look like a solid disc.
      ? ([{ kind: 'ring', c: { x: 0, y: 0 }, r: tread, width: 2, fill: 'dark' }] as PartShape[])
      : []),
  ];
}

export const wheelSpoked: PartDef = {
  id: 'wheel.spoked',
  name: 'Spoked wheel',
  category: 'wheel',
  tags: ['wheel', 'standard'],
  suits: [
    'tallbike', 'longtail', 'cruiser', 'chopper', 'frontLoad', 'tandem',
    'swingbike', 'freakbike', 'bmx', 'recumbent', 'blank',
  ],
  naturalSize: { w: 659, h: 659 },
  params: [
    { key: 'bsd', label: 'Size', kind: 'wheelSize', default: 559 },
    { key: 'tireWidth', label: 'Tire', kind: 'number', min: 18, max: 130, step: 1, default: 50, unit: 'mm' },
    { key: 'spokes', label: 'Spokes', kind: 'number', min: 0, max: 72, step: 4, default: 36 },
  ],
  build: (p) => {
    const bsd = num(p, 'bsd', 559);
    const tireWidth = num(p, 'tireWidth', 50);
    const rim = bsd / 2;
    const outer = wheelRadius(bsd, tireWidth);
    const shapes = wheelShapes(rim, outer, tireWidth, num(p, 'spokes', 36));
    return {
      shapes,
      mounts: [
        { id: 'axle', p: { x: 0, y: 0 }, dir: 0, accepts: ['hubAxle', 'forkTip', 'dropoutRear'] },
        { id: 'ground', p: { x: 0, y: -outer }, dir: -90, accepts: ['groundContact'] },
      ],
      bounds: boundsOfShapes(shapes),
      groundRadius: outer,
    };
  },
};

/** Rear wheel: same silhouette plus a driven cog, so a chain has something to
 *  land on. Kept separate from wheel.spoked so the picker can offer the right
 *  one rather than making every wheel carry a cog parameter. */
export const wheelDriven: PartDef = {
  id: 'wheel.driven',
  name: 'Rear wheel (with cog)',
  category: 'wheel',
  tags: ['wheel', 'rear', 'drive'],
  suits: [
    'tallbike', 'longtail', 'cruiser', 'chopper', 'frontLoad', 'tandem',
    'swingbike', 'freakbike', 'bmx', 'recumbent', 'blank',
  ],
  naturalSize: { w: 659, h: 659 },
  params: [
    { key: 'bsd', label: 'Size', kind: 'wheelSize', default: 559 },
    { key: 'tireWidth', label: 'Tire', kind: 'number', min: 18, max: 130, step: 1, default: 50, unit: 'mm' },
    { key: 'spokes', label: 'Spokes', kind: 'number', min: 0, max: 72, step: 4, default: 36 },
    { key: 'cogTeeth', label: 'Cog', kind: 'number', min: 9, max: 52, step: 1, default: 18, unit: 'T' },
  ],
  build: (p) => {
    const bsd = num(p, 'bsd', 559);
    const tireWidth = num(p, 'tireWidth', 50);
    const cog = num(p, 'cogTeeth', 18);
    const rim = bsd / 2;
    const outer = wheelRadius(bsd, tireWidth);
    const cogR = pitchRadius(cog);
    const shapes: PartShape[] = [
      ...wheelShapes(rim, outer, tireWidth, num(p, 'spokes', 36)),
      { kind: 'circle', c: { x: 0, y: 0 }, r: cogR, fill: 'rim' },
      { kind: 'circle', c: { x: 0, y: 0 }, r: Math.max(4, cogR - 6), fill: 'dark' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'axle', p: { x: 0, y: 0 }, dir: 0, accepts: ['hubAxle', 'forkTip', 'dropoutRear'] },
        { id: 'cog', p: { x: 0, y: 0 }, dir: 0, accepts: ['cogPitch'], radius: cogR },
        { id: 'ground', p: { x: 0, y: -outer }, dir: -90, accepts: ['groundContact'] },
      ],
      bounds: boundsOfShapes(shapes),
      groundRadius: outer,
    };
  },
};

/**
 * Non-ETRTO wheel: sized by outer diameter directly.
 *
 * Covers penny-farthing wheels (44"–60", solid tire) and the PVC-sleeved
 * go-kart wheels a drift trike runs at the back, neither of which has a
 * meaningful bead-seat diameter to compute from.
 */
export const wheelSolid: PartDef = {
  id: 'wheel.solid',
  name: 'Solid / sleeved wheel',
  category: 'wheel',
  tags: ['wheel', 'pennyfarthing', 'drift', 'novelty'],
  suits: ['pennyfarthing', 'driftTrike', 'freakbike', 'blank'],
  naturalSize: { w: 1321, h: 1321 },
  params: [
    { key: 'outerDia', label: 'Outer Ø', kind: 'number', min: 200, max: 1600, step: 5, default: 1321, unit: 'mm' },
    { key: 'rimInset', label: 'Rim inset', kind: 'number', min: 10, max: 120, step: 1, default: 25, unit: 'mm' },
    { key: 'spokes', label: 'Spokes', kind: 'number', min: 0, max: 80, step: 4, default: 60 },
  ],
  build: (p) => {
    const outer = num(p, 'outerDia', 1321) / 2;
    const inset = Math.min(num(p, 'rimInset', 25), outer - 20);
    const rim = outer - inset;
    const shapes = wheelShapes(rim, outer, inset, num(p, 'spokes', 60));
    return {
      shapes,
      mounts: [
        { id: 'axle', p: { x: 0, y: 0 }, dir: 0, accepts: ['hubAxle', 'forkTip', 'dropoutRear'] },
        // A penny-farthing's cranks bolt straight to this hub — direct drive,
        // no chain, which is why hubAxle has to accept a crankset.
        { id: 'hubDrive', p: { x: 0, y: 0 }, dir: 0, accepts: ['bbShell'] },
        { id: 'ground', p: { x: 0, y: -outer }, dir: -90, accepts: ['groundContact'] },
      ],
      bounds: boundsOfShapes(shapes),
      groundRadius: outer,
    };
  },
};

export const WHEEL_PARTS: PartDef[] = [wheelSpoked, wheelDriven, wheelSolid];
