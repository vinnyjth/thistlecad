/**
 * On-canvas feedback: the snap indicator, the rubber-band tube being drawn,
 * and the selection handles.
 *
 * Handles are drawn in the WORLD group but sized from the live zoom, so they
 * stay a constant ~44pt target whatever the scale — a handle that shrinks
 * with the drawing is unusable zoomed out and absurd zoomed in.
 */

import React from 'react';
import { Circle, Group, Path, Skia } from '@shopify/react-native-skia';
import type { Sketch } from '../model/doc';
import { levelPoint } from '../model/level';
import type { Vec2 } from '../model/vec2';
import type { OverlayData } from './overlayData';
import { ui } from './theme';

export type OverlayProps = OverlayData & { doc: Sketch };

const draw = (p: Vec2): Vec2 => {
  const l = levelPoint(p, 0);
  return { x: l.x, y: -l.y };
};

export function Overlay({
  doc,
  selection,
  indicator,
  pending,
  k,
}: OverlayProps): React.ReactElement | null {
  // Everything below is in world units, so divide screen sizes by the zoom.
  const s = (px: number): number => px / Math.max(k, 1e-6);

  const rubber = React.useMemo(() => {
    if (pending.length === 0) return null;
    const pts = [...pending];
    if (indicator) pts.push({ x: indicator.x, y: indicator.y });
    if (pts.length < 2) return null;
    const path = Skia.Path.Make();
    path.moveTo(pts[0]!.x, pts[0]!.y);
    for (let i = 1; i < pts.length; i++) path.lineTo(pts[i]!.x, pts[i]!.y);
    return path;
  }, [pending, indicator]);

  const selected = React.useMemo(() => {
    if (selection.kind === 'node') {
      const n = doc.nodes[selection.id];
      return n ? [draw(n.p)] : [];
    }
    if (selection.kind === 'tube') {
      const t = doc.tubes.find((x) => x.id === selection.id);
      return t ? t.path.map((id) => draw(doc.nodes[id]!.p)) : [];
    }
    return [];
  }, [doc, selection]);

  return (
    <Group>
      {rubber && (
        <Path
          path={rubber}
          color={ui.snap}
          style="stroke"
          strokeWidth={s(2)}
          strokeCap="round"
          strokeJoin="round"
          opacity={0.9}
        />
      )}

      {pending.map((p, i) => (
        <Circle key={`pending-${i}`} cx={p.x} cy={p.y} r={s(4)} color={ui.snap} />
      ))}

      {selected.map((p, i) => (
        <Group key={`sel-${i}`}>
          <Circle cx={p.x} cy={p.y} r={s(9)} color={ui.handleRing} />
          <Circle cx={p.x} cy={p.y} r={s(6)} color={ui.handle} />
        </Group>
      ))}

      {indicator && indicator.kind !== null && (
        <Group>
          <Circle
            cx={indicator.x}
            cy={indicator.y}
            r={s(12)}
            color={ui.snap}
            style="stroke"
            strokeWidth={s(1.5)}
          />
          <Circle cx={indicator.x} cy={indicator.y} r={s(3)} color={ui.snap} />
        </Group>
      )}
    </Group>
  );
}
