/**
 * The sketch canvas.
 *
 * Pan and pinch drive Reanimated shared values that feed a Skia matrix
 * directly, so moving around the drawing causes ZERO React re-renders. The
 * scene itself is rebuilt only when the document changes.
 *
 * Two-finger pan and pinch are always live, in every tool. Requiring a mode
 * switch to move the canvas is the single fastest way to make a drawing app
 * feel broken.
 */

import React, { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import {
  Canvas,
  Group,
  Skia,
  useCanvasRef,
  type CanvasRef,
  type SkMatrix,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import type { Sketch } from '../model/doc';
import { buildScene, type Scene } from '../model/scene';
import { fitTo, MAX_ZOOM, MIN_ZOOM } from './camera';
import type { CameraValues } from './useCamera';
import { DrawCmds, Silhouette } from './drawScene';
import { Overlay } from './Overlay';
import type { OverlayData } from './overlayData';
import { theme, ui } from './theme';

export interface SketchCanvasProps {
  doc: Sketch;
  camera: CameraValues;
  /**
   * Handles, the snap indicator and the in-progress tube, as plain data.
   * Passed as data rather than as elements so the calling screen never has to
   * import anything Skia-touching — see overlayData.ts.
   */
  overlay?: OverlayData;
  /** A gesture to race against pan/zoom — the active tool's own handler. */
  toolGesture?: ReturnType<typeof Gesture.Race>;
  onLayout?: (size: { width: number; height: number }) => void;
  /**
   * Fired when a pan/pinch SETTLES, not while it runs. On-canvas handles need
   * the zoom as a plain number to stay a constant screen size, and reading a
   * shared value during render would re-render the tree on every frame of a
   * pinch — exactly what driving Skia from shared values avoids.
   */
  onZoomSettled?: (k: number) => void;
  /**
   * Whether a double tap re-frames the drawing.
   *
   * Off for tools where tapping is the primary action. A tube is laid down
   * by tapping repeatedly, and a double-tap recogniser sitting in front of
   * that silently eats every second point.
   */
  enableDoubleTapFit?: boolean;
  /** Handed the live canvas so the caller can snapshot it for export. */
  onCanvasRef?: (ref: CanvasRef | null) => void;
}

export function SketchCanvas({
  doc,
  camera,
  overlay,
  toolGesture,
  onLayout,
  onZoomSettled,
  enableDoubleTapFit = true,
  onCanvasRef,
}: SketchCanvasProps): React.ReactElement {
  const canvasRef = useCanvasRef();
  useEffect(() => {
    onCanvasRef?.(canvasRef.current);
    return () => onCanvasRef?.(null);
  }, [onCanvasRef, canvasRef]);
  const size = useSharedValue({ width: 0, height: 0 });
  const startTx = useSharedValue(0);
  const startTy = useSharedValue(0);
  const startK = useSharedValue(1);

  // The scene is pure and cheap to memoise; it is rebuilt only when the
  // document actually changes, never while panning.
  const scene: Scene = useMemo(() => buildScene(doc, { theme }), [doc]);

  const matrix = useDerivedValue<SkMatrix>(() => {
    const m = Skia.Matrix();
    m.translate(camera.tx.value, camera.ty.value);
    m.scale(camera.k.value, camera.k.value);
    return m;
  });

  const frame = useCallback(
    (width: number, height: number) => {
      if (width === 0 || height === 0) return;
      const c = fitTo(scene.bounds, width, height);
      camera.tx.value = c.tx;
      camera.ty.value = c.ty;
      camera.k.value = c.k;
      onZoomSettled?.(c.k);
    },
    [scene, camera, onZoomSettled],
  );

  // Frame on layout, not in an effect. Layout runs after the first paint, so
  // an effect scheduled at mount reads a zero size and silently skips —
  // leaving the drawing at the default zoom in the corner of the screen.
  const framedFor = useSharedValue('');
  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      size.value = { width, height };
      // Re-frame when a different sketch is opened, but never while the user
      // is looking at one — that would fight their panning.
      if (framedFor.value !== doc.id && width > 0 && height > 0) {
        framedFor.value = doc.id;
        frame(width, height);
      }
      onLayout?.({ width, height });
    },
    [onLayout, size, framedFor, doc.id, frame],
  );

  // If the sketch is swapped without a re-layout, frame it anyway.
  useEffect(() => {
    const { width, height } = size.value;
    if (framedFor.value === doc.id || width === 0 || height === 0) return;
    framedFor.value = doc.id;
    frame(width, height);
  }, [doc.id, frame, framedFor, size]);

  const pan = Gesture.Pan()
    .minPointers(2)
    .maxPointers(2)
    .averageTouches(true)
    .onStart(() => {
      startTx.value = camera.tx.value;
      startTy.value = camera.ty.value;
    })
    .onUpdate((e) => {
      camera.tx.value = startTx.value + e.translationX;
      camera.ty.value = startTy.value + e.translationY;
    });

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startK.value = camera.k.value;
      startTx.value = camera.tx.value;
      startTy.value = camera.ty.value;
    })
    .onUpdate((e) => {
      const raw = startK.value * e.scale;
      const k = raw < MIN_ZOOM ? MIN_ZOOM : raw > MAX_ZOOM ? MAX_ZOOM : raw;
      // Keep whatever is under the fingers under the fingers.
      const ratio = k / startK.value;
      camera.k.value = k;
      camera.tx.value = e.focalX - (e.focalX - startTx.value) * ratio;
      camera.ty.value = e.focalY - (e.focalY - startTy.value) * ratio;
    })
    .onEnd(() => {
      if (onZoomSettled) runOnJS(onZoomSettled)(camera.k.value);
    });

  // Double tap re-frames — the universal "I am lost, show me the whole thing".
  const bounds = scene.bounds;
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const { width, height } = size.value;
      if (width === 0) return;
      const c = fitTo(bounds, width, height);
      camera.tx.value = c.tx;
      camera.ty.value = c.ty;
      camera.k.value = c.k;
      if (onZoomSettled) runOnJS(onZoomSettled)(c.k);
    });

  // Navigation is two-fingered and the tools are one-fingered, so they do not
  // actually compete and must run SIMULTANEOUSLY. Composing them with
  // Exclusive instead gives the pan priority while it waits to see whether a
  // second finger arrives, which starves the tool gesture: taps register as
  // "begun" and then never activate, so nothing is ever placed.
  const navigate = Gesture.Simultaneous(pan, pinch);
  const taps =
    toolGesture && enableDoubleTapFit
      ? Gesture.Exclusive(doubleTap, toolGesture)
      : (toolGesture ?? doubleTap);
  const composed = Gesture.Simultaneous(navigate, taps);

  return (
    <GestureDetector gesture={composed}>
      <View style={styles.fill} onLayout={handleLayout} collapsable={false}>
        <Canvas style={styles.fill} ref={canvasRef}>
          <Group matrix={matrix}>
            <Silhouette cmds={scene.silhouette} />
            <DrawCmds cmds={scene.body} />
            <DrawCmds cmds={scene.overlay} />
            {overlay && <Overlay doc={doc} {...overlay} />}
          </Group>
        </Canvas>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: ui.canvas },
});

// Also default-exported so CanvasHost.web.tsx can hand it to WithSkiaWeb,
// which takes a `() => Promise<{ default: Component }>`.
export default SketchCanvas;
