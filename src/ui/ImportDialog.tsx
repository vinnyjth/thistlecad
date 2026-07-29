import { useMemo, useState } from 'react';
import { parseBikeInsights } from '../core/bikeinsights';
import { useStore } from '../state/store';

export function ImportDialog() {
  const open = useStore((s) => s.importOpen);
  const setOpen = useStore((s) => s.setImportOpen);
  const params = useStore((s) => s.params);
  const replaceParams = useStore((s) => s.replaceParams);
  const [text, setText] = useState('');

  const result = useMemo(
    () => (text.trim() ? parseBikeInsights(text, params) : null),
    [text, params],
  );

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
        <h2>Import from BikeInsights</h2>
        <p className="hint">
          Open a bike on <b>bikeinsights.com</b>, select its geometry table, copy, and paste it
          here (raw geometry JSON works too). Matched values are applied over the current frame.
        </p>
        <textarea
          autoFocus
          placeholder={'Surly Midnight Special 54cm\nStack\t575 mm\nReach\t383 mm\nHead Tube Angle\t71.8°\n…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
        />
        {result && (
          <div className="import-preview">
            {result.fields.length > 0 ? (
              <table>
                <tbody>
                  {result.fields.map((f) => (
                    <tr key={f.target}>
                      <td>{f.label}</td>
                      <td className="import-target">→ {f.target}</td>
                      <td className="import-value">{f.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="hint">No geometry recognized yet.</p>
            )}
            {result.noted.length > 0 && (
              <p className="hint">
                Skipped (ThistleCAD derives these): {result.noted.join(', ')}
              </p>
            )}
            {result.unmatched.length > 0 && (
              <p className="hint dim">Not recognized: {result.unmatched.slice(0, 6).join(' · ')}</p>
            )}
          </div>
        )}
        <div className="modal-row">
          <button
            disabled={!result || result.fields.length === 0}
            onClick={() => {
              if (result) replaceParams(result.params);
              setText('');
              setOpen(false);
            }}
          >
            Apply {result?.fields.length ?? 0} value{result?.fields.length === 1 ? '' : 's'}
          </button>
          <button className="secondary" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
