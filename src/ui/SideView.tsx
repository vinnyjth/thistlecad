import { useCallback, useMemo } from 'react';
import { buildSnapModel, orthoAdjust, snapTo, type SnapResult } from '../core/snap';
import type { FrameParams, FrameSolution, StayPath } from '../core/types';
import { addScaled, sub, type Vec3 } from '../core/vec';
import { useStore } from '../state/store';
import { DropoutGlyph } from './DropoutGlyph';
import { MeasureLayer, useMeasure } from './MeasureLayer';
import { taperedPath, usePanZoom } from './viewUtils';

/** Side view. World: X forward, Y up, mm. Screen: y flipped. */

const X = (p: Vec3): number => p.x;
const Y = (p: Vec3): number => -p.y;

interface Props {
  params: FrameParams;
  solution: FrameSolution;
  showDimensions: boolean;
}

export function SideView({ params, solution: s, showDimensions }: Props) {
  const measuring = useStore((st) => st.measureTool !== 'off');
  const { svgRef, transform, scale, eventToWorld, handlers } = usePanZoom(!measuring);
  const snapModel = useMemo(() => buildSnapModel(s, 'side'), [s]);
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
  const measure = useMeasure('side', eventToWorld, resolvePoint);
  const { points: P, derived: D, tubes: T } = s;
  const c = params.colors;

  const box = useMemo(() => {
    const pad = 70;
    const minX = P.rearAxle.x - D.rearWheelRadius - pad;
    const maxX = P.frontAxle.x + D.frontWheelRadius + pad;
    const topY = Math.max(P.stTop.y, P.htTop.y) + 90;
    const minY = -topY - pad;
    const maxY = -(D.groundY - 60) + pad;
    return { minX, minY, w: maxX - minX, h: maxY - minY };
  }, [P, D]);

  // Square-ended tube outline (side view projection). `grow` expands the
  // shape for the silhouette pass.
  const tubePath = (t: { a: Vec3; b: Vec3; radius: number }, grow = 0) =>
    taperedPath(
      [
        { x: t.a.x, y: -t.a.y },
        { x: t.b.x, y: -t.b.y },
      ],
      [t.radius + grow, t.radius + grow],
    );

  const stayPathD = (sp: StayPath, grow = 0) =>
    taperedPath(
      sp.points.map((q) => ({ x: q.x, y: -q.y })),
      sp.radii.map((r) => r + grow),
    );

  const wheel = (axle: Vec3, radius: number, tireWidth: number, bsd: number) => (
    <g>
      <circle
        cx={X(axle)} cy={Y(axle)} r={radius - tireWidth / 2}
        fill="none" stroke="#26262a" strokeWidth={tireWidth} opacity={0.92}
      />
      <circle cx={X(axle)} cy={Y(axle)} r={bsd / 2 - 3} fill="none" stroke="#8e8e93" strokeWidth={7} />
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={X(axle) + 12 * Math.cos(a)} y1={Y(axle) + 12 * Math.sin(a)}
            x2={X(axle) + (bsd / 2 - 6) * Math.cos(a)} y2={Y(axle) + (bsd / 2 - 6) * Math.sin(a)}
            stroke="#b0b0b5" strokeWidth={1.6}
          />
        );
      })}
      <circle cx={X(axle)} cy={Y(axle)} r={13} fill="#4a4a4f" />
      <circle cx={X(axle)} cy={Y(axle)} r={5} fill="#d8d8dc" />
    </g>
  );

  // Fork: tapered blade sampled along a bezier (wide at crown, slim at the
  // dropout) plus a crown block on the steering axis.
  const fork = useMemo(() => {
    const a = P.crown;
    const b = P.frontAxle;
    const ctrl = { x: a.x + (b.x - a.x) * 0.3, y: a.y + (b.y - a.y) * 0.58 };
    const bladePts: { x: number; y: number }[] = [];
    const bladeRadii: number[] = [];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const mt = 1 - t;
      bladePts.push({
        x: mt * mt * a.x + 2 * mt * t * ctrl.x + t * t * b.x,
        y: -(mt * mt * a.y + 2 * mt * t * ctrl.y + t * t * b.y),
      });
      bladeRadii.push(15 - 8 * t);
    }
    const axisDown = sub(P.crown, P.htBottom); // unit-ish; short vector is fine
    const axisLen = Math.hypot(axisDown.x, axisDown.y) || 1;
    const crownEnd = addScaled(P.crown, { x: axisDown.x / axisLen, y: axisDown.y / axisLen, z: 0 }, 26);
    const crown = taperedPath(
      [
        { x: P.crown.x, y: -P.crown.y },
        { x: crownEnd.x, y: -crownEnd.y },
      ],
      [19, 14.5],
    );
    return { blade: (grow: number) => taperedPath(bladePts, bladeRadii.map((r) => r + grow)), crown };
  }, [P]);

  const dims = showDimensions && (
    <g fontSize={26} fill="#555" stroke="none" fontFamily="ui-monospace, monospace">
      <g stroke="#0a84ff" strokeWidth={1.5} strokeDasharray="8 6" fill="none">
        <line x1={0} y1={0} x2={0} y2={Y(P.htTop)} />
        <line x1={0} y1={Y(P.htTop)} x2={X(P.htTop)} y2={Y(P.htTop)} />
      </g>
      <text x={-14} y={Y(P.htTop) / 2} textAnchor="end" fill="#0a84ff">
        stack {params.stack.toFixed(0)}
      </text>
      <text x={X(P.htTop) / 2} y={Y(P.htTop) - 12} textAnchor="middle" fill="#0a84ff">
        reach {params.reach.toFixed(0)}
      </text>
      <g stroke="#777" strokeWidth={1.5} fill="none">
        <line x1={X(P.rearAxle)} y1={-D.groundY + 40} x2={X(P.frontAxle)} y2={-D.groundY + 40} />
        <line x1={X(P.rearAxle)} y1={Y(P.rearAxle)} x2={X(P.rearAxle)} y2={-D.groundY + 46} strokeDasharray="4 5" />
        <line x1={X(P.frontAxle)} y1={Y(P.frontAxle)} x2={X(P.frontAxle)} y2={-D.groundY + 46} strokeDasharray="4 5" />
      </g>
      <text x={(X(P.rearAxle) + X(P.frontAxle)) / 2} y={-D.groundY + 70} textAnchor="middle">
        wheelbase {D.wheelbase.toFixed(0)}
      </text>
      <text x={X(P.rearAxle) / 2 - 10} y={(Y(P.rearAxle) + 0) / 2 + 46} textAnchor="middle">
        cs {params.chainstayLength.toFixed(0)}
      </text>
      <text x={30} y={Y(P.rearAxle) + 8}>
        drop {params.bbDrop.toFixed(0)}
      </text>
      <text x={X(P.htBottom) + 44} y={Y(P.htBottom) - 30}>
        hta {params.headTubeAngle.toFixed(1)}°
      </text>
      <text x={X(P.stTop) - 20} y={Y(P.stTop) - 44} textAnchor="end">
        sta {params.seatTubeAngle.toFixed(1)}°
      </text>
      <text x={X(P.htTop) + 30} y={Y(P.htTop) + 6}>
        ht {params.headTubeLength.toFixed(0)}
      </text>
    </g>
  );

  return (
    <svg
      ref={svgRef}
      className="canvas"
      viewBox={`${box.minX} ${box.minY} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ background: c.background, touchAction: 'none', cursor: measuring ? 'crosshair' : undefined }}
      {...handlers}
      onClick={measure.onClick}
      onMouseMove={measure.onMouseMove}
    >
      <g transform={transform}>
        <line
          x1={box.minX - 2000} y1={-D.groundY} x2={box.minX + box.w + 2000} y2={-D.groundY}
          stroke="#9a9a9e" strokeWidth={2} strokeDasharray="14 10"
        />
        {wheel(P.rearAxle, D.rearWheelRadius, params.rearWheel.tireWidth, params.rearWheel.bsd)}
        {wheel(P.frontAxle, D.frontWheelRadius, params.frontWheel.tireWidth, params.frontWheel.bsd)}

        {/* fork: silhouette then fill */}
        <g fill="rgba(0,0,0,0.42)">
          <path d={fork.blade(1.4)} />
        </g>
        <path d={fork.blade(0)} fill={c.fork} />
        <path d={fork.crown} fill={c.fork} stroke="rgba(0,0,0,0.42)" strokeWidth={1.4} />
        <circle cx={X(P.frontAxle)} cy={Y(P.frontAxle)} r={11} fill={c.fork} stroke="rgba(0,0,0,0.42)" />

        {/* dropout under the frame */}
        <DropoutGlyph dropout={params.dropout} x={P.rearAxle.x} y={P.rearAxle.y} angle={D.dropoutAngle} />

        {/* Pass 1 — unified dark silhouette (no seams at the joints) */}
        <g fill="rgba(0,0,0,0.42)">
          <path d={stayPathD(s.stays.seatstay, 1.4)} />
          <path d={stayPathD(s.stays.chainstay, 1.4)} />
          <path d={tubePath(T.seatTube, 1.4)} />
          <path d={tubePath(T.downTube, 1.4)} />
          <path d={tubePath(T.topTube, 1.4)} />
          <path d={tubePath(T.headTube, 1.4)} />
          <circle cx={0} cy={0} r={params.bbShell.diameter / 2 + 1.4} />
        </g>
        {/* Pass 2 — color fills, joints merge cleanly */}
        <path d={stayPathD(s.stays.seatstay)} fill={c.seatstay} />
        <path d={stayPathD(s.stays.chainstay)} fill={c.chainstay} />
        <path d={tubePath(T.seatTube)} fill={c.seatTube} />
        <path d={tubePath(T.downTube)} fill={c.downTube} />
        <path d={tubePath(T.topTube)} fill={c.topTube} />
        <path d={tubePath(T.headTube)} fill={c.headTube} />
        <circle cx={0} cy={0} r={params.bbShell.diameter / 2} fill={c.seatTube} />
        <circle cx={0} cy={0} r={params.bbShell.diameter / 2 - 6} fill="#3a3a3e" />

        {dims}

        <MeasureLayer
          viewKey="side"
          scale={scale}
          pendingPts={measure.pendingPts}
          cursor={measure.cursor}
          tool={measure.tool}
        />
      </g>
    </svg>
  );
}
