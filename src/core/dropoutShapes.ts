import { pathToRegions, pointInPolygon, type Region } from './svgPath';
import type { DropoutParams } from './types';

/**
 * Dropout silhouettes as polygons (world mm, axle at origin, +x forward,
 * +y up). Consumed by both the SVG views and the 3D extrusion, so the two
 * renderings always match. Holes (axle, slots, windows) are separate loops.
 */

export type Pt = [number, number];

export interface DropoutShape {
  body: Pt[];
  holes: Pt[][];
  /** Extra solid detail (e.g. socket bosses), drawn/extruded on top */
  bosses: Pt[][];
  /** Further plate regions beyond `body` (library dropouts: islands,
   * separate inserts), extruded at plate thickness */
  plates?: Region[];
}

function circle(cx: number, cy: number, r: number, n = 40): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/** Stadium (rounded slot) from (x0,y0) to (x1,y1), half-width r. */
function stadium(x0: number, y0: number, x1: number, y1: number, r: number, n = 12): Pt[] {
  const ang = Math.atan2(y1 - y0, x1 - x0);
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ang + Math.PI / 2 + (i / n) * Math.PI;
    pts.push([x0 + r * Math.cos(a), y0 + r * Math.sin(a)]);
  }
  for (let i = 0; i <= n; i++) {
    const a = ang - Math.PI / 2 + (i / n) * Math.PI;
    pts.push([x1 + r * Math.cos(a), y1 + r * Math.sin(a)]);
  }
  return pts;
}

export function dropoutShape(d: DropoutParams, side: 'drive' | 'nondrive' = 'drive'): DropoutShape {
  const r = d.axleDiameter / 2;
  switch (d.style) {
    case 'library':
      if (d.library) return libraryShape(d, side);
      return { body: circle(0, 0, 18), holes: [circle(0, 0, r)], bosses: [] };
    case 'flatPlate':
      return {
        body: [[-14, -12], [-18, 4], [-10, 15], [8, 17], [26, 10], [30, -2], [14, -13]],
        holes: [circle(0, 0, r)],
        bosses: [],
      };
    case 'hooded':
      return {
        body: [[-14, -12], [-16, 6], [-9, 20], [-2, 26], [8, 24], [13, 13], [28, 8], [30, -4], [14, -12]],
        holes: [circle(0, 0, r)],
        bosses: [circle(1, 16, 5.5)],
      };
    case 'breezer':
      return {
        body: [[-13, -11], [-15, 5], [-8, 22], [-3, 30], [5, 30], [10, 20], [12, 8], [24, 5], [26, -5], [12, -11]],
        holes: [circle(0, 0, r)],
        bosses: [circle(0, 22, 5)],
      };
    case 'track':
      return {
        body: [[-42, -10], [-42, 10], [24, 13], [32, 2], [26, -12]],
        holes: [stadium(-36, 0, 0, 0, r)],
        bosses: [],
      };
    case 'roadQR':
      return {
        body: [[-15, -22], [-17, 2], [-8, 14], [10, 14], [20, 4], [17, -18], [4, -24]],
        holes: [stadium(0, -16, 0, 0, r)],
        bosses: [],
      };
    case 'sliding':
      return {
        body: [[-38, -15], [-40, 13], [28, 16], [34, -6], [8, -16]],
        holes: [circle(0, 0, r), [[-32, -8], [-32, 8], [-12, 9], [-12, -8]]],
        bosses: [circle(-22, 0, 3)],
      };
    case 'rocker':
      return {
        body: circle(0, 0, 21),
        holes: [circle(0, 0, r), stadium(-13, 9, -5, 14, 3.5)],
        bosses: [[[-40, -8], [-40, 8], [-16, 12], [-14, -12]]],
      };
    case 'custom': {
      const pts = d.customOutline;
      if (pts && pts.length >= 3) {
        return { body: pts, holes: [circle(0, 0, r)], bosses: [] };
      }
      return { body: circle(0, 0, 18), holes: [circle(0, 0, r)], bosses: [] };
    }
  }
}

const regionCache = new Map<string, Region[]>();
function regionsOf(d: string): Region[] {
  let r = regionCache.get(d);
  if (!r) {
    r = pathToRegions(d);
    // Largest region first so it becomes `body`
    r.sort((a, b) => Math.abs(area(b.outer)) - Math.abs(area(a.outer)));
    regionCache.set(d, r);
  }
  return r;
}

function area(p: Pt[]): number {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]);
  return a / 2;
}

function libraryShape(d: DropoutParams, side: 'drive' | 'nondrive'): DropoutShape {
  const lib = d.library!;
  const nd = side === 'nondrive';
  const plate = regionsOf((nd && lib.areaNondrive) || lib.area);
  const insertPath = (nd && lib.insertNondrive) || lib.insert;
  const insert = insertPath ? regionsOf(insertPath) : [];
  // BikeCAD draws the axle separately, so some plates and UDH hanger inserts
  // are solid at the axle. Cut the hole wherever that is the case.
  const axleHole = circle(0, 0, d.axleDiameter / 2);
  const withAxle = (r: Region): Region =>
    pointInPolygon([0, 0], r.outer) && !r.holes.some((h) => pointInPolygon([0, 0], h))
      ? { outer: r.outer, holes: [...r.holes, axleHole] }
      : r;
  const [first, ...rest] = [...plate, ...insert].map(withAxle);
  return {
    body: first?.outer ?? circle(0, 0, 18),
    holes: first?.holes ?? [],
    bosses: lib.bolt ? regionsOf(lib.bolt).map((g) => g.outer) : [],
    plates: rest,
  };
}

/** All solid plate regions of a shape, `body` first. */
export function plateRegions(s: DropoutShape): Region[] {
  return [{ outer: s.body, holes: s.holes }, ...(s.plates ?? [])];
}

export const polyPath = (pts: Pt[], flipY = true): string =>
  `M ${pts.map(([x, y]) => `${x},${flipY ? -y : y}`).join(' L ')} Z`;
