/**
 * The document store, with undo/redo.
 *
 * The history model is ported from ThistleCAD's src/state/store.ts: full
 * snapshots in `past`/`future`, plus the `lastEditKey` coalescing trick that
 * collapses consecutive edits sharing a key into one undo step. That maps
 * exactly onto a drag — key it 'drag:node:<id>' and the whole gesture, however
 * many frames it spans, is a single undo.
 *
 * Snapshots are cheap only because docOps shares structure. If an operation
 * ever deep-clones, this array turns into tens of megabytes; docOps.test.ts
 * asserts against that directly.
 */

import { create } from 'zustand';
import { applyWelds } from '../model/weld';
import { emptySketch, type Sketch } from '../model/doc';

const MAX_HISTORY = 120;

export interface DocState {
  doc: Sketch;
  past: Sketch[];
  future: Sketch[];
  lastEditKey: string | null;
  dirty: boolean;

  /** Apply an edit. Pass an editKey to coalesce with the previous one. */
  apply: (fn: (d: Sketch) => Sketch, editKey?: string) => void;
  /** Load or replace wholesale — always its own undo step. */
  replace: (d: Sketch) => void;
  /**
   * Start a gesture. Clears the coalescing key so the gesture's FIRST edit
   * always opens a new undo step and later ones merge into it. Setting the
   * key here instead would make that first edit merge with whatever came
   * before, and undo would jump back past the start of the drag.
   */
  beginEdit: (key: string) => void;
  /** End a gesture, so the next edit starts a fresh step. */
  endEdit: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  markClean: () => void;
}

export const useDocStore = create<DocState>((set, get) => ({
  doc: emptySketch('scratch'),
  past: [],
  future: [],
  lastEditKey: null,
  dirty: false,

  apply: (fn, editKey) => {
    const { doc, past, lastEditKey } = get();
    // Welds are re-solved on every edit: dragging one node of a joint has to
    // take the whole joint with it, or the frame quietly comes apart.
    const next = applyWelds(fn(doc));
    if (next === doc) return;
    const coalesce = editKey !== undefined && editKey === lastEditKey;
    set({
      doc: { ...next, updatedAt: next.updatedAt },
      past: coalesce ? past : [...past, doc].slice(-MAX_HISTORY),
      future: [],
      lastEditKey: editKey ?? null,
      dirty: true,
    });
  },

  replace: (d) => {
    const { doc, past } = get();
    set({
      doc: applyWelds(d),
      past: [...past, doc].slice(-MAX_HISTORY),
      future: [],
      lastEditKey: null,
      dirty: true,
    });
  },

  beginEdit: (_key) => set({ lastEditKey: null }),
  endEdit: () => set({ lastEditKey: null }),

  undo: () => {
    const { doc, past, future } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    set({
      doc: prev,
      past: past.slice(0, -1),
      future: [doc, ...future].slice(0, MAX_HISTORY),
      lastEditKey: null,
      dirty: true,
    });
  },

  redo: () => {
    const { doc, past, future } = get();
    const next = future[0];
    if (!next) return;
    set({
      doc: next,
      past: [...past, doc].slice(-MAX_HISTORY),
      future: future.slice(1),
      lastEditKey: null,
      dirty: true,
    });
  },

  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  markClean: () => set({ dirty: false }),
}));
