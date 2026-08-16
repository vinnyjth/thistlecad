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
import { Canvas, Group, Skia, type SkMatrix } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';
import type { Sketch } from '../model/doc';
import { buildScene, type Scene } from '../model/scene';
import { fitTo, MAX_ZOOM, MIN_ZOOM } from './camera';
import type { CameraValues } from './useCamera';
import { DrawCmds, Silhouette } from './drawScene';
import { theme, ui } from './theme';

export interface SketchCanvasProps {
  doc: Sketch;
  camera: CameraValues;
  /** Extra Skia content drawn in WORLD space, above the sketch. */
  children?: React.ReactNode;
  /** Extra Skia content drawn in SCREEN space (handles, indicators). */
  overlay?: React.ReactNode;
  /** A gesture to race against pan/zoom — the active tool's own handler. */
  toolGesture?: ReturnType<typeof Gesture.Pan>;
  onLayout?: (size: { width: number; height: number }) => void;
}

export function SketchCanvas({
  doc,
  camera,
  children,
  overlay,
  toolGesture,
  onLayout,
}: SketchCanvasProps): React.ReactElement {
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
    },
    [scene, camera],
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
    });

  // Pan and pinch run together and always win over the tool's single-finger
  // gesture, so navigation is never trapped behind a mode.
  const navigate = Gesture.Simultaneous(pan, pinch);
  const composed = toolGesture
    ? Gesture.Exclusive(navigate, doubleTap, toolGesture)
    : Gesture.Exclusive(navigate, doubleTap);

  return (
    <GestureDetector gesture={composed}>
      <View style={styles.fill} onLayout={handleLayout} collapsable={false}>
        <Canvas style={styles.fill}>
          <Group matrix={matrix}>
            <Silhouette cmds={scene.silhouette} />
            <DrawCmds cmds={scene.body} />
            <DrawCmds cmds={scene.overlay} />
            {children}
          </Group>
          {/* Un-transformed: handles stay 44pt whatever the zoom. */}
          {overlay}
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
