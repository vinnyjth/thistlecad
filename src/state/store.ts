import { create } from 'zustand';
import { parseLibraryDropout } from '../core/bikecadDropouts';
import { defaultParams } from '../core/defaults';
import { defaultDropout, parseDropoutOutline } from '../core/dropouts';
import type { FrameParams } from '../core/types';

const STORAGE_KEY = 'thistlecad:autosave';
const FILE_VERSION = 1;
const MAX_HISTORY = 200;

export interface SaveFile {
  app: 'thistlecad';
  version: number;
  params: FrameParams;
}

interface AppState {
  params: FrameParams;
  past: FrameParams[];
  future: FrameParams[];
  /** Coalescing key of the last committed edit (e.g. a field path while the
   * user drags a slider); consecutive edits with the same key share one undo
   * step. */
  lastEditKey: string | null;
  quickStartOpen: boolean;
  importOpen: boolean;
  view: 'design' | 'miters';
  designView: 'side' | 'rear' | '3d';
  showDimensions: boolean;
  measureTool: 'off' | 'distance' | 'angle';
  measureUnit: 'mm' | 'in';
  /** Persistent user-dropped dimension lines, per 2D view (drawing space) */
  measurements: Record<'side' | 'rear', { a: { x: number; y: number }; b: { x: number; y: number } }[]>;
  /** Persistent angle measurements: a–b–c with the vertex at b */
  angles: Record<
    'side' | 'rear',
    { a: { x: number; y: number }; b: { x: number; y: number }; c: { x: number; y: number } }[]
  >;

  setParams: (updater: (p: FrameParams) => FrameParams, editKey?: string) => void;
  replaceParams: (p: FrameParams) => void; // load/import/preset — single undo step
  commitEdits: () => void; // break coalescing (pointer-up / blur)
  undo: () => void;
  redo: () => void;
  setView: (v: AppState['view']) => void;
  setDesignView: (v: AppState['designView']) => void;
  setMeasureTool: (t: AppState['measureTool']) => void;
  setMeasureUnit: (u: AppState['measureUnit']) => void;
  addMeasurement: (view: 'side' | 'rear', m: AppState['measurements']['side'][number]) => void;
  removeMeasurement: (view: 'side' | 'rear', index: number) => void;
  addAngle: (view: 'side' | 'rear', a: AppState['angles']['side'][number]) => void;
  removeAngle: (view: 'side' | 'rear', index: number) => void;
  clearMeasurements: (view: 'side' | 'rear') => void;
  setShowDimensions: (b: boolean) => void;
  setQuickStartOpen: (b: boolean) => void;
  setImportOpen: (b: boolean) => void;
}

/** Deep-merge loaded params over defaults so old/partial files stay loadable. */
export function mergeParams(loaded: unknown): FrameParams {
  const base = defaultParams();
  if (typeof loaded !== 'object' || loaded === null) return base;
  const merge = <T,>(dst: T, src: unknown): T => {
    if (typeof src !== 'object' || src === null || Array.isArray(src)) {
      return (typeof src === typeof dst && src !== undefined ? (src as T) : dst);
    }
    const out = { ...(dst as Record<string, unknown>) };
    for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
      if (k in out) out[k] = merge(out[k], v);
    }
    return out as T;
  };
  const out = merge(base, loaded);
  // Optional dropout fields aren't in the defaults, so merge() skips them.
  const ld = (loaded as { dropout?: Record<string, unknown> }).dropout;
  if (ld) {
    const outline = parseDropoutOutline(JSON.stringify(ld.customOutline ?? null));
    if (outline) out.dropout.customOutline = outline;
    const library = parseLibraryDropout(ld.library);
    if (library) out.dropout.library = library;
  }
  if (out.dropout.style === 'library' && !out.dropout.library) out.dropout = defaultDropout();
  return out;
}

function loadAutosave(): FrameParams | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const file = JSON.parse(raw) as SaveFile;
    return mergeParams(file.params);
  } catch {
    return null;
  }
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
function autosave(params: FrameParams): void {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    try {
      const file: SaveFile = { app: 'thistlecad', version: FILE_VERSION, params };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(file));
    } catch {
      // storage full/unavailable — autosave is best-effort
    }
  }, 300);
}

const initial = loadAutosave();

export const useStore = create<AppState>((set, get) => ({
  params: initial ?? defaultParams(),
  past: [],
  future: [],
  lastEditKey: null,
  quickStartOpen: initial === null,
  importOpen: false,
  view: 'design',
  designView: 'side',
  showDimensions: true,
  measureTool: 'off',
  measureUnit: 'mm',
  measurements: { side: [], rear: [] },
  angles: { side: [], rear: [] },

  setParams: (updater, editKey) => {
    const { params, past, lastEditKey } = get();
    const next = updater(params);
    if (next === params) return;
    const coalesce = editKey !== undefined && editKey === lastEditKey;
    const newPast = coalesce ? past : [...past, params].slice(-MAX_HISTORY);
    set({
      params: next,
      past: newPast,
      future: [],
      lastEditKey: editKey ?? null,
    });
    autosave(next);
  },

  replaceParams: (p) => {
    const { params, past } = get();
    set({
      params: p,
      past: [...past, params].slice(-MAX_HISTORY),
      future: [],
      lastEditKey: null,
    });
    autosave(p);
  },

  commitEdits: () => set({ lastEditKey: null }),

  undo: () => {
    const { params, past, future } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({
      params: prev,
      past: past.slice(0, -1),
      future: [params, ...future].slice(0, MAX_HISTORY),
      lastEditKey: null,
    });
    autosave(prev);
  },

  redo: () => {
    const { params, past, future } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({
      params: next,
      past: [...past, params].slice(-MAX_HISTORY),
      future: future.slice(1),
      lastEditKey: null,
    });
    autosave(next);
  },

  setView: (view) => set({ view }),
  setDesignView: (designView) => set({ designView }),
  setMeasureTool: (measureTool) => set({ measureTool }),
  setMeasureUnit: (measureUnit) => set({ measureUnit }),
  addMeasurement: (view, m) =>
    set((s) => ({ measurements: { ...s.measurements, [view]: [...s.measurements[view], m] } })),
  removeMeasurement: (view, index) =>
    set((s) => ({
      measurements: {
        ...s.measurements,
        [view]: s.measurements[view].filter((_, i) => i !== index),
      },
    })),
  addAngle: (view, a) =>
    set((s) => ({ angles: { ...s.angles, [view]: [...s.angles[view], a] } })),
  removeAngle: (view, index) =>
    set((s) => ({
      angles: { ...s.angles, [view]: s.angles[view].filter((_, i) => i !== index) },
    })),
  clearMeasurements: (view) =>
    set((s) => ({
      measurements: { ...s.measurements, [view]: [] },
      angles: { ...s.angles, [view]: [] },
    })),
  setShowDimensions: (showDimensions) => set({ showDimensions }),
  setQuickStartOpen: (quickStartOpen) => set({ quickStartOpen }),
  setImportOpen: (importOpen) => set({ importOpen }),
}));

// ---- File save / load ----

export function saveToFile(params: FrameParams): void {
  const file: SaveFile = { app: 'thistlecad', version: FILE_VERSION, params };
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${params.name.replace(/[^\w.-]+/g, '_') || 'frame'}.thistle.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function openFromFile(): Promise<FrameParams | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try {
        const parsed = JSON.parse(await f.text()) as Partial<SaveFile>;
        resolve(mergeParams(parsed.params ?? parsed));
      } catch (err) {
        console.error('Could not read file — expected a ThistleCAD .json save', err);
        resolve(null);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Download helper for binary artifacts (STL). */
export function downloadBlob(data: ArrayBuffer | string, filename: string, type: string): void {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
