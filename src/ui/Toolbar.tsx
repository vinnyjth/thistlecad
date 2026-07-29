import { openFromFile, saveToFile, useStore } from '../state/store';

export function Toolbar() {
  const params = useStore((s) => s.params);
  const setParams = useStore((s) => s.setParams);
  const commitEdits = useStore((s) => s.commitEdits);
  const replaceParams = useStore((s) => s.replaceParams);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const showDimensions = useStore((s) => s.showDimensions);
  const setShowDimensions = useStore((s) => s.setShowDimensions);
  const setQuickStartOpen = useStore((s) => s.setQuickStartOpen);
  const setImportOpen = useStore((s) => s.setImportOpen);

  return (
    <header className="toolbar">
      <div className="brand" title="ThistleCAD">🌿 ThistleCAD</div>
      <input
        className="frame-name"
        value={params.name}
        onChange={(e) => setParams((p) => ({ ...p, name: e.target.value }), 'name')}
        onBlur={commitEdits}
        spellCheck={false}
      />

      <div className="tb-group">
        <button onClick={undo} disabled={!canUndo} title="Undo (⌘Z)">↩︎</button>
        <button onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z)">↪︎</button>
      </div>

      <div className="tb-group">
        <button onClick={() => setQuickStartOpen(true)}>New…</button>
        <button
          onClick={async () => {
            const p = await openFromFile();
            if (p) replaceParams(p);
          }}
        >
          Open
        </button>
        <button onClick={() => saveToFile(params)} title="Save (⌘S)">Save</button>
        <button onClick={() => setImportOpen(true)}>Import BikeInsights</button>
      </div>

      <div className="tb-group tabs">
        <button className={view === 'design' ? 'active' : ''} onClick={() => setView('design')}>
          Design
        </button>
        <button className={view === 'miters' ? 'active' : ''} onClick={() => setView('miters')}>
          Miter templates
        </button>
      </div>

      <label className="dim-toggle">
        <input
          type="checkbox"
          checked={showDimensions}
          onChange={(e) => setShowDimensions(e.target.checked)}
        />
        dimensions
      </label>
    </header>
  );
}
