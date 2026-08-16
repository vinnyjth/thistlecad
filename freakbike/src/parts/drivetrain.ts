/**
 * Cranksets and jackshafts.
 *
 * Chains are NOT parts — a chain's geometry depends on two other parts, and a
 * PartDef's build() is pure over its own params. They live on the document as
 * DriveLinks and are drawn by scene.ts. See doc.ts.
 *
 * The jackshaft is the part that makes a tall bike work, so it is worth being
 * precise about. The rider's cranks are in the *upper* frame; the lower
 * frame's original bottom bracket is repurposed as an intermediate shaft.
 * Chain one runs down the left side from the upper chainring to a cog on that
 * shaft; chain two runs from a chainring on the same shaft, on the right side,
 * back to the rear wheel. Both chains are open belts, so rotation direction is
 * preserved — crossing sides does not reverse anything, and the overall ratio
 * is just the product of the two stages.
 */

import {
  boundsOfShapes,
  num,
  pitchRadius,
  type PartDef,
  type PartShape,
} from './types';
import type { Vec2 } from '../model/vec2';

/** Common crank arm lengths, mm. */
export const CRANK_LENGTHS = [102, 114, 127, 140, 152, 160, 165, 170, 172.5, 175, 177.5, 180, 185];

function sprocket(c: Vec2, teeth: number): PartShape[] {
  const r = pitchRadius(teeth);
  return [
    { kind: 'circle', c, r, fill: 'rim' },
    { kind: 'circle', c, r: Math.max(3, r - 7), fill: 'dark' },
  ];
}

export const crankset: PartDef = {
  id: 'drive.crankset',
  name: 'Crankset',
  category: 'crank',
  tags: ['drivetrain', 'crank'],
  suits: [
    'tallbike', 'longtail', 'frontLoad', 'chopper', 'cruiser', 'bmx',
    'tandem', 'swingbike', 'recumbent', 'driftTrike', 'freakbike', 'blank',
  ],
  naturalSize: { w: 360, h: 360 },
  params: [
    { key: 'armLength', label: 'Crank arm', kind: 'number', min: 100, max: 200, step: 2.5, default: 170, unit: 'mm' },
    { key: 'teeth', label: 'Chainring', kind: 'number', min: 20, max: 60, step: 1, default: 44, unit: 'T' },
    { key: 'armAngle', label: 'Crank angle', kind: 'number', min: 0, max: 360, step: 15, default: 300, unit: 'deg' },
  ],
  build: (p) => {
    const arm = num(p, 'armLength', 170);
    const teeth = num(p, 'teeth', 44);
    const ang = (num(p, 'armAngle', 300) * Math.PI) / 180;
    const pedal: Vec2 = { x: Math.cos(ang) * arm, y: Math.sin(ang) * arm };
    // The far crank is 180° round; drawing it darker reads as "behind".
    const pedalFar: Vec2 = { x: -pedal.x, y: -pedal.y };
    const shapes: PartShape[] = [
      { kind: 'line', a: { x: 0, y: 0 }, b: pedalFar, width: 16, fill: 'dark' },
      ...sprocket({ x: 0, y: 0 }, teeth),
      { kind: 'line', a: { x: 0, y: 0 }, b: pedal, width: 18, fill: 'body' },
      { kind: 'line', a: pedal, b: { x: pedal.x + 6, y: pedal.y }, width: 30, fill: 'accent' },
      { kind: 'circle', c: { x: 0, y: 0 }, r: 16, fill: 'body' },
    ];
    return {
      shapes,
      mounts: [
        // Accepts hubAxle too: a penny-farthing's cranks bolt to the front hub.
        { id: 'spindle', p: { x: 0, y: 0 }, dir: 0, accepts: ['bbShell', 'hubAxle'] },
        { id: 'ring', p: { x: 0, y: 0 }, dir: 0, accepts: ['chainringPitch'], radius: pitchRadius(teeth) },
        { id: 'pedal', p: pedal, dir: 0, accepts: ['pedalSpindle'] },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

export const jackshaft: PartDef = {
  id: 'drive.jackshaft',
  name: 'Jackshaft',
  category: 'drivetrain',
  tags: ['tallbike', 'drivetrain', 'diy'],
  suits: ['tallbike', 'freakbike', 'recumbent'],
  naturalSize: { w: 220, h: 220 },
  params: [
    { key: 'cogTeeth', label: 'Cog (in)', kind: 'number', min: 9, max: 60, step: 1, default: 44, unit: 'T' },
    { key: 'ringTeeth', label: 'Chainring (out)', kind: 'number', min: 9, max: 60, step: 1, default: 44, unit: 'T' },
    { key: 'shellWidth', label: 'Shell width', kind: 'choice', default: '100', options: [
      { value: '68', label: '68' }, { value: '73', label: '73' },
      { value: '100', label: '100' }, { value: '120', label: '120' },
    ] },
  ],
  build: (p) => {
    const cog = num(p, 'cogTeeth', 44);
    const ring = num(p, 'ringTeeth', 44);
    const rCog = pitchRadius(cog);
    const rRing = pitchRadius(ring);
    const shapes: PartShape[] = [
      // Cog first (left side, drawn behind), then the shell, then the ring.
      { kind: 'circle', c: { x: 0, y: 0 }, r: rCog, fill: 'dark' },
      { kind: 'circle', c: { x: 0, y: 0 }, r: 22, fill: 'body' },
      { kind: 'ring', c: { x: 0, y: 0 }, r: rRing, width: 6, fill: 'rim' },
      { kind: 'circle', c: { x: 0, y: 0 }, r: 10, fill: 'accent' },
    ];
    return {
      shapes,
      mounts: [
        { id: 'shell', p: { x: 0, y: 0 }, dir: 0, accepts: ['bbShell'] },
        { id: 'cog', p: { x: 0, y: 0 }, dir: 0, accepts: ['cogPitch'], radius: rCog },
        { id: 'ring', p: { x: 0, y: 0 }, dir: 0, accepts: ['chainringPitch'], radius: rRing },
      ],
      bounds: boundsOfShapes(shapes),
    };
  },
};

export const DRIVE_PARTS: PartDef[] = [crankset, jackshaft];

// ---- Chain maths (used by scene.ts and checks.ts) ------------------------

export const CHAIN_PITCH = 12.7;

/**
 * Chain length in links for two sprockets at centre distance D.
 * Standard workshop formula; rounded up to an even number because a chain
 * can only be broken at whole inner/outer pairs.
 */
export function chainLinks(t1: number, t2: number, d: number): number {
  if (!(d > 0)) return 0;
  const raw =
    (2 * d) / CHAIN_PITCH + (t1 + t2) / 2 + (CHAIN_PITCH * ((t1 - t2) / (2 * Math.PI)) ** 2) / d;
  return Math.ceil(raw / 2) * 2;
}

/** Wrap angle on the SMALLER sprocket, radians. Too little wrap and the chain
 *  skips under load, which is the failure mode on a big-ratio single stage. */
export function wrapAngle(r1: number, r2: number, d: number): number {
  if (!(d > 0)) return 0;
  const big = Math.max(r1, r2);
  const small = Math.min(r1, r2);
  const s = (big - small) / d;
  if (s < -1 || s > 1) return 0;
  return Math.PI - 2 * Math.asin(s);
}

/**
 * The two straight runs of a chain over two pitch circles (an open belt).
 * Returns the tangent points: [fromA, toA] on one side, [fromB, toB] on the
 * other. Used to draw the chain and to test whether it passes through a tube.
 */
export function chainTangents(
  c1: Vec2,
  r1: number,
  c2: Vec2,
  r2: number,
): { a: [Vec2, Vec2]; b: [Vec2, Vec2] } | null {
  const dx = c2.x - c1.x;
  const dy = c2.y - c1.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d < Math.abs(r1 - r2)) return null;
  const base = Math.atan2(dy, dx);
  // External tangents of an open belt.
  const phi = Math.acos(Math.min(1, Math.max(-1, (r1 - r2) / d)));
  const mk = (sign: number): [Vec2, Vec2] => {
    const a = base + sign * phi;
    return [
      { x: c1.x + r1 * Math.cos(a), y: c1.y + r1 * Math.sin(a) },
      { x: c2.x + r2 * Math.cos(a), y: c2.y + r2 * Math.sin(a) },
    ];
  };
  return { a: mk(1), b: mk(-1) };
}
