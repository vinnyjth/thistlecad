import type { DropoutParams, DropoutStyle } from './types';

/**
 * Parametric dropout library. These are the standard framebuilding families
 * (the range Paragon Machine Works et al. sell); manufacturer-exact outlines
 * can be brought in with style 'custom' + an outline polygon (mm, relative to
 * the axle, +x forward, +y up).
 */

export interface DropoutStyleMeta {
  id: DropoutStyle;
  label: string;
  note: string;
  /** Sensible default stay landing points relative to the axle */
  csAttach: { x: number; y: number };
  ssAttach: { x: number; y: number };
  axleDiameter: number;
}

export const DROPOUT_STYLES: DropoutStyleMeta[] = [
  {
    id: 'flatPlate',
    label: 'Flat plate (thru-axle)',
    note: 'Modern flat plate, 12 mm thru-axle',
    csAttach: { x: 0, y: 0 },
    ssAttach: { x: 0, y: 0 },
    axleDiameter: 12,
  },
  {
    id: 'hooded',
    label: 'Hooded',
    note: 'Hooded socket, stays plug in',
    csAttach: { x: 0, y: 3 },
    ssAttach: { x: 2, y: 16 },
    axleDiameter: 12,
  },
  {
    id: 'breezer',
    label: 'Breezer-style',
    note: 'Seatstay socket above the axle',
    csAttach: { x: 0, y: 0 },
    ssAttach: { x: 0, y: 18 },
    axleDiameter: 10,
  },
  {
    id: 'track',
    label: 'Track ends',
    note: 'Rear-facing horizontal slot',
    csAttach: { x: -12, y: 0 },
    ssAttach: { x: -12, y: 0 },
    axleDiameter: 10,
  },
  {
    id: 'roadQR',
    label: 'Road QR (vertical)',
    note: 'Classic vertical slot, quick release',
    csAttach: { x: 0, y: 4 },
    ssAttach: { x: 0, y: 4 },
    axleDiameter: 10,
  },
  {
    id: 'sliding',
    label: 'Sliding',
    note: 'Slider insert for belt / singlespeed',
    csAttach: { x: -18, y: 0 },
    ssAttach: { x: -15, y: 8 },
    axleDiameter: 12,
  },
  {
    id: 'rocker',
    label: 'Rocker',
    note: 'Swinging insert, chain tension by rotation',
    csAttach: { x: -20, y: 0 },
    ssAttach: { x: -16, y: 6 },
    axleDiameter: 12,
  },
  {
    id: 'custom',
    label: 'Custom (imported)',
    note: 'Outline polygon imported as JSON',
    csAttach: { x: 0, y: 0 },
    ssAttach: { x: 0, y: 0 },
    axleDiameter: 12,
  },
  {
    id: 'library',
    label: 'BikeCAD library…',
    note: 'Manufacturer dropouts from BikeCAD, aligned to the chainstay',
    csAttach: { x: 0, y: 0 },
    ssAttach: { x: 0, y: 0 },
    axleDiameter: 12,
  },
];

export function dropoutStyleMeta(style: DropoutStyle): DropoutStyleMeta {
  return DROPOUT_STYLES.find((s) => s.id === style) ?? DROPOUT_STYLES[0];
}

export function defaultDropout(style: DropoutStyle = 'flatPlate'): DropoutParams {
  const m = dropoutStyleMeta(style);
  return {
    style,
    axleDiameter: m.axleDiameter,
    csAttach: { ...m.csAttach },
    ssAttach: { ...m.ssAttach },
  };
}

/** Parse a pasted custom outline: JSON `[[x,y], ...]` in mm around the axle. */
export function parseDropoutOutline(text: string): [number, number][] | null {
  try {
    const arr = JSON.parse(text) as unknown;
    if (!Array.isArray(arr) || arr.length < 3) return null;
    const pts: [number, number][] = [];
    for (const p of arr) {
      if (!Array.isArray(p) || p.length < 2) return null;
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (Math.abs(x) > 200 || Math.abs(y) > 200) return null;
      pts.push([x, y]);
    }
    return pts;
  } catch {
    return null;
  }
}
