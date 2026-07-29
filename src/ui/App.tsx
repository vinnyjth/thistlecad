import { useEffect, useMemo } from 'react';
import { solveFrame } from '../core/solve';
import { openFromFile, saveToFile, useStore } from '../state/store';
import { ImportDialog } from './ImportDialog';
import { MiterView } from './MiterView';
import { ParamPanel } from './ParamPanel';
import { QuickStart } from './QuickStart';
import { RearView } from './RearView';
import { SideView } from './SideView';
import { StatusBar } from './StatusBar';
import { ThreeDView } from './ThreeDView';
import { Toolbar } from './Toolbar';

export function App() {
  const params = useStore((s) => s.params);
  const view = useStore((s) => s.view);
  const designView = useStore((s) => s.designView);
  const setDesignView = useStore((s) => s.setDesignView);
  const showDimensions = useStore((s) => s.showDimensions);
  const measureTool = useStore((s) => s.measureTool);
  const setMeasureTool = useStore((s) => s.setMeasureTool);
  const measureUnit = useStore((s) => s.measureUnit);
  const setMeasureUnit = useStore((s) => s.setMeasureUnit);
  const hasMeasurements = useStore(
    (s) =>
      designView !== '3d' &&
      (s.measurements[designView as 'side' | 'rear'].length > 0 ||
        s.angles[designView as 'side' | 'rear'].length > 0),
  );
  const clearMeasurements = useStore((s) => s.clearMeasurements);

  const solution = useMemo(() => solveFrame(params), [params]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
      const k = e.key.toLowerCase();
      if (k === 'z' && !typing) {
        e.preventDefault();
        if (e.shiftKey) useStore.getState().redo();
        else useStore.getState().undo();
      } else if (k === 'y' && !typing) {
        e.preventDefault();
        useStore.getState().redo();
      } else if (k === 's') {
        e.preventDefault();
        saveToFile(useStore.getState().params);
      } else if (k === 'o') {
        e.preventDefault();
        void openFromFile().then((p) => p && useStore.getState().replaceParams(p));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app">
      <Toolbar />
      <div className="main">
        <aside className="sidebar">
          <ParamPanel />
        </aside>
        <section className="stage">
          {view === 'design' ? (
            <>
              <div className="view-switcher">
                {(['side', 'rear', '3d'] as const).map((v) => (
                  <button
                    key={v}
                    className={designView === v ? 'active' : ''}
                    onClick={() => setDesignView(v)}
                  >
                    {v === '3d' ? '3D' : v}
                  </button>
                ))}
                {designView !== '3d' && (
                  <>
                    <span className="vs-sep" />
                    <button
                      className={measureTool === 'distance' ? 'active' : ''}
                      title="Distance: click two points to drop a dimension line; near-square directions lock to exactly 0°/90° (hold Shift to force); click a label to remove it"
                      onClick={() =>
                        setMeasureTool(measureTool === 'distance' ? 'off' : 'distance')
                      }
                    >
                      📏 distance
                    </button>
                    <button
                      className={measureTool === 'angle' ? 'active' : ''}
                      title="Protractor: click a point on the first arm, then the vertex, then the second arm"
                      onClick={() => setMeasureTool(measureTool === 'angle' ? 'off' : 'angle')}
                    >
                      📐 angle
                    </button>
                    <button
                      title="Toggle units"
                      onClick={() => setMeasureUnit(measureUnit === 'mm' ? 'in' : 'mm')}
                    >
                      {measureUnit}
                    </button>
                    {hasMeasurements && (
                      <button
                        title="Remove all measurements in this view"
                        onClick={() => clearMeasurements(designView as 'side' | 'rear')}
                      >
                        clear
                      </button>
                    )}
                  </>
                )}
              </div>
              {designView === 'side' && (
                <SideView params={params} solution={solution} showDimensions={showDimensions} />
              )}
              {designView === 'rear' && <RearView params={params} solution={solution} />}
              {designView === '3d' && <ThreeDView params={params} solution={solution} />}
            </>
          ) : (
            <MiterView params={params} solution={solution} />
          )}
        </section>
      </div>
      <StatusBar solution={solution} />
      <QuickStart />
      <ImportDialog />
    </div>
  );
}
