/**
 * The save file, and a deliberately forgiving loader.
 *
 * Modelled on ThistleCAD's `mergeParams`: a stored document is merged over a
 * fresh default rather than trusted. That tolerance matters far more here
 * than it does there, because the parts library will churn constantly and
 * every sketch references it by id.
 *
 * The rule that follows from that: **loading must never throw and never drop
 * data**. An unrecognised part keeps its id and its parameters, renders as a
 * placeholder, and round-trips intact — so opening a sketch on an older build
 * and re-saving does not silently delete the parts that build cannot draw.
 */

import {
  DEFAULT_CANVAS,
  emptySketch,
  type Archetype,
  type Binding,
  type NodeId,
  type PartId,
  type Sketch,
} from './doc';
import { pruneWelds } from './weld';

export const FILE_VERSION = 1;

export interface SaveFile {
  app: 'freakbike';
  version: number;
  sketch: Sketch;
}

export interface GalleryEntry {
  id: string;
  name: string;
  archetype: Archetype;
  updatedAt: number;
  createdAt: number;
}

export function toSaveFile(sketch: Sketch): SaveFile {
  return { app: 'freakbike', version: FILE_VERSION, sketch };
}

export const serialize = (sketch: Sketch): string =>
  JSON.stringify(toSaveFile(sketch), null, 2);

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);

const vec = (v: unknown): { x: number; y: number } =>
  isObj(v) ? { x: num(v['x'], 0), y: num(v['y'], 0) } : { x: 0, y: 0 };

const ARCHETYPES: Archetype[] = [
  'tallbike', 'longtail', 'frontLoad', 'driftTrike', 'chopper', 'swingbike',
  'cruiser', 'tandem', 'recumbent', 'bmx', 'pennyfarthing', 'freakbike', 'blank',
];

/**
 * Coerce anything into a usable Sketch.
 *
 * Every field is validated individually and repaired in place, so one corrupt
 * node does not cost the user the rest of their drawing.
 */
export function migrate(raw: unknown, fallbackId = 'recovered'): Sketch {
  const base = emptySketch(fallbackId);
  const root = isObj(raw) ? raw : {};
  // Accept either a wrapped save file or a bare sketch.
  const src = isObj(root['sketch']) ? (root['sketch'] as Record<string, unknown>) : root;

  const id = str(src['id'], fallbackId);
  const archetypeRaw = str(src['archetype'], 'blank') as Archetype;
  const archetype = ARCHETYPES.includes(archetypeRaw) ? archetypeRaw : 'blank';

  const nodes: Sketch['nodes'] = {};
  if (isObj(src['nodes'])) {
    for (const [key, v] of Object.entries(src['nodes'])) {
      if (!isObj(v)) continue;
      nodes[key] = {
        id: key as Sketch['datum'],
        p: vec(v['p']),
        radius: Math.max(0.5, num(v['radius'], 16)),
        ...(typeof v['role'] === 'string' ? { role: v['role'] as never } : {}),
        ...(typeof v['pinned'] === 'boolean' ? { pinned: v['pinned'] } : {}),
        ...(typeof v['label'] === 'string' ? { label: v['label'] } : {}),
      };
    }
  }
  // A document with no nodes at all still needs its datum to exist.
  if (Object.keys(nodes).length === 0) Object.assign(nodes, base.nodes);

  const tubes: Sketch['tubes'] = [];
  if (Array.isArray(src['tubes'])) {
    for (const [i, v] of src['tubes'].entries()) {
      if (!isObj(v)) continue;
      const path = Array.isArray(v['path'])
        ? v['path'].filter((n): n is string => typeof n === 'string' && n in nodes)
        : [];
      // A tube whose nodes are gone cannot be drawn; dropping it is the only
      // option, but its nodes survive above so nothing else is lost.
      if (path.length < 2) continue;
      const radii = Array.isArray(v['radii'])
        ? path.map((_, j) => {
            const r = (v['radii'] as unknown[])[j];
            return typeof r === 'number' && Number.isFinite(r) ? r : null;
          })
        : undefined;
      tubes.push({
        id: str(v['id'], `t${i + 1}`) as Sketch['tubes'][number]['id'],
        path: path as Sketch['tubes'][number]['path'],
        curve: v['curve'] === 'smooth' ? 'smooth' : 'straight',
        color: str(v['color'], '#e8e2d4'),
        layer: num(v['layer'], 0),
        ...(radii ? { radii } : {}),
        ...(typeof v['label'] === 'string' ? { label: v['label'] } : {}),
        ...(typeof v['hidden'] === 'boolean' ? { hidden: v['hidden'] } : {}),
        ...(typeof v['locked'] === 'boolean' ? { locked: v['locked'] } : {}),
      });
    }
  }

  const parts: Sketch['parts'] = [];
  if (Array.isArray(src['parts'])) {
    for (const [i, v] of src['parts'].entries()) {
      if (!isObj(v)) continue;
      const def = str(v['def'], '');
      if (!def) continue;
      const bindings = Array.isArray(v['bindings'])
        ? v['bindings'].filter(isObj).flatMap((b): Binding[] => {
            const mount = str(b['mount'], '');
            const to = b['to'];
            if (!mount || !isObj(to)) return [];
            if (to['kind'] === 'node') {
              const nid = str(to['id'], '');
              return nid in nodes ? [{ mount, to: { kind: 'node', id: nid as NodeId } }] : [];
            }
            if (to['kind'] === 'part') {
              return [{
                mount,
                to: {
                  kind: 'part',
                  id: str(to['id'], '') as PartId,
                  mount: str(to['mount'], ''),
                },
              }];
            }
            return [];
          })
        : [];
      // Params are copied through UNVALIDATED against the library on purpose.
      // resolveParams repairs them at build time; storing only what this
      // build understands would quietly discard a newer part's settings.
      const params: Record<string, number | string> = {};
      if (isObj(v['params'])) {
        for (const [k, pv] of Object.entries(v['params'])) {
          if (typeof pv === 'number' || typeof pv === 'string') params[k] = pv;
        }
      }
      parts.push({
        id: str(v['id'], `p${i + 1}`) as Sketch['parts'][number]['id'],
        def,
        bindings,
        p: vec(v['p']),
        rotation: num(v['rotation'], 0),
        scale: num(v['scale'], 1) || 1,
        params,
        layer: num(v['layer'], 0),
        ...(typeof v['flipX'] === 'boolean' ? { flipX: v['flipX'] } : {}),
        ...(typeof v['color'] === 'string' ? { color: v['color'] } : {}),
        ...(typeof v['locked'] === 'boolean' ? { locked: v['locked'] } : {}),
      });
    }
  }

  const partIds = new Set(parts.map((p) => p.id));
  const drive: Sketch['drive'] = Array.isArray(src['drive'])
    ? src['drive'].filter(isObj).flatMap((v, i) => {
        const from = v['from'];
        const to = v['to'];
        if (!isObj(from) || !isObj(to)) return [];
        const fp = str(from['part'], '');
        const tp = str(to['part'], '');
        if (!partIds.has(fp as never) || !partIds.has(tp as never)) return [];
        return [{
          id: str(v['id'], `chain${i + 1}`),
          from: { part: fp as never, mount: str(from['mount'], '') },
          to: { part: tp as never, mount: str(to['mount'], '') },
          side: v['side'] === 'L' ? ('L' as const) : ('R' as const),
        }];
      })
    : [];

  const welds: Sketch['welds'] = Array.isArray(src['welds'])
    ? src['welds'].filter(isObj).flatMap((w) => {
        const a = str(w['a'], '');
        const b = str(w['b'], '');
        return a in nodes && b in nodes ? [{ a: a as never, b: b as never }] : [];
      })
    : [];

  const datumRaw = str(src['datum'], base.datum);
  const datum = (datumRaw in nodes ? datumRaw : Object.keys(nodes).sort()[0]!) as Sketch['datum'];

  const canvasSrc = isObj(src['canvas']) ? src['canvas'] : {};
  const canvas = {
    background: str(canvasSrc['background'], DEFAULT_CANVAS.background),
    showGround: typeof canvasSrc['showGround'] === 'boolean'
      ? canvasSrc['showGround'] : DEFAULT_CANVAS.showGround,
    showGrid: typeof canvasSrc['showGrid'] === 'boolean'
      ? canvasSrc['showGrid'] : DEFAULT_CANVAS.showGrid,
    gridMm: num(canvasSrc['gridMm'], DEFAULT_CANVAS.gridMm),
  };

  return pruneWelds({
    schema: 1,
    id,
    name: str(src['name'], 'Untitled bike'),
    archetype,
    nodes,
    tubes,
    parts,
    welds,
    drive,
    datum,
    units: 'mm',
    canvas,
    createdAt: num(src['createdAt'], 0),
    updatedAt: num(src['updatedAt'], 0),
  });
}

/** Parse a save file's text. Never throws — bad JSON yields a blank sketch. */
export function deserialize(text: string, fallbackId = 'recovered'): Sketch {
  try {
    return migrate(JSON.parse(text) as unknown, fallbackId);
  } catch {
    return emptySketch(fallbackId);
  }
}

export const galleryEntry = (s: Sketch): GalleryEntry => ({
  id: s.id,
  name: s.name,
  archetype: s.archetype,
  updatedAt: s.updatedAt,
  createdAt: s.createdAt,
});

/**
 * A filesystem-safe name for the share sheet.
 *
 * The separators are trimmed before the fallback is considered: a name made
 * entirely of punctuation collapses to a bare "_", which is truthy and would
 * sail past a simple `|| 'bike'`.
 */
export function fileNameFor(s: Sketch, ext: string): string {
  const safe = (s.name || '')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 60);
  return `${safe || 'bike'}.${ext}`;
}
