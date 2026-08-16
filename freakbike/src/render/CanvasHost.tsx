/**
 * Canvas host — native.
 *
 * On iOS the Skia native module is already there, so this is a pass-through.
 * The web build resolves CanvasHost.web.tsx instead, which has to wait for
 * the CanvasKit wasm before anything can be drawn.
 */

import React from 'react';
import { SketchCanvas, type SketchCanvasProps } from './SketchCanvas';

export function CanvasHost(props: SketchCanvasProps): React.ReactElement {
  return <SketchCanvas {...props} />;
}
