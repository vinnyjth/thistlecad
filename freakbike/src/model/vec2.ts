/**
 * Minimal 2D vector math.
 *
 * Coordinate system, inherited from ThistleCAD so the two apps agree:
 * X forward (toward the front wheel), Y up, bottom-bracket centre at the
 * origin, units millimetres. The flip into screen space (y down) happens once,
 * in scene.ts, and nowhere else.
 *
 * Every function here is worklet-safe: plain arithmetic over plain objects, no
 * closures, no Map, no classes.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export const v2 = (x: number, y: number): Vec2 => ({ x, y });

export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
/** z-component of the 3D cross product; sign tells you which side b is on. */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const len = (a: Vec2): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

export const norm = (a: Vec2): Vec2 => {
  const l = Math.hypot(a.x, a.y);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};

/** a + b*t */
export const addScaled = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + b.x * t,
  y: a.y + b.y * t,
});

export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

/** Rotate 90° counter-clockwise. */
export const perp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x });

/** Rotate about the origin by `rad` counter-clockwise. */
export function rotate(a: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

/** Rotate about `pivot` by `rad` counter-clockwise. */
export function rotateAbout(a: Vec2, pivot: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = a.x - pivot.x;
  const dy = a.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

export const deg2rad = (d: number): number => (d * Math.PI) / 180;
export const rad2deg = (r: number): number => (r * 180) / Math.PI;

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v;

/** Heading of a→b in degrees CCW from +X, in [-180, 180]. */
export const headingDeg = (a: Vec2, b: Vec2): number =>
  rad2deg(Math.atan2(b.y - a.y, b.x - a.x));

/**
 * Closest point to `p` on segment ab, plus the parameter t clamped to [0,1].
 * Used by both snapping and the clearance checks.
 */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { p: Vec2; t: number; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return { p: { x: a.x, y: a.y }, t: 0, d: Math.hypot(p.x - a.x, p.y - a.y) };
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { p: q, t, d: Math.hypot(q.x - p.x, q.y - p.y) };
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const emptyBounds = (): Bounds => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

export function growBounds(b: Bounds, p: Vec2, pad = 0): Bounds {
  return {
    minX: Math.min(b.minX, p.x - pad),
    minY: Math.min(b.minY, p.y - pad),
    maxX: Math.max(b.maxX, p.x + pad),
    maxY: Math.max(b.maxY, p.y + pad),
  };
}

export const boundsValid = (b: Bounds): boolean =>
  Number.isFinite(b.minX) && Number.isFinite(b.minY) &&
  Number.isFinite(b.maxX) && Number.isFinite(b.maxY) &&
  b.maxX >= b.minX && b.maxY >= b.minY;
