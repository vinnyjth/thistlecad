import type { FrameSolution } from '../core/types';
import { clearanceClass, fmt } from './viewUtils';

export function StatusBar({ solution: s }: { solution: FrameSolution }) {
  const d = s.derived;
  const c = s.clearances;
  const items: [string, string][] = [
    ['wheelbase', `${fmt(d.wheelbase)} mm`],
    ['front center', `${fmt(d.frontCenter)} mm`],
    ['trail', `${fmt(d.trail)} mm`],
    ['effective TT', `${fmt(d.effectiveTopTube)} mm`],
    ['standover', `${d.standoverHeight.toFixed(0)} mm`],
    ['attitude', `${d.attitude.toFixed(2)}°`],
  ];
  const clearances: [string, number][] = [
    ['tire↔cs', c.tireToChainstay],
    ['tire↔ss', c.tireToSeatstay],
    ['tire↔st', c.tireToSeatTube],
  ];
  return (
    <footer className="status-bar">
      {items.map(([k, v]) => (
        <span key={k} className="stat">
          <span className="stat-k">{k}</span> <span className="stat-v">{v}</span>
        </span>
      ))}
      {clearances.map(([k, v]) => (
        <span key={k} className={`stat clearance-${clearanceClass(v)}`}>
          <span className="stat-k">{k}</span>{' '}
          <span className="stat-v">{v < 0 ? `COLLIDES ${fmt(-v)}` : `${fmt(v)} mm`}</span>
        </span>
      ))}
    </footer>
  );
}
