import { useCallback, useEffect, useRef, useState } from 'react';

/** Pan/zoom for an SVG with a fixed viewBox: x' = tx + k·x (viewBox units).
 * `panEnabled: false` frees pointer-down for other tools (e.g. measuring). */
export function usePanZoom(panEnabled = true) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ tx: 0, ty: 0, k: 1 });
  const drag = useRef<{ wx: number; wy: number } | null>(null);
  const panRef = useRef(panEnabled);
  panRef.current = panEnabled;

  const toViewBox = useCallback((e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }, []);

  // Trackpad-native gestures (Figma-style): pinch → zoom (arrives as a
  // ctrl-modified wheel event), ⌘/ctrl+wheel → zoom, plain two-finger
  // scroll → pan. Attached natively (non-passive) so preventDefault stops
  // browser page-zoom and back-swipe navigation.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const lineScale = e.deltaMode === 1 ? 16 : 1;
      const dx = e.deltaX * lineScale;
      const dy = e.deltaY * lineScale;

      if (e.ctrlKey || e.metaKey) {
        // Zoom about the cursor. Pinch deltas are small and rapid; discrete
        // wheel notches are large — scale sensitivity accordingly.
        const sensitivity = Math.abs(dy) > 40 ? 0.002 : 0.012;
        const factor = Math.exp(-dy * sensitivity);
        const w = toViewBox(e);
        setView((v) => {
          const k = Math.min(10, Math.max(0.15, v.k * factor));
          return { k, tx: w.x - (k / v.k) * (w.x - v.tx), ty: w.y - (k / v.k) * (w.y - v.ty) };
        });
      } else {
        // Two-finger scroll pans; convert CSS-pixel deltas to viewBox units.
        const m = svg.getScreenCTM()?.inverse();
        if (!m) return;
        const p0 = new DOMPoint(0, 0).matrixTransform(m);
        const p1 = new DOMPoint(dx, dy).matrixTransform(m);
        setView((v) => ({ ...v, tx: v.tx - (p1.x - p0.x), ty: v.ty - (p1.y - p0.y) }));
      }
    };
    svg.addEventListener('wheel', onWheelNative, { passive: false });
    return () => svg.removeEventListener('wheel', onWheelNative);
  }, [toViewBox]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!panRef.current) return;
      const w = toViewBox(e);
      drag.current = { wx: w.x, wy: w.y };
      svgRef.current?.setPointerCapture(e.pointerId);
    },
    [toViewBox],
  );
  const onPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!drag.current) return;
      const w = toViewBox(e);
      const d = drag.current;
      setView((v) => ({ ...v, tx: v.tx + w.x - d.wx, ty: v.ty + w.y - d.wy }));
      drag.current = { wx: w.x, wy: w.y };
    },
    [toViewBox],
  );
  const onPointerUp = useCallback(() => {
    drag.current = null;
  }, []);
  const onDoubleClick = useCallback(() => setView({ tx: 0, ty: 0, k: 1 }), []);

  /** Pointer event → drawing-space coordinates (inside the pan/zoom group). */
  const eventToWorld = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const vb = toViewBox(e);
      return { x: (vb.x - view.tx) / view.k, y: (vb.y - view.ty) / view.k };
    },
    [toViewBox, view],
  );

  return {
    svgRef,
    transform: `translate(${view.tx} ${view.ty}) scale(${view.k})`,
    scale: view.k,
    eventToWorld,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onDoubleClick },
  };
}

/** Closed outline path for a tapered polyline: 2D points + per-point radii. */
export function taperedPath(pts: { x: number; y: number }[], radii: number[]): string {
  const n = pts.length;
  if (n < 2) return '';
  // Per-vertex normal: perpendicular to the averaged adjacent directions.
  const normals: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    normals.push({ x: -dy / l, y: dx / l });
  }
  const up = pts.map((p, i) => `${p.x + normals[i].x * radii[i]},${p.y + normals[i].y * radii[i]}`);
  const dn = pts
    .map((p, i) => `${p.x - normals[i].x * radii[i]},${p.y - normals[i].y * radii[i]}`)
    .reverse();
  return `M ${up.join(' L ')} L ${dn.join(' L ')} Z`;
}

/** Severity class for a clearance value (framebuilder rules of thumb). */
export function clearanceClass(mm: number): 'ok' | 'tight' | 'bad' {
  if (mm < 3) return 'bad';
  if (mm < 6) return 'tight';
  return 'ok';
}

export const fmt = (v: number, d = 1): string => v.toFixed(d);
