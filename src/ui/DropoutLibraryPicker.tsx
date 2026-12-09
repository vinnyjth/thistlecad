import { useEffect, useMemo, useState } from 'react';
import {
  describeBikecadDropout,
  loadBikecadCatalog,
  type BikecadDropout,
} from '../core/bikecadDropouts';

/** Bounding box of absolute path data (control points included — fine for a thumbnail). */
function pathBox(d: string): string {
  const n = (d.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) {
    x0 = Math.min(x0, n[i]);
    x1 = Math.max(x1, n[i]);
    y0 = Math.min(y0, -n[i + 1]);
    y1 = Math.max(y1, -n[i + 1]);
  }
  const pad = 3;
  return `${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`;
}

export function DropoutThumb({ area, size = 40 }: { area: string; size?: number }) {
  const viewBox = useMemo(() => pathBox(area), [area]);
  return (
    <svg className="dropout-thumb" width={size} height={size} viewBox={viewBox} aria-hidden>
      <path d={area} transform="scale(1 -1)" fillRule="evenodd" />
    </svg>
  );
}

export function DropoutLibraryPicker({
  selectedKey,
  onPick,
  onClose,
}: {
  selectedKey?: string;
  onPick: (e: BikecadDropout) => void;
  onClose?: () => void;
}) {
  const [catalog, setCatalog] = useState<BikecadDropout[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let live = true;
    loadBikecadCatalog().then(
      (c) => live && setCatalog(c),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const shown = useMemo(() => {
    if (!catalog) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.filter((e) => {
      const hay = `${e.name} ${e.key} ${describeBikecadDropout(e)}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [catalog, query]);

  return (
    <div className="dropout-library">
      <div className="dropout-library-head">
        <input
          type="search"
          placeholder="Search 168 dropouts (Paragon, UDH, track…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {onClose && (
          <button className="via-del" onClick={onClose} title="Close library">
            ✕
          </button>
        )}
      </div>
      {error && <p className="hint warn-text">Couldn't load the dropout library.</p>}
      {!catalog && !error && <p className="hint">Loading library…</p>}
      {catalog && (
        <ul className="dropout-library-list">
          {shown.map((e) => (
            <li key={e.key}>
              <button
                className={e.key === selectedKey ? 'active' : undefined}
                onClick={() => onPick(e)}
                title={e.name}
              >
                <DropoutThumb area={e.area} />
                <span className="dropout-library-text">
                  <span className="dropout-library-name">{e.name}</span>
                  <span className="dropout-library-meta">{describeBikecadDropout(e)}</span>
                </span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="hint">No dropouts match “{query}”.</li>}
        </ul>
      )}
      <p className="hint dim">Dropout geometry from BikeCAD (bikecad.ca), used with permission.</p>
    </div>
  );
}
