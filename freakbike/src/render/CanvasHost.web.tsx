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
