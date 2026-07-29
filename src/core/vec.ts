/** Minimal 2D/3D vector math. Coordinate system: X forward (toward front
 * wheel), Y up, Z toward drive side. BB center is the origin. Units: mm. */

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });

export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => v3(a.x * s, a.y * s, a.z * s);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const norm = (a: Vec3): Vec3 => {
  const l = len(a);
  return l === 0 ? v3(0, 0, 0) : scale(a, 1 / l);
};
/** a + t*b */
export const addScaled = (a: Vec3, b: Vec3, t: number): Vec3 =>
  v3(a.x + b.x * t, a.y + b.y * t, a.z + b.z * t);

/** Any unit vector perpendicular to d (d must be unit). */
export function perp(d: Vec3): Vec3 {
  const ref = Math.abs(d.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
  return norm(cross(d, ref));
}

export const deg2rad = (d: number): number => (d * Math.PI) / 180;
export const rad2deg = (r: number): number => (r * 180) / Math.PI;
