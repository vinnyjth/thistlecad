/**
 * The editing gestures.
 *
 * Snapping runs on the JS thread here, via runOnJS from the gesture's
 * worklet. The pure snap functions carry 'worklet' directives so they CAN be
 * hoisted to the UI thread later, but doing that also means shipping the snap
 * index across the shared-value boundary and keeping the whole path free of
 * JS-thread state — worth doing only once there is a device to measure the
 * difference on. The switch is confined to this file.
 *
 * The Gesture object is built ONCE and never rebuilt. Everything mutable is
 * read through refs at call time. Recreating a gesture whenever the
 * in-progress polyline changed made the recogniser drop taps: laying three
 * points down registered one. Stable identity is not an optimisation here,
 * it is a correctness requirement.
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import type { NodeId, Sketch } from '../model/doc';
import { addNode, addPart, addTube, moveNode, splitTubeAt } from '../model/docOps';
import { hitTest } from '../model/hitTest';
import { levelPoint } from '../model/level';
import { solvePlacements } from '../model/placement';
import { mountCandidates, snapMount } from '../model/mountSnap';
import { buildSnapIndex, headingsAt } from '../model/snapIndex';
import { resolveTouch, snapLabel, type TouchSnapResult } from '../model/snapTouch';
import type { Vec2 } from '../model/vec2';
import { screenToWorld, tolFor } from './camera';
import type { CameraValues } from './useCamera';
import { defaultParams, type PartDef } from '../parts/types';
import type { Selection, Tool } from '../store/uiStore';

export interface ToolDeps {
  doc: Sketch;
  camera: CameraValues;
  tool: Tool;
  selection: Selection;
  snapEnabled: boolean;
  lockAngles: boolean;
  apply: (fn: (d: Sketch) => Sketch, editKey?: string) => void;
  beginEdit: (key: string) => void;
  endEdit: () => void;
  select: (s: Selection) => void;
  /** The part awaiting placement, if the picker has armed one. */
  armedPart: PartDef | null;
  /** Called once a part has been dropped, so the picker can disarm. */
  onPartPlaced: () => void;
}

export interface ToolState {
  /** Live snap indicator, in drawing space. */
  indicator: TouchSnapResult | null;
  /** Text for the HUD chip. Replaces hover feedback, which touch has none of. */
  hud: string;
  /** The polyline being drawn, in drawing space. */
  pending: Vec2[];
  gesture: ReturnType<typeof Gesture.Race>;
  commitPending: () => void;
  cancelPending: () => void;
}

/** Drawing space (Y down) back to world (Y up). */
const toWorld = (p: Vec2): Vec2 => levelPoint({ x: p.x, y: -p.y }, 0);

export function useTools(deps: ToolDeps): ToolState {
  const [indicator, setIndicator] = useState<TouchSnapResult | null>(null);
  const [pending, setPending] = useState<Vec2[]>([]);

  // Everything the gesture handlers read goes through a ref, so the handlers
  // and the Gesture object can stay referentially stable.
  const live = useRef(deps);
  live.current = deps;
  const pendingRef = useRef<Vec2[]>([]);
  const dragging = useRef<NodeId | null>(null);
  const lastSnapKind = useRef<string | null>(null);

  const placements = useMemo(() => solvePlacements(deps.doc), [deps.doc]);
  const index = useMemo(
    () => buildSnapIndex(deps.doc, { placements, includeEdges: deps.tool === 'measure' }),
    [deps.doc, placements, deps.tool],
  );
  const indexRef = useRef(index);
  indexRef.current = index;
  const placementsRef = useRef(placements);
  placementsRef.current = placements;

  const setPendingBoth = useCallback((next: Vec2[]) => {
    pendingRef.current = next;
    setPending(next);
  }, []);

  const buzz = useCallback((kind: string | null) => {
    if (kind === lastSnapKind.current) return;
    lastSnapKind.current = kind;
    // The thing that makes touch snapping feel real rather than approximate.
    if (kind && Platform.OS !== 'web') void Haptics.selectionAsync();
  }, []);

  const cam = useCallback(() => {
    const c = live.current.camera;
    return { tx: c.tx.value, ty: c.ty.value, k: c.k.value };
  }, []);

  const resolve = useCallback(
    (screen: Vec2, anchor?: Vec2, exclude?: Set<string>): TouchSnapResult => {
      const d = live.current;
      const c = cam();
      const idx = exclude
        ? buildSnapIndex(d.doc, { placements: placementsRef.current, exclude })
        : indexRef.current;
      const r = resolveTouch(idx, screenToWorld(c, screen), {
        pxPerMm: c.k,
        enabled: d.snapEnabled,
        lockAngles: d.lockAngles,
        stepDeg: 15,
        ...(anchor ? { anchor, extraAxesDeg: headingsAt(idx, anchor) } : {}),
        ...(d.doc.canvas.showGrid ? { gridMm: d.doc.canvas.gridMm } : {}),
      });
      buzz(r.kind);
      return r;
    },
    [cam, buzz],
  );

  const pick = useCallback(
    (x: number, y: number) => {
      const c = cam();
      return hitTest(live.current.doc, screenToWorld(c, { x, y }), {
        placements: placementsRef.current,
        tol: tolFor(c, 24),
      });
    },
    [cam],
  );

  /**
   * Drop an armed part at a touch, snapping it onto a compatible mount.
   *
   * Falls back to a free-floating placement when nothing compatible is near,
   * rather than refusing the drop — the checks report unmounted parts, and
   * silently ignoring a tap is worse than placing something loose.
   */
  const placePart = useCallback(
    (def: PartDef, x: number, y: number) => {
      const d = live.current;
      const c = cam();
      const world = toWorld(screenToWorld(c, { x, y }));
      const params = defaultParams(def);
      const fit = snapMount(
        def.id,
        params,
        world,
        mountCandidates(d.doc, placementsRef.current),
        tolFor(c, 38),
      );
      d.apply((doc) =>
        addPart(doc, def.id, fit ? fit.p : world, {
          params,
          rotation: fit ? fit.rotationDeg : 0,
          ...(fit ? { bindings: [{ mount: fit.mount.id, to: fit.candidate.target }] } : {}),
        }).sketch,
      );
      d.onPartPlaced();
    },
    [cam],
  );

  /** A clean tap: place a point, insert a bend, or change the selection. */
  const onTap = useCallback(
    (x: number, y: number) => {
      const d = live.current;

      if (d.tool === 'part' && d.armedPart) {
        placePart(d.armedPart, x, y);
        return;
      }

      if (d.tool === 'tube') {
        const prev = pendingRef.current;
        const anchor = prev.length ? prev[prev.length - 1] : undefined;
        const r = resolve({ x, y }, anchor);
        setIndicator(r);
        setPendingBoth([...prev, { x: r.x, y: r.y }]);
        return;
      }

      const hit = pick(x, y);
      if (d.tool === 'bend') {
        if (hit.kind === 'tube') {
          d.apply((doc) => splitTubeAt(doc, hit.id, hit.segment, hit.t).sketch);
        }
        return;
      }
      if (d.tool === 'select') {
        if (hit.kind === 'node') d.select({ kind: 'node', id: hit.id });
        else if (hit.kind === 'tube') d.select({ kind: 'tube', id: hit.id });
        else if (hit.kind === 'part') d.select({ kind: 'part', id: hit.id });
        else d.select({ kind: 'none' });
      }
    },
    [pick, resolve, setPendingBoth, placePart],
  );

  /** A drag that has actually moved: grab a node, in select mode only. */
  const onDown = useCallback(
    (x: number, y: number) => {
      const d = live.current;
      if (d.tool !== 'select') return;
      const hit = pick(x, y);
      if (hit.kind !== 'node') return;
      dragging.current = hit.id;
      d.beginEdit(`drag:node:${hit.id}`);
      d.select({ kind: 'node', id: hit.id });
    },
    [pick],
  );

  const onMove = useCallback(
    (x: number, y: number) => {
      const d = live.current;
      if (d.tool === 'select' && dragging.current) {
        const node = dragging.current;
        // Exclude the dragged node so it cannot snap to itself.
        const r = resolve({ x, y }, undefined, new Set([node]));
        setIndicator(r);
        d.apply((doc) => moveNode(doc, node, toWorld({ x: r.x, y: r.y })), `drag:node:${node}`);
        return;
      }
      if (d.tool === 'tube') {
        const prev = pendingRef.current;
        setIndicator(resolve({ x, y }, prev.length ? prev[prev.length - 1] : undefined));
      }
    },
    [resolve],
  );

  const onUp = useCallback(() => {
    if (dragging.current) {
      dragging.current = null;
      live.current.endEdit();
    }
    lastSnapKind.current = null;
    if (live.current.tool !== 'tube') setIndicator(null);
  }, []);

  const commitPending = useCallback(() => {
    const pts = pendingRef.current;
    setPendingBoth([]);
    setIndicator(null);
    if (pts.length < 2) return;
    live.current.apply((d) => {
      let next = d;
      const ids: NodeId[] = [];
      for (const p of pts) {
        const added = addNode(next, toWorld(p), { radius: 16 });
        next = added.sketch;
        ids.push(added.id);
      }
      return addTube(next, ids).sketch;
    });
  }, [setPendingBoth]);

  const cancelPending = useCallback(() => {
    setPendingBoth([]);
    setIndicator(null);
  }, [setPendingBoth]);

  // Built once. See the note at the top of the file.
  //
  // Tap and Pan are separate recognisers racing each other. Using
  // Pan().onBegin() for placement instead looks like it works — the first tap
  // registers — and then the recogniser stays latched, never finalises, and
  // silently swallows every tap after it. A tap is a tap; a drag is a drag.
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDuration(600)
      .maxDistance(12)
      .onEnd((e, success) => {
        'worklet';
        if (success) runOnJS(onTap)(e.x, e.y);
      });

    const pan = Gesture.Pan()
      .maxPointers(1)
      .minDistance(6)
      .onStart((e) => {
        'worklet';
        runOnJS(onDown)(e.x, e.y);
      })
      .onUpdate((e) => {
        'worklet';
        runOnJS(onMove)(e.x, e.y);
      })
      .onFinalize(() => {
        'worklet';
        runOnJS(onUp)();
      });

    return Gesture.Race(pan, tap);
  }, [onDown, onMove, onUp, onTap]);

  return {
    indicator,
    hud: indicator ? snapLabel(indicator) : '',
    pending,
    gesture,
    commitPending,
    cancelPending,
  };
}
