/**
 * Ephemeral editor state.
 *
 * Kept apart from docStore because none of it belongs in undo history: nobody
 * wants to press undo three times because they changed tool.
 */

import { create } from 'zustand';
import type { NodeId, PartId, TubeId } from '../model/doc';

export type Tool = 'select' | 'tube' | 'bend' | 'part' | 'measure';

export type Selection =
  | { kind: 'none' }
  | { kind: 'node'; id: NodeId }
  | { kind: 'tube'; id: TubeId }
  | { kind: 'part'; id: PartId };

export interface UiState {
  tool: Tool;
  selection: Selection;
  /** Sheet detent index: 0 collapsed, 1 half, 2 full. */
  sheet: number;
  showFindings: boolean;
  /** Force angle locking on, for when automatic tolerance is not enough. */
  lockAngles: boolean;
  snapEnabled: boolean;

  setTool: (t: Tool) => void;
  select: (s: Selection) => void;
  clearSelection: () => void;
  setSheet: (i: number) => void;
  toggleFindings: () => void;
  toggleLockAngles: () => void;
  toggleSnap: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  tool: 'select',
  selection: { kind: 'none' },
  sheet: 0,
  showFindings: false,
  lockAngles: false,
  snapEnabled: true,

  setTool: (tool) => set({ tool, selection: { kind: 'none' } }),
  select: (selection) => set({ selection }),
  clearSelection: () => set({ selection: { kind: 'none' } }),
  setSheet: (sheet) => set({ sheet }),
  toggleFindings: () => set((s) => ({ showFindings: !s.showFindings })),
  toggleLockAngles: () => set((s) => ({ lockAngles: !s.lockAngles })),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
}));
