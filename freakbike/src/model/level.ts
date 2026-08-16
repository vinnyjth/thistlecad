/**
 * Levelling: rotate the whole sketch about the datum so its ground contacts
 * rest on one horizontal line.
 *
 * The two-contact closed form is vendored from ../../../src/core/solve.ts:43-54
 * @ 9d6ac27 (ThistleCAD), generalised here to N contacts. See VENDORED.md.
 *
 * This matters more for alt bikes than it does for road frames: mismatched
 * wheel sizes are the norm, not an edge case. A penny-farthing (r 660 front,
 * 200 rear) and a drift trike (334 front, 137 rear) both sit at a large
 * attitude angle, and every downstream measurement — BB height, standover,
 * trail — is meaningless until the bike is sitting on the ground properly.
 */

import { rad2deg, type Vec2 } from './vec2';

export interface GroundContact {
  /** Identifier of whatever produced the contact, for reporting. */
  ref: string;
  /** Centre in unlevelled sketch space. */
  c: Vec2;
  /** Outer radius in mm. */
  r: number;
}

export interface LevelResult {
  /** Rotation applied about the datum, radians CCW. */
  theta: number;
  /** The same, in degrees. Positive = the sketch was rotated nose-up. */
  attitudeDeg: number;
  /** Ground line in levelled space. */
  groundY: number;
  /** The contacts that actually define the ground line. */
  supports: string[];
  /** Levelled contact centres, in the same order as the input. */
  levelled: GroundContact[];
  /** Per-contact signed gap above the ground line, mm. ~0 for supports. */
  gaps: number[];
}

const rot = (p: Vec2, cosT: number, sinT: number): Vec2 => ({
  x: p.x * cosT - p.y * sinT,
  y: p.x * sinT + p.y * cosT,
});

/**
 * Rotations that put contacts a and b on one ground line.
 *
 * After rotating by theta the a→b vector sits at angle beta, so its rise is
 * exactly (rb - ra) and the two contact bottoms coincide.
 *
 * There are always TWO such rotations, because asin(s) and pi - asin(s) both
 * give the required rise — geometrically, the second is the machine flipped
 * end over end. Both are returned and the caller keeps whichever is closest
 * to upright; returning only `beta - alpha` levels a bike with two equal
 * wheels by rotating it 180 degrees, which is technically correct and
 * completely useless.
 *
 * Empty when the contacts are coincident, or when the required rise exceeds
 * their separation (one wheel simply too big to ever touch alongside the
 * other).
 */
function pairThetas(a: GroundContact, b: GroundContact): number[] {
  const vx = b.c.x - a.c.x;
  const vy = b.c.y - a.c.y;
  const d = Math.hypot(vx, vy);
  if (d < 1e-6) return [];
  const s = (b.r - a.r) / d;
  if (s < -1 || s > 1) return [];
  const alpha = Math.atan2(vy, vx);
  const beta = Math.asin(s);
  return [beta - alpha, Math.PI - beta - alpha];
}

/** Wrap to (-pi, pi] so we can compare rotations by how upright they are. */
const wrap = (t: number): number => {
  let x = t;
  while (x > Math.PI) x -= 2 * Math.PI;
  while (x <= -Math.PI) x += 2 * Math.PI;
  return x;
};

function applyTheta(contacts: GroundContact[], theta: number): { levelled: GroundContact[]; groundY: number; gaps: number[] } {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const levelled = contacts.map((k) => ({ ref: k.ref, c: rot(k.c, cosT, sinT), r: k.r }));
  let groundY = Infinity;
  for (const k of levelled) groundY = Math.min(groundY, k.c.y - k.r);
  const gaps = levelled.map((k) => k.c.y - k.r - groundY);
  return { levelled, groundY, gaps };
}

/**
 * Level a set of ground contacts about the origin (the datum).
 *
 * - 0 contacts: nothing to stand on; ground is left at 0 and the caller's
 *   check reports it.
 * - 1 contact: no rotation is determined, so none is applied.
 * - 2 contacts: the closed form, identical to ThistleCAD's.
 * - 3+: every pair is tried and the candidate kept is the one where no other
 *   contact ends up *below* the line — i.e. the pair the machine actually
 *   rests on. Ties break toward the smallest rotation, which is the upright
 *   solution rather than the bike lying on its back.
 */
export function levelContacts(contacts: GroundContact[]): LevelResult {
  if (contacts.length === 0) {
    return {
      theta: 0,
      attitudeDeg: 0,
      groundY: 0,
      supports: [],
      levelled: [],
      gaps: [],
    };
  }

  if (contacts.length === 1) {
    const only = contacts[0]!;
    return {
      theta: 0,
      attitudeDeg: 0,
      groundY: only.c.y - only.r,
      supports: [only.ref],
      levelled: [{ ...only, c: { ...only.c } }],
      gaps: [0],
    };
  }

  const TOL = 1e-6;
  let best: { theta: number; i: number; j: number } | null = null;

  for (let i = 0; i < contacts.length; i++) {
    for (let j = i + 1; j < contacts.length; j++) {
      for (const t of pairThetas(contacts[i]!, contacts[j]!)) {
        const theta = wrap(t);
        const { gaps } = applyTheta(contacts, theta);
        // Supported only if this pair is on the lowest line: every other
        // contact must sit at or above it. applyTheta already takes the
        // lowest as ground, so the pair is valid exactly when both of its own
        // gaps are ~0.
        if (gaps[i]! > TOL || gaps[j]! > TOL) continue;
        if (best === null || Math.abs(theta) < Math.abs(best.theta) - TOL) {
          best = { theta, i, j };
        }
      }
    }
  }

  // No pair works (e.g. one wheel so large it can never share a ground line):
  // fall back to no rotation and let the gap check report the float.
  const theta = best?.theta ?? 0;
  const { levelled, groundY, gaps } = applyTheta(contacts, theta);
  const supports = best
    ? [contacts[best.i]!.ref, contacts[best.j]!.ref]
    : levelled.filter((_, k) => gaps[k]! <= TOL).map((k) => k.ref);

  return {
    theta,
    attitudeDeg: rad2deg(theta),
    groundY,
    supports,
    levelled,
    gaps,
  };
}

/** Rotate an arbitrary point by a LevelResult's rotation. */
export function levelPoint(p: Vec2, theta: number): Vec2 {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  return rot(p, cosT, sinT);
}
