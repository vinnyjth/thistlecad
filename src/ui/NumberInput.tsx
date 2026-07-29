import { useCallback, useEffect, useRef, useState } from 'react';

interface Props {
  label: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  decimals?: number;
  /** Called on every change; `editKey` groups a drag into one undo step. */
  onChange: (v: number) => void;
  onCommit: () => void;
}

/** Numeric field with drag-to-scrub on the label (like Blender/Figma). */
export function NumberInput({
  label,
  value,
  unit = 'mm',
  step = 1,
  min = -Infinity,
  max = Infinity,
  decimals,
  onChange,
  onCommit,
}: Props) {
  const dp = decimals ?? (step < 1 ? 1 : 0);
  const [text, setText] = useState(value.toFixed(dp));
  const [focused, setFocused] = useState(false);
  const dragState = useRef<{ startX: number; startV: number; dragged: boolean } | null>(null);

  useEffect(() => {
    if (!focused) setText(value.toFixed(dp));
  }, [value, focused, dp]);

  const clamp = useCallback((v: number) => Math.min(max, Math.max(min, v)), [min, max]);

  const commitText = useCallback(() => {
    const v = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(v)) {
      onChange(clamp(v));
    }
    onCommit();
    setFocused(false);
  }, [text, clamp, onChange, onCommit]);

  const onLabelPointerDown = useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => {
      dragState.current = { startX: e.clientX, startV: value, dragged: false };
      (e.target as Element).setPointerCapture(e.pointerId);
      e.preventDefault();
    },
    [value],
  );
  const onLabelPointerMove = useCallback(
    (e: React.PointerEvent<HTMLSpanElement>) => {
      const d = dragState.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      if (Math.abs(dx) > 2) d.dragged = true;
      if (d.dragged) {
        const v = clamp(d.startV + Math.round(dx / 3) * step);
        onChange(Number(v.toFixed(dp)));
      }
    },
    [clamp, step, dp, onChange],
  );
  const onLabelPointerUp = useCallback(() => {
    if (dragState.current?.dragged) onCommit();
    dragState.current = null;
  }, [onCommit]);

  const nudge = useCallback(
    (dir: number) => {
      onChange(clamp(Number((value + dir * step).toFixed(6))));
      onCommit();
    },
    [value, step, clamp, onChange, onCommit],
  );

  return (
    <label className="num-field">
      <span
        className="num-label"
        title="Drag to adjust"
        onPointerDown={onLabelPointerDown}
        onPointerMove={onLabelPointerMove}
        onPointerUp={onLabelPointerUp}
      >
        {label}
      </span>
      <span className="num-box">
        <input
          type="text"
          inputMode="decimal"
          value={focused ? text : value.toFixed(dp)}
          onFocus={(e) => {
            setFocused(true);
            setText(value.toFixed(dp));
            e.target.select();
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            else if (e.key === 'ArrowUp') {
              e.preventDefault();
              nudge(1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              nudge(-1);
            }
          }}
        />
        <span className="num-unit">{unit}</span>
      </span>
    </label>
  );
}
