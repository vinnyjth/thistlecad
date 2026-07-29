import { useCallback, useState } from 'react';
import type { SnapResult } from '../core/snap';
import { useStore } from '../state/store';

/**
 * Measure overlay for the 2D views. Drawing-space coordinates are mm
 * (y screen-down), so lengths/angles are true regardless of pan/zoom.
 *
 * Distance: click two points → dimension line.
 * Angle (protractor): click arm point, vertex, arm point → arc + degrees.
 * Points snap to ends/midpoints/centerlines/edges. Click a label to delete.
 */

type P = { x: number; y: number };

export function formatLength(mm: number, unit: 'mm' | 'in'): string {
  return unit === 'mm' ? `${mm.toFixed(1)} mm` : `${(mm / 25.4).toFixed(2)}″`;
}

export function angleDeg(a: P, b: P, c: P): number {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const l1 = Math.hypot(v1.x, v1.y);
  const l2 = Math.hypot(v2.x, v2.y);
  if (l1 < 1e-9 || l2 < 1e-9) return 0;
  const cos = Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

const SNAP_LABEL: Record<string, string> = {
  end: 'end',
  mid: 'mid',
  via: 'bend',
  axle: 'axle',
  axis: 'centerline',
  edge: 'edge',
  tire: 'tire',
  ground: 'ground',
  ortho: 'locked',
};

const LOCK_LABEL: Record<string, string> = {
  h: '— horizontal',
  v: '| vertical',
  par: '∥ along line',
  perp: '⊥ square to line',
};

export function useMeasure(
  viewKey: 'side' | 'rear',
  eventToWorld: (e: { clientX: number; clientY: number }) => P,
  resolvePoint?: (p: P, anchor: SnapResult | null, force: boolean) => SnapResult,
) {
  const tool = useStore((s) => s.measureTool);
  const addMeasurement = useStore((s) => s.addMeasurement);
  const addAngle = useStore((s) => s.addAngle);
  // Pending clicks keep their full snap result — the seg (line the point
  // sits on) provides the lock axes for the next point.
  const [pendingPts, setPendingPts] = useState<SnapResult[]>([]);
  const [cursor, setCursor] = useState<SnapResult | null>(null);

  const resolve = useCallback(
    (e: { clientX: number; clientY: number; shiftKey?: boolean }): SnapResult => {
      const p = eventToWorld(e);
      const anchor = pendingPts[pendingPts.length - 1] ?? null;
      return resolvePoint ? resolvePoint(p, anchor, e.shiftKey === true) : { ...p, kind: null };
    },
    [eventToWorld, resolvePoint, pendingPts],
  );

  const onClick = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (tool === 'off') return;
      const s = resolve(e);
      const pts = [...pendingPts, s];
      const needed = tool === 'distance' ? 2 : 3;
      if (pts.length < needed) {
        setPendingPts(pts);
        return;
      }
      const strip = (q: SnapResult): P => ({ x: q.x, y: q.y });
      if (tool === 'distance') {
        if (Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) > 1) {
          addMeasurement(viewKey, { a: strip(pts[0]), b: strip(pts[1]) });
        }
      } else {
        addAngle(viewKey, { a: strip(pts[0]), b: strip(pts[1]), c: strip(pts[2]) });
      }
      setPendingPts([]);
    },
    [tool, pendingPts, resolve, addMeasurement, addAngle, viewKey],
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      if (tool === 'off') {
        if (cursor) setCursor(null);
        return;
      }
      setCursor(resolve(e));
    },
    [tool, cursor, resolve],
  );

  if (tool === 'off' && pendingPts.length > 0) setPendingPts([]);

  return { onClick, onMouseMove, pendingPts, cursor, measuring: tool !== 'off', tool };
}

export function MeasureLayer({
  viewKey,
  scale,
  pendingPts,
  cursor,
  tool,
}: {
  viewKey: 'side' | 'rear';
  /** current zoom, to keep markers readable */
  scale: number;
  pendingPts: P[];
  cursor: SnapResult | null;
  tool: 'off' | 'distance' | 'angle';
}) {
  const measurements = useStore((s) => s.measurements[viewKey]);
  const storedAngles = useStore((s) => s.angles[viewKey]);
  const unit = useStore((s) => s.measureUnit);
  const removeMeasurement = useStore((s) => s.removeMeasurement);
  const removeAngle = useStore((s) => s.removeAngle);
  const k = 1 / Math.max(0.2, scale);

  const labelPill = (
    x: number,
    y: number,
    text: string,
    committed: boolean,
    onDelete: () => void,
    wide = 104,
  ) => (
    <g
      transform={`translate(${x} ${y})`}
      style={{ cursor: committed ? 'pointer' : 'default' }}
      onClick={(e) => {
        if (committed) {
          e.stopPropagation();
          onDelete();
        }
      }}
    >
      <rect
        x={(-wide / 2) * k} y={-14 * k} width={wide * k} height={22 * k} rx={5 * k}
        fill="#fff" stroke={committed ? '#c026d3' : '#c026d388'} strokeWidth={1 * k} opacity={0.94}
      />
      <text
        textAnchor="middle" y={3 * k} fontSize={14 * k}
        fontFamily="ui-monospace, monospace" fill="#86198f"
      >
        {text}
      </text>
    </g>
  );

  const distLine = (a: P, b: P, i: number | null) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const committed = i !== null;
    const color = committed ? '#c026d3' : '#c026d388';
    return (
      <g key={i !== null ? `d${i}` : 'pending-d'}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={2 * k} />
        {[a, b].map((p, j) => (
          <circle key={j} cx={p.x} cy={p.y} r={4 * k} fill={color} />
        ))}
        {labelPill(
          (a.x + b.x) / 2,
          (a.y + b.y) / 2 - 10 * k,
          formatLength(len, unit),
          committed,
          () => i !== null && removeMeasurement(viewKey, i),
        )}
      </g>
    );
  };

  const angleGlyph = (a: P, b: P, c: P, i: number | null) => {
    const committed = i !== null;
    const color = committed ? '#c026d3' : '#c026d388';
    const deg = angleDeg(a, b, c);
    const a1 = Math.atan2(a.y - b.y, a.x - b.x);
    const a2 = Math.atan2(c.y - b.y, c.x - b.x);
    let delta = a2 - a1;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    const r = 46 * k;
    const p1 = { x: b.x + r * Math.cos(a1), y: b.y + r * Math.sin(a1) };
    const p2 = { x: b.x + r * Math.cos(a2), y: b.y + r * Math.sin(a2) };
    const sweep = delta > 0 ? 1 : 0;
    const mid = a1 + delta / 2;
    const lr = 78 * k;
    return (
      <g key={i !== null ? `a${i}` : 'pending-a'}>
        <line x1={b.x} y1={b.y} x2={a.x} y2={a.y} stroke={color} strokeWidth={2 * k} />
        <line x1={b.x} y1={b.y} x2={c.x} y2={c.y} stroke={color} strokeWidth={2 * k} />
        <path
          d={`M ${p1.x} ${p1.y} A ${r} ${r} 0 0 ${sweep} ${p2.x} ${p2.y}`}
          fill="none" stroke={color} strokeWidth={2 * k}
        />
        {[a, b, c].map((p, j) => (
          <circle key={j} cx={p.x} cy={p.y} r={4 * k} fill={color} />
        ))}
        {labelPill(
          b.x + lr * Math.cos(mid),
          b.y + lr * Math.sin(mid),
          `${deg.toFixed(1)}°`,
          committed,
          () => i !== null && removeAngle(viewKey, i),
          72,
        )}
      </g>
    );
  };

  // Live preview from pending clicks + cursor.
  let preview = null;
  if (cursor && tool !== 'off' && pendingPts.length > 0) {
    const cur = { x: cursor.x, y: cursor.y };
    if (tool === 'distance') {
      preview = distLine(pendingPts[0], cur, null);
    } else if (pendingPts.length === 1) {
      preview = distLine(pendingPts[0], cur, null); // first arm forming
    } else {
      preview = angleGlyph(pendingPts[0], pendingPts[1], cur, null);
    }
  }

  // Live snap indicator: ring + what it snapped to; dashed guide when
  // the direction is ortho-locked.
  const anchor = pendingPts[pendingPts.length - 1];
  const indicator = tool !== 'off' && cursor && cursor.kind && (
    <g pointerEvents="none">
      {cursor.kind === 'ortho' && anchor && (
        <line
          x1={anchor.x - (cursor.x - anchor.x) * 0.15}
          y1={anchor.y - (cursor.y - anchor.y) * 0.15}
          x2={cursor.x + (cursor.x - anchor.x) * 0.15}
          y2={cursor.y + (cursor.y - anchor.y) * 0.15}
          stroke="#c026d3" strokeWidth={1 * k} strokeDasharray={`${6 * k} ${5 * k}`} opacity={0.6}
        />
      )}
      <circle
        cx={cursor.x} cy={cursor.y} r={7 * k}
        fill="none" stroke="#c026d3" strokeWidth={2 * k}
      />
      <circle cx={cursor.x} cy={cursor.y} r={1.8 * k} fill="#c026d3" />
      <text
        x={cursor.x + 11 * k} y={cursor.y - 9 * k}
        fontSize={12 * k} fontFamily="ui-monospace, monospace" fill="#86198f"
      >
        {cursor.kind === 'ortho' && cursor.lock
          ? LOCK_LABEL[cursor.lock]
          : SNAP_LABEL[cursor.kind]}
      </text>
    </g>
  );

  return (
    <g>
      {measurements.map((m, i) => distLine(m.a, m.b, i))}
      {storedAngles.map((m, i) => angleGlyph(m.a, m.b, m.c, i))}
      {preview}
      {pendingPts.map((p, j) => (
        <circle key={`p${j}`} cx={p.x} cy={p.y} r={4 * k} fill="#c026d3" />
      ))}
      {indicator}
    </g>
  );
}
