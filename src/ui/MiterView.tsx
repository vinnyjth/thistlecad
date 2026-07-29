import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { copeJoint, type Cope } from '../core/miter';
import { jointAngle } from '../core/solve';
import { miteredTubeStl, saddleGuideStl } from '../core/stl';
import type { FrameParams, FrameSolution, MiterJoint } from '../core/types';
import { downloadBlob } from '../state/store';

const LEAD = 15; // mm between the datum edge and the shortest point of the cut

function templatePath(cope: Cope, xOff = 0, yOff = 0): string {
  const r = cope.radius;
  return cope.samples
    .map((smp, i) => {
      const x = xOff + (smp.phi + Math.PI) * r;
      const y = yOff + LEAD + (smp.s - cope.sMin);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(3)} ${y.toFixed(3)}`;
    })
    .join(' ');
}

/** A full-size (1:1 mm) printable template sheet for one joint. */
function TemplateSheet({
  joint,
  frameName,
}: {
  joint: MiterJoint;
  frameName: string;
}) {
  const cope = copeJoint(joint);
  const c = cope.circumference;
  const h = LEAD + cope.depth;
  const margin = 14;
  const width = c + margin * 2;
  const height = h + margin * 2 + 26;
  const angle = jointAngle(joint);

  const quarters = [-180, -90, 0, 90, 180];

  return (
    <div className="print-sheet">
      <svg
        width={`${width}mm`}
        height={`${height}mm`}
        viewBox={`0 0 ${width} ${height}`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <g transform={`translate(${margin} ${margin + 18})`}>
          <text x={0} y={-10} fontSize={4.5} fontFamily="ui-monospace, monospace">
            {frameName} — {joint.label} · tube Ø{(joint.tube.radius * 2).toFixed(1)} ×{' '}
            {joint.wallThickness.toFixed(1)} wall → target Ø{(joint.target.radius * 2).toFixed(1)} ·
            joint {angle.toFixed(1)}° · wrap printed side out, datum edge square to tube
          </text>
          {/* calibration bar */}
          <g stroke="#000" strokeWidth={0.3}>
            <line x1={0} y1={-6} x2={100} y2={-6} />
            <line x1={0} y1={-8} x2={0} y2={-4} />
            <line x1={100} y1={-8} x2={100} y2={-4} />
          </g>
          <text x={104} y={-4.5} fontSize={3.5} fontFamily="ui-monospace, monospace">
            = 100 mm (verify scale)
          </text>

          {/* datum edge */}
          <line x1={0} y1={0} x2={c} y2={0} stroke="#000" strokeWidth={0.5} />
          <text x={2} y={4} fontSize={3.5} fontFamily="ui-monospace, monospace" fill="#333">
            datum — align square around tube
          </text>

          {/* quarter guides */}
          {quarters.map((q) => {
            const x = ((q + 180) / 360) * c;
            return (
              <g key={q}>
                <line x1={x} y1={0} x2={x} y2={h} stroke="#888" strokeWidth={0.25} strokeDasharray="2 2" />
                <text x={x + 1} y={h + 4} fontSize={3.2} fontFamily="ui-monospace, monospace" fill="#555">
                  {q === 0 ? '0° (frame plane)' : `${q}°`}
                </text>
              </g>
            );
          })}

          {/* cut curve */}
          <path d={templatePath(cope)} fill="none" stroke="#000" strokeWidth={0.5} />
          {/* border for cutting out the template */}
          <rect x={0} y={0} width={c} height={h} fill="none" stroke="#bbb" strokeWidth={0.2} />
        </g>
      </svg>
    </div>
  );
}

function JointCard({
  joint,
  frameName,
  onPrint,
}: {
  joint: MiterJoint;
  frameName: string;
  onPrint: () => void;
}) {
  const cope = copeJoint(joint, 128);
  const angle = jointAngle(joint);
  const c = cope.circumference;
  const h = LEAD + cope.depth;

  const slug = (s: string) => s.replace(/[^\w.-]+/g, '_');
  const base = `${slug(frameName)}_${joint.id}`;

  return (
    <div className="joint-card">
      <div className="joint-head">
        <strong>{joint.label}</strong>
        <span className="joint-meta">
          Ø{(joint.tube.radius * 2).toFixed(1)} → Ø{(joint.target.radius * 2).toFixed(1)} ·{' '}
          {angle.toFixed(1)}° · depth {cope.depth.toFixed(1)} mm
        </span>
        {cope.anyMiss && (
          <span className="warn" title="The tube is wider than its target at this joint — the cope wraps past the target; check the fit.">
            ⚠ overhang
          </span>
        )}
      </div>
      <svg className="joint-preview" viewBox={`-2 -2 ${c + 4} ${h + 8}`}>
        <line x1={0} y1={0} x2={c} y2={0} stroke="#333" strokeWidth={0.6} />
        <path d={templatePath(cope)} fill="none" stroke="#c8472b" strokeWidth={0.8} />
        <rect x={0} y={0} width={c} height={h} fill="none" stroke="#ccc" strokeWidth={0.3} />
      </svg>
      <div className="joint-actions">
        <button onClick={onPrint}>Print 1:1</button>
        <button
          onClick={() => downloadBlob(miteredTubeStl(joint), `${base}_mitered_tube.stl`, 'model/stl')}
        >
          STL: tube end
        </button>
        <button
          onClick={() => downloadBlob(saddleGuideStl(joint), `${base}_saddle_guide.stl`, 'model/stl')}
        >
          STL: saddle guide
        </button>
      </div>
    </div>
  );
}

export function MiterView({
  params,
  solution,
}: {
  params: FrameParams;
  solution: FrameSolution;
}) {
  const [printIds, setPrintIds] = useState<string[] | null>(null);

  useEffect(() => {
    if (!printIds) return;
    const clear = () => setPrintIds(null);
    window.addEventListener('afterprint', clear);
    // Let the sheets render before opening the dialog.
    const t = setTimeout(() => window.print(), 60);
    return () => {
      window.removeEventListener('afterprint', clear);
      clearTimeout(t);
    };
  }, [printIds]);

  const joints = solution.joints;

  return (
    <div className="miter-view">
      <div className="miter-toolbar">
        <p className="hint">
          Paper templates print at exactly 1:1 — set the print dialog to 100% / “actual size” and
          check the 100&nbsp;mm bar. STL saddle guides slip over the tube and follow the cut curve.
        </p>
        <button onClick={() => setPrintIds(joints.map((j) => j.id))}>Print all templates</button>
      </div>
      <div className="joint-grid">
        {joints.map((j) => (
          <JointCard
            key={j.id}
            joint={j}
            frameName={params.name}
            onPrint={() => setPrintIds([j.id])}
          />
        ))}
      </div>
      {printIds &&
        // Portal to <body>: print CSS hides .app and shows only these sheets.
        createPortal(
          <div className="print-sheets">
            {joints
              .filter((j) => printIds.includes(j.id))
              .map((j) => (
                <TemplateSheet key={j.id} joint={j} frameName={params.name} />
              ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
