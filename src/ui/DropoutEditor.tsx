import { useState } from 'react';
import { libraryDropoutParams } from '../core/bikecadDropouts';
import { DROPOUT_STYLES, dropoutStyleMeta, parseDropoutOutline } from '../core/dropouts';
import type { DropoutParams, DropoutStyle } from '../core/types';
import { useStore } from '../state/store';
import { DropoutLibraryPicker, DropoutThumb } from './DropoutLibraryPicker';
import { NumberInput } from './NumberInput';

export function DropoutEditor() {
  const params = useStore((s) => s.params);
  const setParams = useStore((s) => s.setParams);
  const commitEdits = useStore((s) => s.commitEdits);
  const [outlineText, setOutlineText] = useState('');
  const [outlineError, setOutlineError] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);

  const d = params.dropout;
  const lib = d.style === 'library' ? d.library : undefined;

  const update = (fn: (x: DropoutParams) => DropoutParams, key?: string) =>
    setParams((p) => ({ ...p, dropout: fn(p.dropout) }), key);

  const selectStyle = (style: DropoutStyle) => {
    // A library dropout is applied when one is picked, not on style change
    if (style === 'library') {
      setBrowsing(true);
      return;
    }
    setBrowsing(false);
    const meta = dropoutStyleMeta(style);
    update((x) => ({
      ...x,
      style,
      axleDiameter: meta.axleDiameter,
      csAttach: { ...meta.csAttach },
      ssAttach: { ...meta.ssAttach },
      library: undefined,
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
      min={-120}
      max={120}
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
        <select value={browsing ? 'library' : d.style} onChange={(e) => selectStyle(e.target.value as DropoutStyle)}>
          {DROPOUT_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">{dropoutStyleMeta(browsing ? 'library' : d.style).note}</p>
      {lib && !browsing && (
        <div className="dropout-library-current">
          <DropoutThumb area={lib.area} size={44} />
          <span className="dropout-library-name">{lib.name}</span>
          <button onClick={() => setBrowsing(true)}>Change…</button>
        </div>
      )}
      {browsing && (
        <DropoutLibraryPicker
          selectedKey={lib?.key}
          onPick={(e) => {
            setParams((p) => ({ ...p, dropout: libraryDropoutParams(e, p.dropout.axleDiameter) }));
            commitEdits();
            setBrowsing(false);
          }}
          onClose={() => setBrowsing(false)}
        />
      )}
      <NumberInput
        label="Axle Ø"
        value={d.axleDiameter}
        step={1}
        min={5}
        max={20}
        onChange={(v) => update((x) => ({ ...x, axleDiameter: v }), 'do:axle')}
        onCommit={commitEdits}
      />
      <div className="sub">Chainstay lands (rel. axle{lib ? ', along CS line' : ''})</div>
      {attach('csAttach', 'x', lib ? 'CS toward BB +x' : 'CS forward +x')}
      {attach('csAttach', 'y', 'CS up +y')}
      <div className="sub">Seatstay lands (rel. axle{lib ? ', along CS line' : ''})</div>
      {attach('ssAttach', 'x', lib ? 'SS toward BB +x' : 'SS forward +x')}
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
