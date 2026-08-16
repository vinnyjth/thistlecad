/**
 * Solving where parts actually sit.
 *
 * A PartInstance stores a fallback position/rotation plus zero or more
 * bindings. Bindings win:
 *
 *   0 bindings  -> the stored transform is used as-is (a floating part)
 *   1 binding   -> position is pinned to the target; rotation stays the
 *                  user's, so a fork on a head-tube node can still be spun
 *   2+ bindings -> a rigid transform is solved from the first two, giving
 *                  both position and rotation. This is what holds a banana
 *                  seat at the right angle between its post and sissy bar.
 *
 * Parts may bind to other parts (a wheel to a fork tip), so resolution is
 * ordered by dependency. Cycles are broken rather than hung on — a corrupt
 * or hand-edited file must still open.
 */

import { getPart } from '../parts/registry';
import { resolveParams, type MountPoint, type PartBuild } from '../parts/types';
import type { PartId, PartInstance, Sketch } from './doc';
import { rotate, type Bounds, type Vec2 } from './vec2';

export interface Placement {
  part: PartInstance;
  /** Undefined when the def id is unknown — the renderer draws a placeholder
   *  and the params are preserved untouched. */
  build?: PartBuild;
  /** Local -> world. */
  origin: Vec2;
  rotationDeg: number;
  scale: number;
  flipX: boolean;
  /** Mount id -> world position and world-space facing. */
  mounts: Record<string, { p: Vec2; dir: number }>;
  /** World-space bounds, or null when the def is unknown. */
  bounds: Bounds | null;
  /** Set for wheels: outer radius in world mm (after scale). */
  groundRadius?: number;
}

export type Placements = Record<string, Placement>;

/** Apply a placement transform to a local point. */
export function toWorld(pl: Pick<Placement, 'origin' | 'rotationDeg' | 'scale' | 'flipX'>, local: Vec2): Vec2 {
  const x = pl.flipX ? -local.x : local.x;
  const s = { x: x * pl.scale, y: local.y * pl.scale };
  const r = rotate(s, (pl.rotationDeg * Math.PI) / 180);
  return { x: r.x + pl.origin.x, y: r.y + pl.origin.y };
}

/** Apply the rotational part only, to a direction in degrees. */
function dirToWorld(pl: { rotationDeg: number; flipX: boolean }, dirDeg: number): number {
  const d = pl.flipX ? 180 - dirDeg : dirDeg;
  return ((d + pl.rotationDeg) % 360 + 360) % 360;
}

function buildOf(part: PartInstance): PartBuild | undefined {
  const def = getPart(part.def);
  if (!def) return undefined;
  return def.build(resolveParams(def, part.params));
}

/** World position of a binding target, if it is resolvable yet. */
function targetPoint(
  s: Sketch,
  solved: Placements,
  to: PartInstance['bindings'][number]['to'],
): { p: Vec2; dir: number } | null {
  if (to.kind === 'node') {
    const n = s.nodes[to.id];
    return n ? { p: n.p, dir: 0 } : null;
  }
  const host = solved[to.id];
  if (!host) return null;
  const m = host.mounts[to.mount];
  return m ? { p: m.p, dir: m.dir } : null;
}

function localMount(build: PartBuild | undefined, id: string): MountPoint | undefined {
  return build?.mounts.find((m) => m.id === id);
}

function placeOne(
  s: Sketch,
  solved: Placements,
  part: PartInstance,
): Placement | null {
  const build = buildOf(part);
  const scale = part.scale || 1;
  const flipX = part.flipX ?? false;

  // Bindings we can actually resolve right now, paired with their local mount.
  const usable: { local: MountPoint; world: { p: Vec2; dir: number } }[] = [];
  for (const b of part.bindings) {
    const local = localMount(build, b.mount);
    if (!local) continue;
    const world = targetPoint(s, solved, b.to);
    if (!world) return null; // depends on something not solved yet
    usable.push({ local, world });
  }

  let origin: Vec2 = { x: part.p.x, y: part.p.y };
  let rotationDeg = part.rotation;

  if (usable.length >= 2) {
    // Rigid transform from two point correspondences. Scale is NOT solved —
    // the user's scale is respected and any length mismatch shows up as the
    // part not quite reaching, which is honest feedback about the design.
    const [a, b] = usable as [(typeof usable)[number], (typeof usable)[number]];
    const la = { x: (flipX ? -a.local.p.x : a.local.p.x) * scale, y: a.local.p.y * scale };
    const lb = { x: (flipX ? -b.local.p.x : b.local.p.x) * scale, y: b.local.p.y * scale };
    const lv = { x: lb.x - la.x, y: lb.y - la.y };
    const wv = { x: b.world.p.x - a.world.p.x, y: b.world.p.y - a.world.p.y };
    if (Math.hypot(lv.x, lv.y) > 1e-9 && Math.hypot(wv.x, wv.y) > 1e-9) {
      const theta = Math.atan2(wv.y, wv.x) - Math.atan2(lv.y, lv.x);
      rotationDeg = (theta * 180) / Math.PI;
      const ra = rotate(la, theta);
      origin = { x: a.world.p.x - ra.x, y: a.world.p.y - ra.y };
    }
  } else if (usable.length === 1) {
    const only = usable[0]!;
    // A rigid joint fixes the angle too: the consumed mount is turned
    // anti-parallel to its target, which is what makes a stem follow the
    // steering axis (and a dragged fork click into a head tube already
    // correctly angled, rather than needing a separate rotate step).
    // An adjustable clamp only fixes position, so a saddle stays level on a
    // laid-back seat tube and the rider's stored angle is respected.
    if (only.local.rigid && only.world.dir !== 0) {
      rotationDeg = ((only.world.dir + 180 - only.local.dir) % 360 + 360) % 360;
    }
    const theta = (rotationDeg * Math.PI) / 180;
    const la = { x: (flipX ? -only.local.p.x : only.local.p.x) * scale, y: only.local.p.y * scale };
    const ra = rotate(la, theta);
    origin = { x: only.world.p.x - ra.x, y: only.world.p.y - ra.y };
  }

  const base = { origin, rotationDeg, scale, flipX };
  const mounts: Placement['mounts'] = {};
  for (const m of build?.mounts ?? []) {
    mounts[m.id] = { p: toWorld(base, m.p), dir: dirToWorld(base, m.dir) };
  }

  let bounds: Bounds | null = null;
  if (build) {
    // Transform the four corners; for a rotated box this over-estimates
    // slightly, which is the safe direction for a fit/zoom calculation.
    const bb = build.bounds;
    const corners = [
      { x: bb.minX, y: bb.minY },
      { x: bb.maxX, y: bb.minY },
      { x: bb.maxX, y: bb.maxY },
      { x: bb.minX, y: bb.maxY },
    ].map((c) => toWorld(base, c));
    bounds = {
      minX: Math.min(...corners.map((c) => c.x)),
      minY: Math.min(...corners.map((c) => c.y)),
      maxX: Math.max(...corners.map((c) => c.x)),
      maxY: Math.max(...corners.map((c) => c.y)),
    };
  }

  return {
    part,
    ...(build ? { build } : {}),
    ...base,
    mounts,
    bounds,
    ...(build?.groundRadius !== undefined ? { groundRadius: build.groundRadius * scale } : {}),
  };
}

/**
 * Solve every part's transform.
 *
 * Iterates until no further progress is possible, then force-places whatever
 * is left using its stored transform. That fallback is what keeps a cyclic or
 * corrupt binding graph from hanging the editor.
 */
export function solvePlacements(s: Sketch): Placements {
  const solved: Placements = {};
  let remaining = [...s.parts];

  while (remaining.length > 0) {
    const stuck: PartInstance[] = [];
    let progressed = false;
    for (const part of remaining) {
      const pl = placeOne(s, solved, part);
      if (pl) {
        solved[part.id] = pl;
        progressed = true;
      } else {
        stuck.push(part);
      }
    }
    if (!progressed) {
      // Cycle or dangling reference: place the rest unbound and move on.
      for (const part of stuck) {
        solved[part.id] = placeOne(s, solved, { ...part, bindings: [] })!;
      }
      break;
    }
    remaining = stuck;
  }
  return solved;
}

/** World-space mount lookup, for the snap index and the checks. */
export function mountWorld(
  pls: Placements,
  part: PartId,
  mount: string,
): { p: Vec2; dir: number } | null {
  return pls[part]?.mounts[mount] ?? null;
}
