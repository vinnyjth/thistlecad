import type { DropoutParams, LibraryDropout } from './types';

/**
 * BikeCAD's dropout library (168 manufacturer dropouts), used with
 * permission. Source: github.com/vinnyjth/dropout-library, slimmed by
 * scripts/build-bikecad-dropouts.mjs. The catalog is ~1 MB, so it is loaded
 * on demand; a chosen dropout is copied into the design (see LibraryDropout).
 */

export interface BikecadDropout extends LibraryDropout {
  /** Chainstay / seatstay socket ends, dropout-local mm */
  cs?: [number, number];
  ss?: [number, number];
  /** Axle slot direction, degrees (-90 = vertical, opening down) */
  slotAngle?: number;
  flags: string[];
}

let catalog: Promise<BikecadDropout[]> | null = null;

export function loadBikecadCatalog(): Promise<BikecadDropout[]> {
  catalog ??= import('../data/bikecad-dropouts.json').then(
    (m) => m.default,
  );
  return catalog;
}

const FLAG_LABELS: Record<string, string> = {
  isDisc: 'disc',
  isPostMount: 'post mount',
  hasHanger: 'hanger',
  hasInsert: 'insert',
  hasBolts: 'bolt-on',
};

export function describeBikecadDropout(e: BikecadDropout): string {
  const parts = e.flags.map((f) => FLAG_LABELS[f]).filter(Boolean);
  if (e.slotAngle !== undefined && Math.abs(Math.abs(e.slotAngle) - 180) < 1) parts.push('horizontal slot');
  return parts.join(' · ');
}

/** Dropout params for a library entry, keeping the current axle size. */
export function libraryDropoutParams(e: BikecadDropout, axleDiameter: number): DropoutParams {
  const library: LibraryDropout = { key: e.key, name: e.name, area: e.area };
  for (const k of ['areaNondrive', 'insert', 'insertNondrive', 'bolt', 'detail'] as const) {
    if (e[k]) library[k] = e[k];
  }
  const [csx, csy] = e.cs ?? [0, 0];
  const [ssx, ssy] = e.ss ?? [0, 0];
  return {
    style: 'library',
    axleDiameter,
    csAttach: { x: csx, y: csy },
    ssAttach: { x: ssx, y: ssy },
    library,
  };
}

/** Validate a library snapshot from a loaded file. */
export function parseLibraryDropout(v: unknown): LibraryDropout | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== 'string' || typeof o.name !== 'string' || typeof o.area !== 'string') return undefined;
  const out: LibraryDropout = { key: o.key, name: o.name, area: o.area };
  for (const k of ['areaNondrive', 'insert', 'insertNondrive', 'bolt', 'detail'] as const) {
    if (typeof o[k] === 'string') out[k] = o[k];
  }
  return out;
}
