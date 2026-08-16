/**
 * Canvas host — web.
 *
 * Skia on the web is CanvasKit compiled to wasm, and nothing can be drawn
 * until that ~8MB binary has loaded. WithSkiaWeb does the loading and only
 * then resolves the lazily-imported canvas, so the module is never evaluated
 * against a missing Skia.
 *
 * The wasm is served from public/, put there by `npm run setup:web`. It is a
 * copy of a file inside node_modules, so it is not committed.
 *
 * The import below MUST stay dynamic. It is tempting to import the canvas
 * statically and hand WithSkiaWeb an already-resolved promise — it removes
 * Metro's async chunk, which is inconvenient when packaging a single-file
 * build. It does not work. react-native-skia's web entry initialises its
 * `Skia` export from `global.CanvasKit` at *import* time, so evaluating that
 * module before LoadSkiaWeb has run captures `undefined` permanently, and the
 * canvas dies on first render with "Cannot read properties of undefined
 * (reading 'Matrix')". The laziness is not about code size; it is what
 * sequences the wasm load ahead of the module graph.
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SketchCanvasProps } from './SketchCanvas';
import { ui } from './theme';

function Loading(): React.ReactElement {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={ui.accent} />
      <Text style={styles.text}>Loading the drawing engine…</Text>
    </View>
  );
}

export function CanvasHost(props: SketchCanvasProps): React.ReactElement {
  return (
    <WithSkiaWeb<SketchCanvasProps>
      getComponent={() => import('./SketchCanvas')}
      componentProps={props}
      fallback={<Loading />}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: ui.canvas,
  },
  text: { color: ui.textDim, fontSize: 13 },
});
