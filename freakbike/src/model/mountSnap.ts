/**
 * Snapping a part onto the sketch.
 *
 * Two things happen at once, and the second is what sells it:
 *
 *   1. Candidates are filtered by socket compatibility, so a fork's steerer
 *      only lights up on head-tube joints and a wheel's axle only on fork
 *      tips and dropouts. Because compatible targets are sparse, the
 *      tolerance can be generous without becoming ambiguous.
 *   2. The rotation is solved. A rigid mount turns anti-parallel to its
 *      target, which is what makes dragging a fork near a head tube click it
 *      in already at the right angle instead of needing a separate rotate
 *      step.
 */

import { getPart } from '../parts/registry';
import { resolveParams, type MountPoint, type SocketType } from '../parts/types';
import type { NodeId, PartDefId, PartId, Sketch } from './doc';
import type { Placements } from './placement';
import type { Vec2 } from './vec2';

export interface MountCandidate {
  target:
    | { kind: 'node'; id: NodeId }
    | { kind: 'part'; id: PartId; mount: string };
  p: Vec2;
  /** Degrees the target faces, or null when it has no orientation. */
  dir: number | null;
  accepts: SocketType[];
  key?: string;
  label: string;
}

/**
 * Which sockets a bare sketch node offers, from its role.
 *
 * A node with no role accepts anything — freeform sketching means a joint the
 * user has not labelled must still be usable, or the parts library becomes
 * unreachable until you have named everything.
 */
const ROLE_SOCKETS: Record<string, SocketType[]> = {
  bb: ['bbShell'],
  jackshaft: ['bbShell'],
  headTop: ['headsetUpper', 'steererTop'],
  headBottom: ['headsetLower'],
  crown: ['headsetLower'],
  seatClamp: ['seatTubeTop'],
  rearAxle: ['dropoutRear', 'hubAxle'],
  frontAxle: ['forkTip', 'hubAxle'],
};

const ALL_SOCKETS: SocketType[] = [
  'headsetLower', 'headsetUpper', 'steererTop', 'barClamp', 'forkTip',
  'dropoutRear', 'hubAxle', 'bbShell', 'chainringPitch', 'cogPitch',
  'pedalSpindle', 'seatTubeTop', 'seatpostTop', 'saddleRails', 'saddleStrut',
  'sitPoint', 'gripPoint', 'groundContact',
];

export function mountCandidates(s: Sketch, placements: Placements, skip?: PartId): MountCandidate[] {
  const out: MountCandidate[] = [];

  for (const [id, n] of Object.entries(s.nodes)) {
    const accepts = n.role ? (ROLE_SOCKETS[n.role] ?? ALL_SOCKETS) : ALL_SOCKETS;
    out.push({
      target: { kind: 'node', id: id as NodeId },
      p: n.p,
      dir: null,
      accepts,
      label: n.label ?? n.role ?? 'joint',
    });
  }

  for (const part of s.parts) {
    if (part.id === skip) continue;
    const pl = placements[part.id];
    if (!pl?.build) continue;
    for (const m of pl.build.mounts) {
      const w = pl.mounts[m.id];
      if (!w) continue;
      out.push({
        target: { kind: 'part', id: part.id, mount: m.id },
        p: w.p,
        dir: w.dir,
        accepts: m.accepts,
        ...(m.key !== undefined ? { key: m.key } : {}),
        label: `${getPart(part.def)?.name ?? part.def} · ${m.id}`,
      });
    }
  }

  return out;
}

export interface MountFit {
  candidate: MountCandidate;
  /** The part-local mount that lands on it. */
  mount: MountPoint;
  p: Vec2;
  rotationDeg: number;
  distance: number;
}

const compatible = (mount: MountPoint, c: MountCandidate): boolean => {
  if (!mount.accepts.some((a) => c.accepts.includes(a))) return false;
  // A key mismatch is a real incompatibility — a 31.8 bar does not go into a
  // 25.4 stem — but only when BOTH sides declare one.
  if (mount.key && c.key && mount.key !== c.key) return false;
  return true;
};

/**
 * Best mount for a part being dragged to `at` (world mm).
 *
 * Returns null when nothing compatible is in range, in which case the part
 * simply stays where it was dropped and the checks report it as unmounted.
 */
export function snapMount(
  def: PartDefId,
  params: Record<string, number | string>,
  at: Vec2,
  candidates: MountCandidate[],
  tolMm: number,
  currentRotation = 0,
): MountFit | null {
  const partDef = getPart(def);
  if (!partDef) return null;
  const built = partDef.build(resolveParams(partDef, params));

  let best: MountFit | null = null;
  for (const mount of built.mounts) {
    for (const c of candidates) {
      if (!compatible(mount, c)) continue;
      const d = Math.hypot(c.p.x - at.x, c.p.y - at.y);
      if (d > tolMm) continue;
      if (best && d >= best.distance) continue;

      const rotationDeg =
        mount.rigid && c.dir !== null
          ? ((c.dir + 180 - mount.dir) % 360 + 360) % 360
          : currentRotation;

      // Place the part so its mount lands exactly on the target.
      const rad = (rotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const local = { x: mount.p.x * cos - mount.p.y * sin, y: mount.p.x * sin + mount.p.y * cos };

      best = {
        candidate: c,
        mount,
        p: { x: c.p.x - local.x, y: c.p.y - local.y },
        rotationDeg,
        distance: d,
      };
    }
  }
  return best;
}

/** Human-readable "what will this attach to" for the drag HUD. */
export const mountLabel = (fit: MountFit): string =>
  `${fit.mount.id} → ${fit.candidate.label}`;
