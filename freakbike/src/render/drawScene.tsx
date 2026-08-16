/**
 * DrawCmd[] -> Skia elements.
 *
 * Deliberately dumb: all the geometry decisions were made in scene.ts, which
 * is pure and testable. This file only knows how to paint.
 */

import React, { useMemo } from 'react';
import { Circle, Group, Line, Paint, Path, Skia, vec } from '@shopify/react-native-skia';
import type { DrawCmd } from '../model/scene';

/**
 * Pre-parse path strings into SkPath objects.
 *
 * `<Path path>` accepts a raw string, but it re-parses on every render. A
 * drag re-renders continuously, so parsing sixty tube outlines per frame is
 * exactly the kind of avoidable cost that shows up as jank on a phone.
 */
function useParsed(cmds: DrawCmd[]): (ReturnType<typeof Skia.Path.MakeFromSVGString> | null)[] {
  return useMemo(
    () => cmds.map((c) => (c.t === 'path' || c.t === 'stroke' ? Skia.Path.MakeFromSVGString(c.d) : null)),
    [cmds],
  );
}

export function DrawCmds({ cmds }: { cmds: DrawCmd[] }): React.ReactElement {
  const parsed = useParsed(cmds);
  return (
    <>
      {cmds.map((c, i) => {
        switch (c.t) {
          case 'path': {
            const p = parsed[i];
            if (!p) return null;
            return <Path key={i} path={p} color={c.fill} style="fill" opacity={c.opacity ?? 1} />;
          }
          case 'stroke': {
            const p = parsed[i];
            if (!p) return null;
            return (
              <Path
                key={i}
                path={p}
                color={c.color}
                style="stroke"
                strokeWidth={c.width}
                strokeJoin="round"
                strokeCap={c.cap ?? 'butt'}
              />
            );
          }
          case 'circle':
            return <Circle key={i} cx={c.cx} cy={c.cy} r={c.r} color={c.fill} />;
          case 'ring':
            return (
              <Circle key={i} cx={c.cx} cy={c.cy} r={c.r} color={c.color} style="stroke" strokeWidth={c.width} />
            );
          case 'line':
            return (
              <Line
                key={i}
                p1={vec(c.x1, c.y1)}
                p2={vec(c.x2, c.y2)}
                color={c.color}
                style="stroke"
                strokeWidth={c.width}
                strokeCap={c.cap ?? 'butt'}
              />
            );
        }
      })}
    </>
  );
}

/**
 * The outline pass.
 *
 * Every shape grown by ~1.4mm, filled opaque, composited offscreen by
 * `layer`, and only then faded as a whole. The sibling web app draws the
 * grown shapes as translucent siblings instead, so their alpha compounds
 * wherever two tubes overlap and every joint comes out darker than the
 * outline around it. saveLayer flattens the union first, which is the actual
 * fix rather than a tuning of the opacity.
 */
export function Silhouette({
  cmds,
  opacity = 0.42,
}: {
  cmds: DrawCmd[];
  opacity?: number;
}): React.ReactElement | null {
  if (cmds.length === 0) return null;
  return (
    <Group layer={<Paint opacity={opacity} />}>
      <DrawCmds cmds={cmds} />
    </Group>
  );
}
