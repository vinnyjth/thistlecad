/**
 * The pattern library's type contract.
 *
 * A part is a PURE function from resolved parameters to local geometry plus
 * mount points. Not a data file: a chopper fork at 200mm rake and one at
 * 700mm rake are the same *part*, and — more importantly — the mount points
 * have to move with the geometry. A static outline needs a parallel,
 * hand-maintained mount table that goes stale the first time anyone nudges a
 * coordinate; build() returns both from one source.
 *
 * Purity is also the whole testability story: registry.test.ts sweeps every
 * def at min/default/max params and asserts finite coordinates, mounts inside
 * bounds, and bounds containing the shapes.
 *
 * Local space matches world space in orientation: X forward, Y up, mm. Each
 * category pins its own origin (a fork's origin is its crown, a saddle's is
 * its rail clamp) so that the natural mount lands at (0,0).
 */

import type { Archetype, PartDefId } from '../model/doc';
import type { Bounds, Vec2 } from '../model/vec2';

export type PartCategory =
  | 'wheel'
  | 'fork'
  | 'saddle'
  | 'bar'
  | 'crank'
  | 'seatpost'
  | 'stem'
  | 'drivetrain'
  | 'accessory';

/**
 * The vocabulary of connection types. A mount `accepts` some set of these;
 * two mounts are compatible when their kinds intersect AND their `key`s match
 * (a 31.8 bar will not go into a 25.4 stem).
 */
export type SocketType =
  | 'headsetLower'
  | 'headsetUpper'
  | 'steererTop'
  | 'barClamp'
  | 'forkTip'
  | 'dropoutRear'
  | 'hubAxle'
  | 'bbShell'
  | 'chainringPitch'
  | 'cogPitch'
  | 'pedalSpindle'
  | 'seatTubeTop'
  | 'seatpostTop'
  | 'saddleRails'
  | 'saddleStrut'
  | 'sitPoint'
  | 'gripPoint'
  | 'groundContact';

export interface MountPoint {
  id: string;
  /** Position in the part's local mm space. */
  p: Vec2;
  /** Direction the mount faces, degrees CCW from +X. Solving a placement
   *  makes a consumed mount anti-parallel to the target's, which is what lets
   *  a dragged fork click into a head tube already correctly angled. */
  dir: number;
  accepts: SocketType[];
  /** Compatibility key, e.g. '31.8' for a bar clamp or '1-1/8' for a steerer. */
  key?: string;
  /** Pitch radius, for sprocket mounts. */
  radius?: number;
  /**
   * Whether this joint fixes the part's ANGLE as well as its position.
   *
   * True for structural joints: a stem on a steerer has to follow the
   * steering axis. False (the default) for adjustable clamps — a seatpost
   * clamp and a bar clamp both let the rider set the angle, so a saddle stays
   * level on a laid-back seat tube instead of tipping backwards with it.
   */
  rigid?: boolean;
}

export type ParamSpec =
  | {
      key: string;
      label: string;
      kind: 'number';
      min: number;
      max: number;
      step: number;
      default: number;
      unit?: 'mm' | 'deg' | 'T';
    }
  | {
      key: string;
      label: string;
      kind: 'choice';
      options: { value: string; label: string }[];
      default: string;
    }
  | { key: string; label: string; kind: 'wheelSize'; default: number };

/** Which palette slot a shape paints with. Resolved by the theme, so a part
 *  never hard-codes a colour and the whole library restyles at once. */
export type PaintSlot = 'body' | 'accent' | 'tire' | 'rim' | 'spoke' | 'dark' | 'none';

export type PartShape =
  | { kind: 'poly'; pts: Vec2[]; fill: PaintSlot; closed?: boolean }
  | { kind: 'taper'; pts: Vec2[]; radii: number[]; fill: PaintSlot }
  | { kind: 'circle'; c: Vec2; r: number; fill: PaintSlot }
  | { kind: 'ring'; c: Vec2; r: number; width: number; fill: PaintSlot }
  | { kind: 'spokes'; c: Vec2; r: number; count: number; hubR: number; fill: PaintSlot }
  | { kind: 'line'; a: Vec2; b: Vec2; width: number; fill: PaintSlot };

export interface PartBuild {
  shapes: PartShape[];
  mounts: MountPoint[];
  bounds: Bounds;
  /** Set by wheels: the outer radius, so the ground solver can find contacts
   *  without knowing anything about wheel parameters. */
  groundRadius?: number;
}

export type ResolvedParams = Record<string, number | string>;

export interface PartDef {
  id: PartDefId;
  name: string;
  category: PartCategory;
  tags: string[];
  /** Sorted to the top of the picker for these archetypes. */
  suits: Archetype[];
  params: ParamSpec[];
  build: (p: ResolvedParams) => PartBuild;
  /** Bounds at default params, so the picker can lay out without building. */
  naturalSize: { w: number; h: number };
}

// ---- Parameter helpers ---------------------------------------------------

export function defaultParams(def: PartDef): ResolvedParams {
  const out: ResolvedParams = {};
  for (const spec of def.params) out[spec.key] = spec.default;
  return out;
}

/**
 * Merge a part instance's stored params over the def's defaults, coercing and
 * clamping to the spec. Save files outlive library versions, so a param that
 * has changed type or range must be repaired rather than trusted.
 */
export function resolveParams(def: PartDef, stored: ResolvedParams): ResolvedParams {
  const out: ResolvedParams = {};
  for (const spec of def.params) {
    const raw = stored[spec.key];
    if (spec.kind === 'number' || spec.kind === 'wheelSize') {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) {
        out[spec.key] = spec.default;
      } else if (spec.kind === 'number') {
        out[spec.key] = Math.min(spec.max, Math.max(spec.min, n));
      } else {
        out[spec.key] = n;
      }
    } else {
      const v = typeof raw === 'string' ? raw : String(raw ?? '');
      out[spec.key] = spec.options.some((o) => o.value === v) ? v : spec.default;
    }
  }
  return out;
}

export const num = (p: ResolvedParams, k: string, fallback = 0): number => {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

export const str = (p: ResolvedParams, k: string, fallback = ''): string => {
  const v = p[k];
  return typeof v === 'string' ? v : fallback;
};

// ---- Geometry helpers used by the defs ----------------------------------

export function boundsOfShapes(shapes: PartShape[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number, pad = 0): void => {
    minX = Math.min(minX, x - pad);
    minY = Math.min(minY, y - pad);
    maxX = Math.max(maxX, x + pad);
    maxY = Math.max(maxY, y + pad);
  };
  for (const s of shapes) {
    switch (s.kind) {
      case 'poly':
        for (const p of s.pts) grow(p.x, p.y);
        break;
      case 'taper':
        s.pts.forEach((p, i) => grow(p.x, p.y, s.radii[i] ?? 0));
        break;
      case 'circle':
        grow(s.c.x, s.c.y, s.r);
        break;
      case 'ring':
        grow(s.c.x, s.c.y, s.r + s.width / 2);
        break;
      case 'spokes':
        grow(s.c.x, s.c.y, s.r);
        break;
      case 'line':
        grow(s.a.x, s.a.y, s.width / 2);
        grow(s.b.x, s.b.y, s.width / 2);
        break;
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/** Sample a quadratic bezier into `n` points inclusive of both ends. */
export function quad(a: Vec2, c: Vec2, b: Vec2, n = 12): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
      y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
    });
  }
  return out;
}

/** Linearly spaced radii from ra to rb across `n` points. */
export function taperRadii(ra: number, rb: number, n: number): number[] {
  if (n <= 1) return [ra];
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(ra + ((rb - ra) * i) / (n - 1));
  return out;
}

/** Chain/sprocket pitch radius for T teeth at the standard 12.7mm pitch. */
export const CHAIN_PITCH_MM = 12.7;
export const pitchRadius = (teeth: number): number =>
  (CHAIN_PITCH_MM * teeth) / (2 * Math.PI);
