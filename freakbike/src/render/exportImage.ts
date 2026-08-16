/**
 * PNG export, straight off the live canvas.
 *
 * Snapshotting the canvas rather than re-rendering means what gets shared is
 * exactly what was on screen, including the current framing.
 */

import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
// TYPE-ONLY, and it must stay that way. A value import here would pull Skia
// into the editor screen's module graph and evaluate it before LoadSkiaWeb
// has run on the web, which surfaces as "Cannot read properties of undefined
// (reading 'Matrix')" the moment the canvas mounts. encodeToBase64 defaults
// to PNG, so the ImageFormat enum is not needed at runtime.
import type { CanvasRef } from '@shopify/react-native-skia';
import type { Sketch } from '../model/doc';
import { fileNameFor } from '../model/serialize';

export type { CanvasRef };

const exportDir = (): Directory => {
  const d = new Directory(Paths.cache, 'freakbike-export');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

/**
 * Snapshot the canvas to a PNG in the cache directory and return its uri.
 *
 * The cache is right: the file exists only to hand to the share sheet, and
 * the OS may reclaim it afterwards.
 */
export async function snapshotPng(
  ref: CanvasRef | null | undefined,
  sketch: Sketch,
): Promise<string | null> {
  if (!ref) return null;
  const image = await ref.makeImageSnapshotAsync();
  if (!image) return null;
  const base64 = image.encodeToBase64();
  const file = new File(exportDir(), fileNameFor(sketch, 'png'));
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: 'base64' });
  return file.uri;
}

/** Snapshot and hand the result to the iOS share sheet. */
export async function shareImage(
  ref: CanvasRef | null | undefined,
  sketch: Sketch,
): Promise<boolean> {
  const uri = await snapshotPng(ref, sketch);
  if (!uri) return false;
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, {
    mimeType: 'image/png',
    dialogTitle: sketch.name,
    UTI: 'public.png',
  });
  return true;
}

/** Share the document itself, for handing a design to someone else. */
export async function shareDocument(sketch: Sketch, json: string): Promise<boolean> {
  const file = new File(exportDir(), fileNameFor(sketch, 'freakbike.json'));
  if (file.exists) file.delete();
  file.create();
  file.write(json);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: sketch.name,
  });
  return true;
}
