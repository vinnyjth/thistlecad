/**
 * Saddles.
 *
 * Local origin is the RAIL CLAMP — the point a seatpost actually grips —
 * with the saddle top above it and the nose forward. Dimensions are real:
 * a road saddle is 275x143, a cruiser 260x228, an adult banana seat 610 long.
 *
 * The banana seat is the reason `saddleStrut` exists in the socket vocabulary.
 * It is a two-point mount: the front clamps to the post, the back is carried
 * by a sissy bar. Modelling it as a single-point saddle would let it hang in
 * the air at the wrong angle, which is exactly the kind of thing this app is
 * supposed to get right.
 */

import { boundsOfShapes, num, quad, type PartDef, type PartShape } from './types';
import type { Vec2 } from '../model/vec2';

interface SaddleOpts {
  id: string;
  name: string;
  tags: string[];
  suits: PartDef['suits'];
  length: { min: number; max: number; def: number };
  /** Height of the saddle top above the rail clamp. */
  drop: number;
  /** How much the tail kicks up, as a fraction of length. */
  tail: number;
  /** Fraction of the length that sits ahead of the clamp. */
  noseFrac: number;
  sprung?: boolean;
}

/** Side profile of a saddle shell: nose, dip, tail. */
function shell(length: number, drop: number, tail: number, noseFrac: number): Vec2[] {
  const nose: Vec2 = { x: length * noseFrac, y: drop * 0.55 };
  const dip: Vec2 = { x: 0, y: drop * 0.82 };
  const back: Vec2 = { x: -length * (1 - noseFrac), y: drop + length * tail * 0.12 };
  const top = [...quad(nose, { x: length * noseFrac * 0.4, y: drop * 0.62 }, dip, 6), ...quad(dip, { x: -length * (1 - noseFrac) * 0.5, y: drop * 0.92 }, back, 6)];
  return top;
}

function makeSaddle(o: SaddleOpts): PartDef {
  return {
    id: o.id,
    name: o.name,
    category: 'saddle',
    tags: o.tags,
    suits: o.suits,
    naturalSize: { w: o.length.def, h: o.drop + 40 },
    params: [
      { key: 'length', label: 'Length', kind: 'number', min: o.length.min, max: o.length.max, step: 5, default: o.length.def, unit: 'mm' },
      { key: 'tilt', label: 'Tilt', kind: 'number', min: -15, max: 15, step: 1, default: 0, unit: 'deg' },
    ],
    build: (p) => {
      const length = num(p, 'length', o.length.def);
      const top = shell(length, o.drop, o.tail, o.noseFrac);
      const under = [...top].reverse().map((q) => ({ x: q.x, y: q.y - 22 }));
      const shapes: PartShape[] = [
        { kind: 'poly', pts: [...top, ...under], fill: 'body', closed: true },
        ...(o.sprung
          ? ([
              // Coil springs under the tail — the cruiser giveaway.
              { kind: 'ring', c: { x: -length * 0.34, y: -14 }, r: 16, width: 6, fill: 'accent' },
              { kind: 'ring', c: { x: -length * 0.20, y: -16 }, r: 14, width: 6, fill: 'accent' },
            ] as PartShape[])
          : []),
        // Rail stub down to the clamp.
        { kind: 'line', a: { x: 0, y: o.drop * 0.6 }, b: { x: 0, y: 0 }, width: 10, fill: 'dark' },
      ];
      const sit = top[Math.floor(top.length / 2)] ?? { x: 0, y: o.drop };
      return {
        shapes,
        mounts: [
          { id: 'rail', p: { x: 0, y: 0 }, dir: -90, accepts: ['saddleRails', 'seatpostTop'] },
          { id: 'sit', p: { x: sit.x, y: sit.y }, dir: 90, accepts: ['sitPoint'] },
          { id: 'nose', p: { x: length * o.noseFrac, y: o.drop * 0.55 }, dir: 0, accepts: ['sitPoint'] },
        ],
        bounds: boundsOfShapes(shapes),
      };
    },
  };
}

export const saddleRoad = makeSaddle({
  id: 'saddle.road',
  name: 'Road saddle',
  tags: ['road', 'racing'],
  suits: ['tallbike', 'tandem', 'bmx', 'blank', 'freakbike'],
  length: { min: 230, max: 300, def: 275 },
  drop: 42,
  tail: 0.15,
  noseFrac: 0.55,
});

export const saddleTouring = makeSaddle({
  id: 'saddle.touring',
  name: 'Gel touring saddle',
  tags: ['touring', 'comfort'],
  suits: ['longtail', 'frontLoad', 'tandem', 'blank'],
  length: { min: 260, max: 300, def: 280 },
  drop: 55,
  tail: 0.2,
  noseFrac: 0.52,
});

export const saddleCruiser = makeSaddle({
  id: 'saddle.cruiser',
  name: 'Sprung cruiser saddle',
  tags: ['cruiser', 'sprung', 'wide'],
  suits: ['cruiser', 'chopper', 'longtail', 'freakbike'],
  length: { min: 240, max: 300, def: 260 },
  drop: 60,
  tail: 0.25,
  noseFrac: 0.5,
  sprung: true,
});

export const saddlePivotal = makeSaddle({
  id: 'saddle.pivotal',
  name: 'BMX pivotal saddle',
  tags: ['bmx', 'pivotal', 'flat'],
  suits: ['bmx', 'swingbike', 'driftTrike', 'freakbike'],
  length: { min: 220, max: 270, def: 245 },
  drop: 30,
  tail: 0.08,
  noseFrac: 0.5,
});

/**
 * Banana / wheelie seat. Two-point mount: the front clamps to the post, the
 * rear needs a sissy bar or strut to hold it up.
 */
export const saddleBanana: PartDef = {
  id: 'saddle.banana',
  name: 'Banana seat',
  category: 'saddle',
  tags: ['chopper', 'cruiser', 'muscle-bike', 'long'],
  suits: ['chopper', 'cruiser', 'freakbike', 'longtail'],
  naturalSize: { w: 610, h: 150 },
  params: [
    { key: 'length', label: 'Length', kind: 'number', min: 400, max: 900, step: 10, default: 610, unit: 'mm' },
    { key: 'upsweep', label: 'Tail kick', kind: 'number', min: 0, max: 1, step: 0.05, default: 0.45 },
    { key: 'tilt', label: 'Tilt', kind: 'number', min: -15, max: 15, step: 1, default: 0, unit: 'deg' },
  ],
  build: (p) => {
    const length = num(p, 'length', 610);
    const upsweep = num(p, 'upsweep', 0.45);
    const nose: Vec2 = { x: length * 0.45, y: 34 };
    const mid: Vec2 = { x: 0, y: 20 };
    const tail: Vec2 = { x: -length * 0.55, y: 20 + upsweep * 120 };
    const top = [
      ...quad(nose, { x: length * 0.2, y: 22 }, mid, 6),
      ...quad(mid, { x: -length * 0.34, y: 14 }, tail, 8),
    ];
    const under = [...top].reverse().map((q) => ({ x: q.x, y: q.y - 26 }));
    const shapes: PartShape[] = [
      { kind: 'poly', pts: [...top, ...under], fill: 'body', closed: true },
      { kind: 'line', a: { x: 0, y: 20 }, b: { x: 0, y: 0 }, width: 12, fill: 'dark' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'rail', p: { x: 0, y: 0 }, dir: -90, accepts: ['saddleRails', 'seatpostTop'] },
        // The back leg. Without something under it, the plausibility check
        // reports an unsupported banana seat.
        { id: 'strut', p: { x: -length * 0.45, y: -6 }, dir: -90, accepts: ['saddleStrut'] },
        { id: 'sit', p: { x: -length * 0.1, y: 24 }, dir: 90, accepts: ['sitPoint'] },
        { id: 'nose', p: nose, dir: 0, accepts: ['sitPoint'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

export const SADDLE_PARTS: PartDef[] = [
  saddleRoad,
  saddleTouring,
  saddleCruiser,
  saddlePivotal,
  saddleBanana,
];
