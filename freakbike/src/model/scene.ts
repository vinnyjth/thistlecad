/**
 * Sketch -> display list.
 *
 * This module is the seam that makes everything else possible. It is pure and
 * imports no renderer, so the same Scene can be drawn by Skia on a phone,
 * written to SVG for inspection, or rasterised headlessly by CanvasKit in a
 * test. If Skia's dev-build requirement ever becomes a problem, a
 * react-native-svg renderer is a small addition here rather than a rewrite.
 *
 * This is also the ONE place the world->drawing y-flip happens (y_draw = -y),
 * matching ThistleCAD's SideView. Downstream, everything is screen-oriented.
 */

import { chainTangents } from '../parts/drivetrain';
import { getPart } from '../parts/registry';
import type { PaintSlot, PartShape } from '../parts/types';
import { THEME_COLORS, tubePoints, tubeRadii, type Sketch } from './doc';
import { levelContacts, levelPoint, type GroundContact, type LevelResult } from './level';
import { solvePlacements, toWorld, type Placements } from './placement';
import { smoothPolyline, taperedPath } from './tapered';
import type { Vec2 } from './vec2';

export type DrawCmd =
  | { t: 'path'; d: string; fill: string; opacity?: number }
  | { t: 'stroke'; d: string; color: string; width: number; cap?: 'round' }
  | { t: 'circle'; cx: number; cy: number; r: number; fill: string }
  | { t: 'ring'; cx: number; cy: number; r: number; color: string; width: number }
  | {
      t: 'line';
      x1: number; y1: number; x2: number; y2: number;
      color: string; width: number; dash?: [number, number]; cap?: 'round';
    };

export interface Scene {
  /** Everything grown by SILHOUETTE, drawn opaque then faded as one layer. */
  silhouette: DrawCmd[];
  body: DrawCmd[];
  overlay: DrawCmd[];
  /** Drawing-space bounds of the body, for zoom-to-fit. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface Theme {
  colors: Record<string, string>;
  /** How far shapes grow for the outline pass, mm. */
  silhouette: number;
}

export const DEFAULT_THEME: Theme = {
  colors: { ...THEME_COLORS },
  silhouette: 1.4,
};

const slot = (theme: Theme, s: PaintSlot, override?: string): string => {
  if (override && (s === 'body' || s === 'accent')) return override;
  switch (s) {
    case 'body': return theme.colors['frame']!;
    case 'accent': return theme.colors['accent']!;
    case 'tire': return theme.colors['tire']!;
    case 'rim': return theme.colors['rim']!;
    case 'spoke': return theme.colors['rim']!;
    case 'dark': return theme.colors['outline']!;
    default: return 'none';
  }
};

/** World (Y up) -> drawing (Y down). The only flip in the codebase. */
const flip = (p: Vec2): Vec2 => ({ x: p.x, y: -p.y });

const polyPath = (pts: Vec2[], close = true): string =>
  pts.length === 0
    ? ''
    : `M ${pts.map((p) => `${round(p.x)},${round(p.y)}`).join(' L ')}${close ? ' Z' : ''}`;

const round = (n: number): number => Math.round(n * 1000) / 1000;

// ---- Ground ---------------------------------------------------------------

export interface DerivedGround {
  level: LevelResult;
  contacts: GroundContact[];
}

/** Every wheel's ground contact, in unlevelled world space. */
export function groundContacts(s: Sketch, pls: Placements): GroundContact[] {
  const out: GroundContact[] = [];
  for (const part of s.parts) {
    const pl = pls[part.id];
    if (!pl || pl.groundRadius === undefined) continue;
    const def = getPart(part.def);
    if (!def || def.category !== 'wheel') continue;
    // The hub is the part's own origin mount; fall back to the placement.
    const hub = pl.mounts['axle']?.p ?? pl.origin;
    out.push({ ref: part.id, c: hub, r: pl.groundRadius });
  }
  return out;
}

// ---- Shape conversion ----------------------------------------------------

interface Ctx {
  theme: Theme;
  /** Level rotation to apply before flipping. */
  theta: number;
  grow: number;
  color?: string;
}

const place = (ctx: Ctx, p: Vec2): Vec2 => flip(levelPoint(p, ctx.theta));

function shapeToCmds(ctx: Ctx, sh: PartShape, xf: (p: Vec2) => Vec2, scale: number): DrawCmd[] {
  const fill = slot(ctx.theme, sh.fill, ctx.color);
  if (fill === 'none') return [];
  const g = ctx.grow;
  switch (sh.kind) {
    case 'poly': {
      const pts = sh.pts.map(xf);
      // Growing a polygon properly needs an offset algorithm; for the outline
      // pass a stroke of the same width around the fill is visually identical
      // at these scales and far cheaper.
      return g > 0
        ? [
            { t: 'path', d: polyPath(pts), fill },
            { t: 'stroke', d: polyPath(pts), color: fill, width: g * 2 },
          ]
        : [{ t: 'path', d: polyPath(pts), fill }];
    }
    case 'taper': {
      const pts = sh.pts.map(xf);
      const radii = sh.radii.map((r) => r * scale + g);
      return [{ t: 'path', d: taperedPath(pts, radii), fill }];
    }
    case 'circle': {
      const c = xf(sh.c);
      return [{ t: 'circle', cx: round(c.x), cy: round(c.y), r: round(sh.r * scale + g), fill }];
    }
    case 'ring': {
      const c = xf(sh.c);
      return [
        {
          t: 'ring',
          cx: round(c.x),
          cy: round(c.y),
          r: round(sh.r * scale),
          color: fill,
          width: round(sh.width * scale + g * 2),
        },
      ];
    }
    case 'spokes': {
      if (sh.count <= 0) return [];
      const out: DrawCmd[] = [];
      for (let i = 0; i < sh.count; i++) {
        const a = (Math.PI * i) / sh.count;
        const p1 = xf({ x: sh.c.x + Math.cos(a) * sh.r, y: sh.c.y + Math.sin(a) * sh.r });
        const p2 = xf({ x: sh.c.x - Math.cos(a) * sh.r, y: sh.c.y - Math.sin(a) * sh.r });
        out.push({
          t: 'line',
          x1: round(p1.x), y1: round(p1.y), x2: round(p2.x), y2: round(p2.y),
          color: fill, width: 1.6 * scale + g,
        });
      }
      return out;
    }
    case 'line': {
      const a = xf(sh.a);
      const b = xf(sh.b);
      return [
        {
          t: 'line',
          x1: round(a.x), y1: round(a.y), x2: round(b.x), y2: round(b.y),
          color: fill, width: round(sh.width * scale + g * 2), cap: 'round',
        },
      ];
    }
  }
}

// ---- The scene builder ---------------------------------------------------

export interface BuildSceneOpts {
  theme?: Theme;
  /** Skip the outline pass (used for the tiny gallery thumbnails). */
  noSilhouette?: boolean;
  /**
   * Draw the sketch exactly as authored, without rotating it onto a ground
   * line. Only for laying parts out on a sheet — a catalogue page of loose
   * wheels has no meaningful "ground", and levelling it would tilt the grid.
   */
  noLevel?: boolean;
}

export function buildScene(s: Sketch, opts: BuildSceneOpts = {}): Scene {
  const theme = opts.theme ?? DEFAULT_THEME;
  const pls = solvePlacements(s);
  const contacts = groundContacts(s, pls);
  const level = opts.noLevel
    ? { ...levelContacts([]), groundY: 0 }
    : levelContacts(contacts);
  const theta = level.theta;

  const body: DrawCmd[] = [];
  const silhouette: DrawCmd[] = [];
  const overlay: DrawCmd[] = [];

  const emit = (grow: number, into: DrawCmd[]): void => {
    const ctx: Ctx = { theme, theta, grow };

    // Draw order is by `layer`, then by document order within a layer, across
    // tubes AND parts together. Doing tubes-then-parts instead would paint a
    // tall bike's 1.6m steerer straight over the frame it runs inside, and
    // wheels over the stays that reach them.
    type Job = { layer: number; seq: number; run: () => void };
    const jobs: Job[] = [];
    let seq = 0;

    for (const tube of s.tubes) {
      if (tube.hidden) continue;
      jobs.push({ layer: tube.layer, seq: seq++, run: () => drawTube(tube) });
    }
    for (const part of s.parts) {
      jobs.push({ layer: part.layer, seq: seq++, run: () => drawPart(part) });
    }
    for (const link of s.drive) {
      // Chains hang outboard of everything they touch.
      jobs.push({ layer: 1, seq: seq++, run: () => drawChain(link) });
    }

    function drawTube(tube: (typeof s.tubes)[number]): void {
      let pts = tubePoints(s, tube);
      let radii = tubeRadii(s, tube);
      if (tube.curve === 'smooth' && pts.length > 2) {
        const sm = smoothPolyline(pts, radii);
        pts = sm.pts;
        radii = sm.radii;
      }
      const drawn = pts.map((p) => place(ctx, p));
      const grown = radii.map((r) => r + grow);
      const d = taperedPath(drawn, grown);
      if (d) into.push({ t: 'path', d, fill: grow > 0 ? theme.colors['outline']! : tube.color });
    }

    function drawPart(part: (typeof s.parts)[number]): void {
      const pl = pls[part.id];
      if (!pl) return;
      const pctx: Ctx = { ...ctx, ...(part.color !== undefined ? { color: part.color } : {}) };
      if (!pl.build) {
        // Unknown def: a placeholder marker. Never throw, never drop the
        // instance — the params must survive so the file round-trips.
        if (grow === 0) {
          const c = place(ctx, pl.origin);
          overlay.push({
            t: 'ring', cx: round(c.x), cy: round(c.y), r: 40,
            color: theme.colors['accent']!, width: 2,
          });
        }
        return;
      }
      const xf = (p: Vec2): Vec2 => place(pctx, toWorld(pl, p));
      for (const sh of pl.build.shapes) {
        for (const cmd of shapeToCmds(pctx, sh, xf, pl.scale)) into.push(cmd);
      }
    }

    function drawChain(link: (typeof s.drive)[number]): void {
      const a = pls[link.from.part]?.mounts[link.from.mount];
      const b = pls[link.to.part]?.mounts[link.to.mount];
      const ra = radiusOfMount(pls, link.from.part, link.from.mount);
      const rb = radiusOfMount(pls, link.to.part, link.to.mount);
      if (!a || !b || ra === null || rb === null) return;
      const tan = chainTangents(a.p, ra, b.p, rb);
      if (!tan) return;
      const w = 6 + grow * 2;
      for (const [p, q] of [tan.a, tan.b]) {
        const dp = place(ctx, p);
        const dq = place(ctx, q);
        into.push({
          t: 'line',
          x1: round(dp.x), y1: round(dp.y), x2: round(dq.x), y2: round(dq.y),
          color: grow > 0 ? theme.colors['outline']! : theme.colors['rim']!,
          width: w, cap: 'round',
        });
      }
    }

    jobs.sort((p, q) => (p.layer - q.layer) || (p.seq - q.seq));
    for (const j of jobs) j.run();
  };

  emit(0, body);
  if (!opts.noSilhouette) emit(theme.silhouette, silhouette);

  // Bounds from the body pass, before the ground line is added, so an
  // infinite-looking ground never dominates zoom-to-fit.
  const bounds = boundsOfCmds(body);

  if (s.canvas.showGround) {
    const y = -level.groundY;
    const pad = 200;
    overlay.unshift({
      t: 'line',
      x1: round(bounds.minX - pad), y1: round(y),
      x2: round(bounds.maxX + pad), y2: round(y),
      color: theme.colors['ground']!, width: 3,
    });
  }

  return { silhouette, body, overlay, bounds };
}

function radiusOfMount(pls: Placements, part: string, mount: string): number | null {
  const pl = pls[part];
  if (!pl?.build) return null;
  const m = pl.build.mounts.find((x) => x.id === mount);
  return m?.radius === undefined ? null : m.radius * pl.scale;
}

export function boundsOfCmds(cmds: DrawCmd[]): Scene['bounds'] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const grow = (x: number, y: number, pad = 0): void => {
    minX = Math.min(minX, x - pad);
    minY = Math.min(minY, y - pad);
    maxX = Math.max(maxX, x + pad);
    maxY = Math.max(maxY, y + pad);
  };
  const scanPath = (d: string, pad: number): void => {
    // Path data here is only ever M/L/Z with comma-separated pairs.
    const nums = d.match(/-?\d+(\.\d+)?/g);
    if (!nums) return;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      grow(Number(nums[i]), Number(nums[i + 1]), pad);
    }
  };
  for (const c of cmds) {
    switch (c.t) {
      case 'path': scanPath(c.d, 0); break;
      case 'stroke': scanPath(c.d, c.width / 2); break;
      case 'circle': grow(c.cx, c.cy, c.r); break;
      case 'ring': grow(c.cx, c.cy, c.r + c.width / 2); break;
      case 'line':
        grow(c.x1, c.y1, c.width / 2);
        grow(c.x2, c.y2, c.width / 2);
        break;
    }
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}
