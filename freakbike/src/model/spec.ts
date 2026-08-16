/**
 * The readable summary of a drawing.
 *
 * Pure, so it is unit-testable and can also feed a future share-sheet export.
 * Anything the sketch does not determine is omitted rather than shown as a
 * zero — a bike with no head tube has no trail, and "0 mm" would be a lie.
 */

import { getPart } from '../parts/registry';
import { deriveGeometry, type Geometry } from './checks';
import type { Sketch } from './doc';
import { levelPoint } from './level';
import { TALLBIKE_GEARING } from './templates/tallbike';

export interface SpecRow {
  label: string;
  value: string;
}

const mm = (n: number): string => `${Math.round(n)} mm`;

export function buildSpec(s: Sketch, pre?: Geometry): SpecRow[] {
  const g = pre ?? deriveGeometry(s);
  const rows: SpecRow[] = [];

  if (g.wheelbase !== null) rows.push({ label: 'Wheelbase', value: mm(g.wheelbase) });
  if (g.level.levelled.length >= 2) {
    rows.push({ label: 'BB height', value: mm(g.bbHeight) });
  }
  if (g.trail !== null) rows.push({ label: 'Trail', value: mm(g.trail) });
  if (g.headAngleDeg !== null) {
    rows.push({ label: 'Head angle', value: `${g.headAngleDeg.toFixed(1)}°` });
  }
  if (Math.abs(g.level.attitudeDeg) > 1) {
    rows.push({ label: 'Attitude', value: `${g.level.attitudeDeg.toFixed(1)}°` });
  }

  // Saddle height above the ground: the number that tells you whether you can
  // get on the thing.
  const saddle = s.parts.find((p) => getPart(p.def)?.category === 'saddle');
  if (saddle) {
    const sit = g.placements[saddle.id]?.mounts['sit']?.p;
    if (sit) {
      const levelled = levelPoint(sit, g.level.theta);
      rows.push({ label: 'Saddle height', value: mm(levelled.y - g.groundY) });
    }
  }

  const wheels = s.parts
    .filter((p) => getPart(p.def)?.category === 'wheel')
    .map((p) => Number(p.params['bsd'] ?? 0))
    .filter((b) => b > 0);
  if (wheels.length) {
    const unique = [...new Set(wheels)].sort((a, b) => b - a);
    rows.push({ label: 'Wheels', value: unique.map((b) => `${b}`).join(' / ') });
  }

  rows.push({ label: 'Tubes', value: `${s.tubes.length}` });
  rows.push({ label: 'Parts', value: `${s.parts.length}` });

  if (s.drive.length > 0) {
    const ratio = driveRatio(s);
    if (ratio !== null) {
      const wheelR = g.placements[rearWheelId(s) ?? '']?.groundRadius;
      rows.push({ label: 'Gear ratio', value: ratio.toFixed(2) });
      if (wheelR) {
        rows.push({
          label: 'Gear inches',
          value: ((ratio * 2 * wheelR) / 25.4).toFixed(1),
        });
      }
    }
  }

  return rows;
}

function rearWheelId(s: Sketch): string | null {
  const wheels = s.parts.filter((p) => getPart(p.def)?.category === 'wheel');
  if (wheels.length === 0) return null;
  return wheels.reduce((a, b) => (a.p.x <= b.p.x ? a : b)).id;
}

/**
 * Overall ratio through however many chain stages there are.
 *
 * Each stage multiplies, which is exactly why a tall bike's jackshaft matters:
 * a 1:1 first stage then 44:18 gives the same gear as a normal bike, with the
 * power delivered a metre lower down.
 */
export function driveRatio(s: Sketch): number | null {
  if (s.drive.length === 0) return null;
  let ratio = 1;
  for (const link of s.drive) {
    const from = getPart(s.parts.find((p) => p.id === link.from.part)?.def ?? '');
    const to = getPart(s.parts.find((p) => p.id === link.to.part)?.def ?? '');
    if (!from || !to) return null;
    const fromPart = s.parts.find((p) => p.id === link.from.part)!;
    const toPart = s.parts.find((p) => p.id === link.to.part)!;
    const driveT = teethOf(fromPart.params, link.from.mount);
    const drivenT = teethOf(toPart.params, link.to.mount);
    if (!driveT || !drivenT) return null;
    ratio *= driveT / drivenT;
  }
  return ratio;
}

function teethOf(params: Record<string, number | string>, mount: string): number | null {
  const key =
    mount === 'ring' ? (params['ringTeeth'] ?? params['teeth']) :
    mount === 'cog' ? (params['cogTeeth'] ?? params['teeth']) :
    params['teeth'];
  const n = Number(key);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Re-exported so the template's own numbers and the spec cannot drift. */
export { TALLBIKE_GEARING };
