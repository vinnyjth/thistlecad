import { useState } from 'react';
import { DROPOUT_STYLES, dropoutStyleMeta, parseDropoutOutline } from '../core/dropouts';
import type { DropoutParams, DropoutStyle } from '../core/types';
import { useStore } from '../state/store';
import { NumberInput } from './NumberInput';

export function DropoutEditor() {
  const params = useStore((s) => s.params);
  const setParams = useStore((s) => s.setParams);
  const commitEdits = useStore((s) => s.commitEdits);
  const [outlineText, setOutlineText] = useState('');
  const [outlineError, setOutlineError] = useState<string | null>(null);

  const d = params.dropout;

  const update = (fn: (x: DropoutParams) => DropoutParams, key?: string) =>
    setParams((p) => ({ ...p, dropout: fn(p.dropout) }), key);

  const selectStyle = (style: DropoutStyle) => {
    const meta = dropoutStyleMeta(style);
    update((x) => ({
      ...x,
      style,
      axleDiameter: meta.axleDiameter,
      csAttach: { ...meta.csAttach },
      ssAttach: { ...meta.ssAttach },
    }));
    commitEdits();
  };

  const attach = (
    which: 'csAttach' | 'ssAttach',
    axis: 'x' | 'y',
    label: string,
  ) => (
    <NumberInput
      label={label}
      value={d[which][axis]}
      step={1}
      min={-60}
      max={60}
      onChange={(v) =>
        update((x) => ({ ...x, [which]: { ...x[which], [axis]: v } }), `do:${which}${axis}`)
      }
      onCommit={commitEdits}
    />
  );

  return (
    <details open>
      <summary>Dropouts</summary>
      <label className="select-field">
        <span>Style</span>
        <select value={d.style} onChange={(e) => selectStyle(e.target.value as DropoutStyle)}>
          {DROPOUT_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">{dropoutStyleMeta(d.style).note}</p>
      <NumberInput
        label="Axle Ø"
        value={d.axleDiameter}
        step={1}
        min={5}
        max={20}
        onChange={(v) => update((x) => ({ ...x, axleDiameter: v }), 'do:axle')}
        onCommit={commitEdits}
      />
      <div className="sub">Chainstay lands (rel. axle)</div>
      {attach('csAttach', 'x', 'CS forward +x')}
      {attach('csAttach', 'y', 'CS up +y')}
      <div className="sub">Seatstay lands (rel. axle)</div>
      {attach('ssAttach', 'x', 'SS forward +x')}
      {attach('ssAttach', 'y', 'SS up +y')}

      {d.style === 'custom' && (
        <details className="json-import" open>
          <summary>Custom outline (JSON)</summary>
          <textarea
            rows={3}
            placeholder={'[[-20,-12],[-24,8],[0,20],[26,10],[30,-4],[12,-14]]\n(mm around the axle, +x forward, +y up)'}
            value={outlineText}
            onChange={(e) => setOutlineText(e.target.value)}
          />
          {outlineError && <p className="hint warn-text">{outlineError}</p>}
          <button
            disabled={!outlineText.trim()}
            onClick={() => {
              const pts = parseDropoutOutline(outlineText);
              if (!pts) {
                setOutlineError('Expected JSON like [[x,y],[x,y],…] with |coords| ≤ 200 mm.');
                return;
              }
              update((x) => ({ ...x, customOutline: pts }));
              commitEdits();
              setOutlineError(null);
              setOutlineText('');
            }}
          >
            Apply outline
          </button>
        </details>
      )}
    </details>
  );
}
