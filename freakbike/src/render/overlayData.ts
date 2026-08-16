/**
 * What the canvas overlay needs to draw, as plain data.
 *
 * Kept in its own Skia-free module so a screen can describe the overlay
 * without importing anything that touches Skia. On the web the Skia binding
 * does not exist until LoadSkiaWeb has run, and any eager import of a
 * Skia-touching module from a screen captures it as undefined — which
 * surfaces later as "Cannot read properties of undefined (reading 'Matrix')".
 * Only the lazily-loaded canvas may import Skia.
 */

import type { TouchSnapResult } from '../model/snapTouch';
import type { Vec2 } from '../model/vec2';
import type { Selection } from '../store/uiStore';

export interface OverlayData {
  selection: Selection;
  /** Live snap indicator, in drawing space. */
  indicator: TouchSnapResult | null;
  /** The polyline currently being drawn, in drawing space. */
  pending: Vec2[];
  /** Points per mm, so handles keep a constant screen size. */
  k: number;
}
