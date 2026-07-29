import { useState } from 'react';
import { stayPresetsFor } from '../core/stayLibrary';
import type { FrameParams, StayShape, StayVia } from '../core/types';
import { useStore } from '../state/store';
import { NumberInput } from './NumberInput';

type StayKey = 'chainstay' | 'seatstay';

/** Editor for a shapeable stay: taper + via points + JSON profile import. */
export function StayEditor({ stayKey, label }: { stayKey: StayKey; label: string }) {
  const params = useStore((s) => s.params);
  const setParams = useStore((s) => s.setParams);
  const commitEdits = useStore((s) => s.commitEdits);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const stay = params[stayKey];

  const update = (fn: (s: FrameParams[StayKey]) => FrameParams[StayKey], key?: string) =>
    setParams((p) => ({ ...p, [stayKey]: fn(p[stayKey]) }), key);

  const num = (
    fieldLabel: string,
    value: number,
    set: (s: FrameParams[StayKey], v: number) => FrameParams[StayKey],
    opts: { unit?: string; step?: number; min?: number; max?: number } = {},
  ) => (
    <NumberInput
      label={fieldLabel}
      value={value}
      onChange={(v) => update((s) => set(s, v), `${stayKey}:${fieldLabel}`)}
      onCommit={commitEdits}
      min={opts.min ?? 0}
      {...opts}
    />
  );

  const setVia = (i: number, patch: Partial<StayVia>, key: string) =>
    update(
      (s) => ({ ...s, via: s.via.map((v, j) => (j === i ? { ...v, ...patch } : v)) }),
      key,
    );

  const importJson = () => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<StayShape> | StayVia[];
      const patch: Partial<StayShape> = Array.isArray(parsed) ? { via: parsed } : parsed;
      const via = (patch.via ?? stay.via).filter(
        (v) =>
          typeof v.t === 'number' &&
          typeof v.vertical === 'number' &&
          typeof v.lateral === 'number' &&
          v.t > 0 &&
          v.t < 1,
      );
      update(
        (s) => ({
          ...s,
          via,
          startDiameter: numOr(patch.startDiameter, s.startDiameter),
          endDiameter: numOr(patch.endDiameter, s.endDiameter),
          wallThickness: numOr(patch.wallThickness, s.wallThickness),
        }),
        undefined,
      );
      commitEdits();
      setJsonError(null);
      setJsonText('');
    } catch {
      setJsonError('Not valid JSON — expected {"startDiameter":…, "via":[{"t":0.5,"vertical":0,"lateral":12}]} or just the via array.');
    }
  };

  const presets = stayPresetsFor(stayKey);

  return (
    <>
      <div className="sub">{label}</div>
      <label className="select-field">
        <span>Preset</span>
        <select
          value=""
          onChange={(e) => {
            const preset = presets.find((p) => p.id === e.target.value);
            if (!preset) return;
            update((s) => ({ ...s, ...preset.shape, via: preset.shape.via.map((v) => ({ ...v })) }));
            commitEdits();
          }}
        >
          <option value="">Columbus / Reynolds stock…</option>
          {(['Columbus', 'Reynolds'] as const).map((brand) => (
            <optgroup key={brand} label={brand}>
              {presets
                .filter((p) => p.brand === brand)
                .map((p) => (
                  <option key={p.id} value={p.id} title={p.note}>
                    {p.model}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {num('Ø at dropout', stay.startDiameter, (s, v) => ({ ...s, startDiameter: v }), { step: 0.1, min: 6, max: 40 })}
      {num('Ø at frame', stay.endDiameter, (s, v) => ({ ...s, endDiameter: v }), { step: 0.1, min: 6, max: 45 })}
      {num('Wall', stay.wallThickness, (s, v) => ({ ...s, wallThickness: v }), { step: 0.1, min: 0.4, max: 3 })}

      {stay.via.map((v, i) => (
        <div className="via-row" key={i}>
          <span className="via-tag">bend {i + 1}</span>
          <NumberInput
            label="t" unit="" value={v.t} step={0.05} min={0.05} max={0.95} decimals={2}
            onChange={(nv) => setVia(i, { t: nv }, `${stayKey}:via${i}t`)}
            onCommit={commitEdits}
          />
          <NumberInput
            label="↕" value={v.vertical} step={1} min={-60} max={60}
            onChange={(nv) => setVia(i, { vertical: nv }, `${stayKey}:via${i}v`)}
            onCommit={commitEdits}
          />
          <NumberInput
            label="↔" value={v.lateral} step={1} min={-20} max={60}
            onChange={(nv) => setVia(i, { lateral: nv }, `${stayKey}:via${i}l`)}
            onCommit={commitEdits}
          />
          <button
            className="via-del"
            title="Remove bend"
            onClick={() => {
              update((s) => ({ ...s, via: s.via.filter((_, j) => j !== i) }));
              commitEdits();
            }}
          >
            ×
          </button>
        </div>
      ))}
      <div className="via-actions">
        <button
          onClick={() => {
            update((s) => ({
              ...s,
              via: [...s.via, { t: 0.5, vertical: 0, lateral: 8 }].sort((a, b) => a.t - b.t),
            }));
            commitEdits();
          }}
        >
          + bend point
        </button>
      </div>
      <details className="json-import">
        <summary>Import profile (JSON)</summary>
        <textarea
          rows={3}
          placeholder={'{"startDiameter":16,"endDiameter":22.2,\n "via":[{"t":0.55,"vertical":0,"lateral":12}]}'}
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
        />
        {jsonError && <p className="hint warn-text">{jsonError}</p>}
        <button disabled={!jsonText.trim()} onClick={importJson}>
          Apply profile
        </button>
      </details>
    </>
  );
}

const numOr = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
