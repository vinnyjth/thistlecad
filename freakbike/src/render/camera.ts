/**
 * Camera maths for the canvas.
 *
 * The camera lives in Reanimated shared values, never in React state, so a
 * pan or a pinch costs zero re-renders — the Skia <Group matrix> reads the
 * shared value directly. Every function here is worklet-safe.
 *
 * Drawing space is what scene.ts emits: millimetres, Y down. Screen space is
 * points. The mapping is uniform scale plus translation:
 *
 *   screen = world * k + t
 */

import type { Vec2 } from '../model/vec2';

export interface Camera {
  tx: number;
  ty: number;
  /** Points per millimetre. */
  k: number;
}

export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 8;

export function worldToScreen(c: Camera, p: Vec2): Vec2 {
  'worklet';
  return { x: p.x * c.k + c.tx, y: p.y * c.k + c.ty };
}

export function screenToWorld(c: Camera, p: Vec2): Vec2 {
  'worklet';
  return { x: (p.x - c.tx) / c.k, y: (p.y - c.ty) / c.k };
}

/** Zoom about a fixed screen point, so a pinch keeps the pinch centre put. */
export function zoomAbout(c: Camera, screen: Vec2, factor: number): Camera {
  'worklet';
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.k * factor));
  const actual = k / c.k;
  return {
    k,
    tx: screen.x - (screen.x - c.tx) * actual,
    ty: screen.y - (screen.y - c.ty) * actual,
  };
}

/**
 * The extent a nearly-empty sketch is framed at.
 *
 * Fitting the true bounds of a blank canvas means fitting a point, which
 * pins the zoom to MAX_ZOOM — around 8 px/mm, where a fingertip covers 5mm
 * and the first tube you draw is a few centimetres long. Framing a
 * bike-sized area instead means the first stroke lands at a sane scale.
 */
export const EMPTY_EXTENT_MM = 1800;

/** Fit `bounds` into a viewport, with padding in points. */
export function fitTo(bounds: Rect, width: number, height: number, pad = 48): Camera {
  'worklet';
  const rawW = bounds.maxX - bounds.minX;
  const rawH = bounds.maxY - bounds.minY;
  const degenerate = !(rawW > 1) && !(rawH > 1);
  const w = degenerate ? EMPTY_EXTENT_MM : Math.max(1, rawW);
  const h = degenerate ? EMPTY_EXTENT_MM * 0.8 : Math.max(1, rawH);
  const k = Math.min(
    MAX_ZOOM,
    Math.max(MIN_ZOOM, Math.min((width - pad * 2) / w, (height - pad * 2) / h)),
  );
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { k, tx: width / 2 - cx * k, ty: height / 2 - cy * k };
}

/** Snap tolerance in world mm for the current zoom. Mirrors snapTolMm. */
export function tolFor(c: Camera, px = 22): number {
  'worklet';
  const t = px / c.k;
  return t < 2 ? 2 : t > 60 ? 60 : t;
}
