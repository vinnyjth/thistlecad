import { useCallback, useMemo } from 'react';
import { buildSnapModel, orthoAdjust, snapTo, type SnapResult } from '../core/snap';
import type { FrameParams, FrameSolution, StayPath } from '../core/types';
import { useStore } from '../state/store';
import { MeasureLayer, useMeasure } from './MeasureLayer';
import { clearanceClass, fmt, taperedPath, usePanZoom } from './viewUtils';

/**
 * Rear view (looking at the back of the bike): screen x = world Z
 * (drive side on the right), screen y = −world Y. Shows the seatstay ↔ tire
 * and seat tube ↔ tire clearances.
 */
export function RearView({ params, solution: s }: { params: FrameParams; solution: FrameSolution }) {
  const measuring = useStore((st) => st.measureTool !== 'off');
  const { svgRef, transform, scale, eventToWorld, handlers } = usePanZoom(!measuring);
  const snapModel = useMemo(() => buildSnapModel(s, 'rear'), [s]);
  const resolvePoint = useCallback(
    (p: { x: number; y: number }, anchor: SnapResult | null, force: boolean): SnapResult => {
      const kEff = Math.max(0.2, scale);
      const r = snapTo(snapModel, p, 16 / kEff);
      if (!anchor) return r;
      return orthoAdjust(r, anchor, {
        force,
        rawDist: Math.hypot(r.x - p.x, r.y - p.y),
        closeTol: 9 / kEff,
      });
    },
    [snapModel, scale],
  );
  const measure = useMeasure('rear', eventToWorld, resolvePoint);
  const { points: P, derived: D } = s;
  const c = params.colors;

  const box = useMemo(() => {
    const pad = 60;
    const halfZ = Math.max(params.rearSpacing / 2 + 40, 120) + pad;
    const top = P.stTop.y + 60;
    return { minX: -halfZ, minY: -top - pad, w: halfZ * 2, h: top - D.groundY + pad * 2 };
  }, [P, D, params.rearSpacing]);

  const stayPathD = (sp: StayPath, side: number, grow = 0) =>
    taperedPath(
      sp.points.map((q) => ({ x: q.z * side, y: -q.y })),
      sp.radii.map((r) => r + grow),
    );
  const stayBoth = (sp: StayPath, color: string) =>
    [1, -1].map((side) => <path key={side} d={stayPathD(sp, side)} fill={color} />);
  const staySilhouette = (sp: StayPath) =>
    [1, -1].map((side) => <path key={side} d={stayPathD(sp, side, 1.4)} fill="rgba(0,0,0,0.42)" />);

  const tireHalf = params.rearWheel.tireWidth / 2;
  const tireTop = P.rearAxle.y + D.rearWheelRadius;
  const rimHalf = Math.min(tireHalf - 2, 12);

  // Seatstay clearance callout at the computed pinch point (drive side).
  const ssAt = s.clearances.tireToSeatstayAt;
  const ssVal = s.clearances.tireToSeatstay;
  const ssLocalR = nearestRadius(s.stays.seatstay, ssAt);

  // Seat tube clearance callout, drawn on the centerline above the tire.
  const stVal = s.clearances.tireToSeatTube;

  return (
    <svg
      ref={svgRef}
      className="canvas"
      style={{ background: c.background, touchAction: 'none', cursor: measuring ? 'crosshair' : undefined }}
      viewBox={`${box.minX} ${box.minY} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
      {...handlers}
      onClick={measure.onClick}
      onMouseMove={measure.onMouseMove}
    >
      <g transform={transform}>
        {/* ground */}
        <line
          x1={box.minX} y1={-D.groundY} x2={box.minX + box.w} y2={-D.groundY}
          stroke="#9a9a9e" strokeWidth={2} strokeDasharray="14 10"
        />

        {/* rear tire (rounded slab) + rim */}
        <rect
          x={-tireHalf} y={-tireTop}
          width={params.rearWheel.tireWidth} height={D.rearWheelRadius * 2}
          rx={tireHalf}
          fill="#26262a" opacity={0.92}
        />
        <rect
          x={-rimHalf} y={-(P.rearAxle.y + params.rearWheel.bsd / 2)}
          width={rimHalf * 2} height={params.rearWheel.bsd}
          fill="#8e8e93" opacity={0.6} rx={4}
        />

        {/* axle across the dropouts */}
        <rect
          x={-params.rearSpacing / 2 - 8} y={-P.rearAxle.y - 4}
          width={params.rearSpacing + 16} height={8}
          fill="#4a4a4f" rx={3}
        />
        {[1, -1].map((side) => (
          <rect
            key={side}
            x={side * (params.rearSpacing / 2) - 5}
            y={-P.rearAxle.y - 16}
            width={10} height={32}
            fill="#4a4b52" rx={3}
          />
        ))}

        {staySilhouette(s.stays.chainstay)}
        {staySilhouette(s.stays.seatstay)}
        {stayBoth(s.stays.chainstay, c.chainstay)}
        {stayBoth(s.stays.seatstay, c.seatstay)}

        {/* BB shell + seat tube on the centerline */}
        <rect
          x={-params.bbShell.width / 2} y={-params.bbShell.diameter / 2}
          width={params.bbShell.width} height={params.bbShell.diameter}
          fill={c.seatTube} stroke="rgba(0,0,0,0.4)" strokeWidth={1} rx={4}
        />
        <path
          d={taperedPath(
            [
              { x: 0, y: 0 },
              { x: 0, y: -P.stTop.y },
            ],
            [params.seatTube.diameter / 2, params.seatTube.diameter / 2],
          )}
          fill={c.seatTube}
          stroke="rgba(0,0,0,0.4)"
          strokeWidth={1.4}
        />

        {/* seatstay clearance callout */}
        <g fontFamily="ui-monospace, monospace" fontSize={14}>
          <line
            x1={tireHalf} y1={-ssAt.y} x2={ssAt.z - ssLocalR} y2={-ssAt.y}
            stroke={calloutColor(ssVal)} strokeWidth={2}
          />
          <text x={ssAt.z + 8} y={-ssAt.y - 8} fill={calloutColor(ssVal)}>
            ss↔tire {fmt(ssVal)}
          </text>
          {/* seat tube ↔ tire, shown near the tire top on the centerline */}
          <text x={-box.w / 2 + 30} y={-tireTop - 14} fill={calloutColor(stVal)}>
            st↔tire {fmt(stVal)}
          </text>
        </g>

        <text
          x={box.minX + 30} y={box.minY + 34}
          fontFamily="ui-monospace, monospace" fontSize={20} fill="#777"
        >
          rear view · drive side right
        </text>

        <MeasureLayer
          viewKey="rear"
          scale={scale}
          pendingPts={measure.pendingPts}
          cursor={measure.cursor}
          tool={measure.tool}
        />
      </g>
    </svg>
  );
}

function nearestRadius(stay: StayPath, p: { x: number; y: number; z: number }): number {
  let best = stay.radii[0];
  let bestD = Infinity;
  for (let i = 0; i < stay.points.length; i++) {
    const q = stay.points[i];
    const d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = stay.radii[i];
    }
  }
  return best;
}

function calloutColor(mm: number): string {
  const cls = clearanceClass(mm);
  return cls === 'ok' ? '#1a7f37' : cls === 'tight' ? '#b58500' : '#c62828';
}
