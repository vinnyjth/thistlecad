/**
 * Flat drafting palette.
 *
 * Filled silhouettes with a dark outline, on a dark ground. Chosen because it
 * stays legible at thumbnail size, costs nothing to render, and — the reason
 * that actually matters — a new library part only needs an outline, not art
 * direction. An illustrated style would make every future fork a design task.
 */

import { THEME_COLORS } from '../model/doc';
import { DEFAULT_THEME, type Theme } from '../model/scene';

export const theme: Theme = DEFAULT_THEME;

export const ui = {
  bg: THEME_COLORS.grid,
  canvas: '#12161c',
  panel: 'rgba(20,25,32,0.92)',
  panelBorder: 'rgba(255,255,255,0.10)',
  text: '#e8e2d4',
  textDim: '#8b939f',
  accent: THEME_COLORS.accent,
  ok: '#5bb98c',
  warn: '#e0a03a',
  error: '#e0603a',
  handle: '#ffffff',
  handleRing: 'rgba(0,0,0,0.55)',
  snap: '#5ad2e0',
} as const;

export const severityColor = (s: 'info' | 'warn' | 'error'): string =>
  s === 'error' ? ui.error : s === 'warn' ? ui.warn : ui.textDim;

/** Screen-space sizes in points, independent of zoom. */
export const HANDLE = {
  radius: 9,
  hitRadius: 22,
  ring: 2,
} as const;
