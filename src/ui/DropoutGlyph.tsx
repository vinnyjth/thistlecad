import { dropoutShape, polyPath } from '../core/dropoutShapes';
import type { DropoutParams } from '../core/types';

/** Side-view dropout rendering from the shared polygon shapes. */
export function DropoutGlyph({
  dropout,
  x,
  y,
  color = '#4a4b52',
}: {
  dropout: DropoutParams;
  /** axle position, world coords (y up) */
  x: number;
  y: number;
  color?: string;
}) {
  const shape = dropoutShape(dropout);
  const d = polyPath(shape.body) + shape.holes.map((h) => polyPath(h)).join(' ');
  return (
    <g transform={`translate(${x} ${-y})`}>
      {shape.bosses.map((b, i) => (
        <path key={i} d={polyPath(b)} fill={color} stroke="rgba(0,0,0,0.4)" strokeWidth={1} />
      ))}
      <path d={d} fill={color} fillRule="evenodd" stroke="rgba(0,0,0,0.4)" strokeWidth={1} />
    </g>
  );
}
