/**
 * The parts registry.
 *
 * A flat map from PartDefId to PartDef, plus the selectors the picker needs.
 *
 * Lookups must never throw on an unknown id. Save files outlive library
 * versions, and the library will churn constantly as new parts get added —
 * an old sketch referencing a def that has been renamed must still open,
 * render as a placeholder, and keep its params so nothing is lost. Never
 * delete a PartDefId; deprecate and alias it here instead.
 */

import type { Archetype, PartDefId } from '../model/doc';
import { BAR_PARTS, FITTING_PARTS } from './bars';
import { DRIVE_PARTS } from './drivetrain';
import { FORK_PARTS } from './forks';
import { SADDLE_PARTS } from './saddles';
import { WHEEL_PARTS } from './wheels';
import type { PartCategory, PartDef } from './types';

const ALL: PartDef[] = [
  ...WHEEL_PARTS,
  ...FORK_PARTS,
  ...SADDLE_PARTS,
  ...BAR_PARTS,
  ...FITTING_PARTS,
  ...DRIVE_PARTS,
];

export const REGISTRY: Record<PartDefId, PartDef> = Object.fromEntries(
  ALL.map((d) => [d.id, d]),
);

/** Renamed ids keep working. Add here, never remove from REGISTRY. */
const ALIASES: Record<string, PartDefId> = {
  // e.g. 'fork.chopper': 'fork.triple30',
};

export function getPart(id: PartDefId): PartDef | undefined {
  return REGISTRY[id] ?? REGISTRY[ALIASES[id] ?? ''];
}

export const allParts = (): PartDef[] => ALL;

export const byCategory = (c: PartCategory): PartDef[] => ALL.filter((d) => d.category === c);

export const CATEGORY_ORDER: PartCategory[] = [
  'wheel', 'fork', 'saddle', 'bar', 'crank', 'drivetrain', 'seatpost', 'stem', 'accessory',
];

export const CATEGORY_LABEL: Record<PartCategory, string> = {
  wheel: 'Wheels',
  fork: 'Forks',
  saddle: 'Saddles',
  bar: 'Bars',
  crank: 'Cranks',
  drivetrain: 'Drivetrain',
  seatpost: 'Posts',
  stem: 'Stems',
  accessory: 'Extras',
};

/** Parts suited to an archetype first, then everything else, stable within
 *  each group so the picker never reshuffles under the user's thumb. */
export function suitedTo(archetype: Archetype, cat?: PartCategory): PartDef[] {
  const pool = cat ? byCategory(cat) : ALL;
  const hit = pool.filter((d) => d.suits.includes(archetype));
  const rest = pool.filter((d) => !d.suits.includes(archetype));
  return [...hit, ...rest];
}

export function search(q: string): PartDef[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return ALL;
  return ALL.filter(
    (d) =>
      d.name.toLowerCase().includes(needle) ||
      d.id.toLowerCase().includes(needle) ||
      d.tags.some((t) => t.toLowerCase().includes(needle)),
  );
}
