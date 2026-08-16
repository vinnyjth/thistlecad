/**
 * Scene -> SVG.
 *
 * Forty lines, no dependencies, and it pays for itself several times over:
 * it is how the sketch can be *looked at* during development on a machine
 * with no phone and no simulator, it gives the golden-image tests something
 * to diff, and it is a genuinely useful export format for anyone who wants to
 * take a drawing into Illustrator or a laser cutter.
 */

import type { DrawCmd, Scene } from './scene';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function cmdToSvg(c: DrawCmd): string {
  switch (c.t) {
    case 'path':
      return `<path d="${c.d}" fill="${esc(c.fill)}"${c.opacity !== undefined ? ` opacity="${c.opacity}"` : ''}/>`;
    case 'stroke':
      return `<path d="${c.d}" fill="none" stroke="${esc(c.color)}" stroke-width="${c.width}" stroke-linejoin="round"${c.cap ? ` stroke-linecap="${c.cap}"` : ''}/>`;
    case 'circle':
      return `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="${esc(c.fill)}"/>`;
    case 'ring':
      return `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="none" stroke="${esc(c.color)}" stroke-width="${c.width}"/>`;
    case 'line':
      return `<line x1="${c.x1}" y1="${c.y1}" x2="${c.x2}" y2="${c.y2}" stroke="${esc(c.color)}" stroke-width="${c.width}"${c.cap ? ` stroke-linecap="${c.cap}"` : ''}${c.dash ? ` stroke-dasharray="${c.dash[0]} ${c.dash[1]}"` : ''}/>`;
  }
}

export interface SvgOpts {
  background?: string;
  /** Padding around the content bounds, in mm. */
  pad?: number;
  /** Opacity of the silhouette layer. Matches the Skia saveLayer value. */
  silhouetteOpacity?: number;
  width?: number;
}

export function sceneToSvg(scene: Scene, opts: SvgOpts = {}): string {
  const pad = opts.pad ?? 60;
  const b = scene.bounds;
  const x = b.minX - pad;
  const y = b.minY - pad;
  const w = Math.max(1, b.maxX - b.minX + pad * 2);
  const h = Math.max(1, b.maxY - b.minY + pad * 2);
  const opacity = opts.silhouetteOpacity ?? 0.42;

  const px = opts.width ?? 1200;
  const py = Math.round((px * h) / w);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${round(x)} ${round(y)} ${round(w)} ${round(h)}" width="${px}" height="${py}">`,
  ];
  if (opts.background) {
    parts.push(`<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="${esc(opts.background)}"/>`);
  }
  if (scene.silhouette.length) {
    // One group at a shared opacity, so overlapping tubes do not compound
    // into darker joints. This mirrors what Skia's <Group layer> does, and is
    // the fix for the seam artefact the web app has.
    parts.push(`<g opacity="${opacity}">`);
    for (const c of scene.silhouette) parts.push(cmdToSvg(c));
    parts.push('</g>');
  }
  for (const c of scene.body) parts.push(cmdToSvg(c));
  for (const c of scene.overlay) parts.push(cmdToSvg(c));
  parts.push('</svg>');
  return parts.join('\n');
}

const round = (n: number): number => Math.round(n * 100) / 100;
