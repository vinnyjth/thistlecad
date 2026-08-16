/**
 * Saving sketches, on top of a platform-split key/value store.
 *
 * All the interesting logic — what a save file looks like and how tolerantly
 * it is read back — lives in model/serialize.ts and is unit-tested there.
 * This module is only the plumbing plus the autosave timer.
 */

import { readAllDocs, readDoc, removeDoc, writeDoc } from './fileStore';
import { deserialize, galleryEntry, serialize, type GalleryEntry } from '../model/serialize';
import type { Sketch } from '../model/doc';

export function saveSketch(sketch: Sketch): void {
  writeDoc(sketch.id, serialize(sketch));
}

export function loadSketch(id: string): Sketch | null {
  const text = readDoc(id);
  return text === null ? null : deserialize(text, id);
}

export function deleteSketch(id: string): void {
  removeDoc(id);
}

export function listSketches(): GalleryEntry[] {
  return readAllDocs()
    .map((d) => galleryEntry(deserialize(d.text, d.id)))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// ---- Autosave -------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | undefined;
let queued: Sketch | null = null;

/** Debounced save. Call freely; it coalesces. */
export function autosave(sketch: Sketch, delayMs = 500): void {
  queued = sketch;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushAutosave, delayMs);
}

/**
 * Write any pending autosave immediately.
 *
 * Wired to AppState -> background. Without it, backgrounding the app inside
 * the debounce window loses the last edits, and on iOS that window is
 * frequently the last thing that happens before the process is killed.
 */
export function flushAutosave(): void {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  const s = queued;
  queued = null;
  if (!s) return;
  try {
    saveSketch(s);
  } catch {
    // Autosave is best-effort; a full disk must not take the editor down.
  }
}

export const hasPendingAutosave = (): boolean => queued !== null;
