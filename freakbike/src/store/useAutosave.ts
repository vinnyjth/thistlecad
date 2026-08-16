/**
 * Keep the open sketch on disk.
 *
 * Debounced while editing, and flushed the moment the app goes to the
 * background. That second half is the important one: iOS suspends and then
 * terminates a backgrounded app without warning, so a debounce timer that has
 * not fired yet simply dies, taking the last few edits with it.
 */

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { Sketch } from '../model/doc';
import { autosave, flushAutosave } from './persistence';

export function useAutosave(doc: Sketch, enabled = true): void {
  const latest = useRef(doc);
  latest.current = doc;

  useEffect(() => {
    if (!enabled) return;
    autosave({ ...doc, updatedAt: Date.now() });
  }, [doc, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state !== 'active') flushAutosave();
    });
    return () => {
      // Leaving the editor is also a good moment to be sure it is written.
      flushAutosave();
      sub.remove();
    };
  }, [enabled]);
}
