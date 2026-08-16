/**
 * The live camera, as Reanimated shared values.
 *
 * Split out from camera.ts so that the maths stays importable by the pure
 * unit tests. camera.ts must not pull in react-native-reanimated: vitest
 * cannot resolve it, and the whole point of the src/model + maths layers is
 * that they run at full speed on a machine with no phone attached.
 *
 * It is also split out from SketchCanvas.tsx, because on the web Skia is
 * CanvasKit-wasm and the `Skia` binding does not exist until LoadSkiaWeb has
 * run. A screen that imported this hook from the canvas module would evaluate
 * that module eagerly and capture an undefined Skia, surfacing much later as
 * "Cannot read properties of undefined (reading 'Matrix')".
 */

import { useSharedValue, type SharedValue } from 'react-native-reanimated';

export interface CameraValues {
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  k: SharedValue<number>;
}

export function useCamera(): CameraValues {
  return {
    tx: useSharedValue(0),
    ty: useSharedValue(0),
    k: useSharedValue(0.25),
  };
}
