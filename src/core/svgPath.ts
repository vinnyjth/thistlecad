/**
 * Minimal SVG path → polygon conversion for imported dropout outlines.
 * Handles M/L/H/V/C/Q/Z (absolute and relative); curves are flattened.
 * Coordinates pass through unchanged (no y flip).
 */

export type Pt = [number, number];

export interface Region {
  outer: Pt[];
  holes: Pt[][];
}

/** Flatten a path into closed loops (one per subpath). */
export function pathToLoops(d: string, segmentsPerCurve = 10): Pt[][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const loops: Pt[][] = [];
  let cur: Pt[] = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let cmd = '';
  let i = 0;
  const num = () => Number(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);
  const flush = () => {
    if (cur.length >= 3) loops.push(cur);
    cur = [];
  };

  while (i < tokens.length) {
    if (!isNum()) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M':
        flush();
        x = ox + num();
        y = oy + num();
        startX = x;
        startY = y;
        cur.push([x, y]);
        cmd = rel ? 'l' : 'L'; // implicit lineto for further pairs
        break;
      case 'L':
        x = ox + num();
        y = oy + num();
        cur.push([x, y]);
        break;
      case 'H':
        x = ox + num();
        cur.push([x, y]);
        break;
      case 'V':
        y = oy + num();
        cur.push([x, y]);
        break;
      case 'C': {
        const c1x = ox + num(), c1y = oy + num();
        const c2x = ox + num(), c2y = oy + num();
        const ex = ox + num(), ey = oy + num();
        for (let s = 1; s <= segmentsPerCurve; s++) {
          const t = s / segmentsPerCurve;
          const u = 1 - t;
          cur.push([
            u * u * u * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * ex,
            u * u * u * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * ey,
          ]);
        }
        x = ex;
        y = ey;
        break;
      }
      case 'Q': {
        const cx = ox + num(), cy = oy + num();
        const ex = ox + num(), ey = oy + num();
        for (let s = 1; s <= segmentsPerCurve; s++) {
          const t = s / segmentsPerCurve;
          const u = 1 - t;
          cur.push([u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey]);
        }
        x = ex;
        y = ey;
        break;
      }
      case 'Z':
        x = startX;
        y = startY;
        flush();
        break;
      default:
        throw new Error(`Unsupported SVG path command "${cmd}"`);
    }
  }
  flush();
  return loops.map(dedupeClosing);
}

function dedupeClosing(loop: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of loop) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-6 || Math.abs(q[1] - p[1]) > 1e-6) out.push(p);
  }
  const a = out[0];
  const b = out[out.length - 1];
  if (out.length > 1 && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) out.pop();
  return out;
}

export function pointInPolygon([px, py]: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  }
  return Math.abs(a) / 2;
}

/**
 * Group even-odd loops into solid regions: a loop nested inside an even
 * number of others is an outer boundary; one nested inside an odd number is
 * a hole in its innermost container. Assumes loops don't cross each other.
 */
export function evenOddRegions(loops: Pt[][]): Region[] {
  const areas = loops.map(polygonArea);
  // A loop's containers are the larger loops that hold one of its vertices.
  const parents = loops.map((loop, i) =>
    loops
      .map((_, j) => j)
      .filter((j) => j !== i && areas[j] > areas[i] && pointInPolygon(loop[0], loops[j])),
  );
  const regions = new Map<number, Region>();
  loops.forEach((loop, i) => {
    if (parents[i].length % 2 === 0) regions.set(i, { outer: loop, holes: [] });
  });
  loops.forEach((loop, i) => {
    if (parents[i].length % 2 === 1) {
      // innermost container = the smallest-area parent
      const host = parents[i].reduce((a, b) => (areas[a] < areas[b] ? a : b));
      regions.get(host)?.holes.push(loop);
    }
  });
  return [...regions.values()];
}

export const pathToRegions = (d: string): Region[] => evenOddRegions(pathToLoops(d));
