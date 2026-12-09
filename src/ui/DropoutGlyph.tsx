import { dropoutShape, plateRegions, polyPath } from '../core/dropoutShapes';
import type { DropoutParams } from '../core/types';

/** Side-view dropout rendering from the shared polygon shapes. */
export function DropoutGlyph({
  dropout,
  x,
  y,
  angle = 0,
  color = '#4a4b52',
}: {
  dropout: DropoutParams;
  /** axle position, world coords (y up) */
  x: number;
  y: number;
  /** rotation about the axle, degrees CCW (world, y up) */
  angle?: number;
  color?: string;
}) {
  const shape = dropoutShape(dropout);
  const d = plateRegions(shape)
    .map((r) => polyPath(r.outer) + r.holes.map((h) => polyPath(h)).join(' '))
    .join(' ');
  const isLibrary = dropout.style === 'library';
  const detail = isLibrary ? dropout.library?.detail : undefined;
  const bosses = shape.bosses.map((b, i) => (
    <path key={i} d={polyPath(b)} fill={color} stroke="rgba(0,0,0,0.4)" strokeWidth={1} />
  ));
  return (
    <g transform={`translate(${x} ${-y}) rotate(${-angle})`}>
      {!isLibrary && bosses}
      <path d={d} fill={color} fillRule="evenodd" stroke="rgba(0,0,0,0.4)" strokeWidth={1} />
      {/* library bolts sit on top of the plate; parametric bosses behind it */}
      {isLibrary && bosses}
      {detail && (
        <path
          d={detail}
          transform="scale(1 -1)"
          fill="none"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth={0.6}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </g>
  );
}
