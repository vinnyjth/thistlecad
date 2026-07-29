import { PRESETS, defaultParams } from '../core/defaults';
import { useStore } from '../state/store';

export function QuickStart() {
  const open = useStore((s) => s.quickStartOpen);
  const setOpen = useStore((s) => s.setQuickStartOpen);
  const replaceParams = useStore((s) => s.replaceParams);
  const setImportOpen = useStore((s) => s.setImportOpen);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => setOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Start a frame</h2>
        <p className="hint">
          Pick a starting point — every dimension stays editable afterwards.
        </p>
        <div className="preset-grid">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              className="preset-card"
              onClick={() => {
                replaceParams(preset.params());
                setOpen(false);
              }}
            >
              <strong>{preset.label}</strong>
              <span>{preset.note}</span>
            </button>
          ))}
        </div>
        <div className="modal-row">
          <button
            onClick={() => {
              replaceParams(defaultParams());
              setOpen(false);
            }}
          >
            Blank (defaults)
          </button>
          <button
            onClick={() => {
              setOpen(false);
              setImportOpen(true);
            }}
          >
            Import from BikeInsights…
          </button>
          <button className="secondary" onClick={() => setOpen(false)}>
            Keep current
          </button>
        </div>
      </div>
    </div>
  );
}
