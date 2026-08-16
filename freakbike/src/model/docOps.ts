/**
 * Immutable edits to a Sketch.
 *
 * Every operation returns a new Sketch that STRUCTURALLY SHARES everything it
 * did not touch. This is not a style preference: undo keeps up to 200
 * snapshots, and a 300-node sketch is ~80KB serialised. Deep-cloning each
 * snapshot would cost ~16MB of memory for one editing session; sharing costs a
 * few hundred bytes of pointers. docOps.test.ts asserts the sharing directly
 * (`next.tubes === prev.tubes` after a node move) so a careless spread can't
 * quietly regress it.
 */

import {
  asNodeId,
  asPartId,
  asTubeId,
  type Binding,
  type NodeId,
  type PartDefId,
  type PartId,
  type Sketch,
  type SketchNode,
  type Tube,
  type TubeId,
  type NodeRole,
} from './doc';
import { pruneWelds } from './weld';
import type { Vec2 } from './vec2';

// ---- Id minting ----------------------------------------------------------
//
// Ids must be deterministic for a given document so that save/load and undo
// round-trip identically, and so tests are reproducible. A counter derived
// from existing ids does that without needing a random source (which would
// also be unavailable inside a worklet).

function nextId(existing: Iterable<string>, prefix: string): string {
  let max = 0;
  for (const id of existing) {
    if (!id.startsWith(prefix)) continue;
    const n = Number.parseInt(id.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${max + 1}`;
}

export const nextNodeId = (s: Sketch): NodeId => asNodeId(nextId(Object.keys(s.nodes), 'n'));
export const nextTubeId = (s: Sketch): TubeId => asTubeId(nextId(s.tubes.map((t) => t.id), 't'));
export const nextPartId = (s: Sketch): PartId => asPartId(nextId(s.parts.map((p) => p.id), 'p'));

const touch = (s: Sketch, at: number): Sketch => (at === s.updatedAt ? s : { ...s, updatedAt: at });

// ---- Nodes ---------------------------------------------------------------

export interface AddNodeOpts {
  radius?: number;
  role?: NodeRole;
  pinned?: boolean;
  label?: string;
  id?: NodeId;
}

export function addNode(s: Sketch, p: Vec2, opts: AddNodeOpts = {}): { sketch: Sketch; id: NodeId } {
  const id = opts.id ?? nextNodeId(s);
  const node: SketchNode = {
    id,
    p: { x: p.x, y: p.y },
    radius: opts.radius ?? 16,
    ...(opts.role !== undefined ? { role: opts.role } : {}),
    ...(opts.pinned !== undefined ? { pinned: opts.pinned } : {}),
    ...(opts.label !== undefined ? { label: opts.label } : {}),
  };
  return { sketch: { ...s, nodes: { ...s.nodes, [id]: node } }, id };
}

/** Move a node. Tubes and parts referencing it are untouched — they hold ids,
 *  not coordinates, which is what keeps this cheap. */
export function moveNode(s: Sketch, id: NodeId, p: Vec2): Sketch {
  const n = s.nodes[id];
  if (!n) return s;
  if (n.p.x === p.x && n.p.y === p.y) return s;
  return { ...s, nodes: { ...s.nodes, [id]: { ...n, p: { x: p.x, y: p.y } } } };
}

export function nudgeNode(s: Sketch, id: NodeId, d: Vec2): Sketch {
  const n = s.nodes[id];
  if (!n) return s;
  return moveNode(s, id, { x: n.p.x + d.x, y: n.p.y + d.y });
}

export function setNodeRadius(s: Sketch, id: NodeId, radius: number): Sketch {
  const n = s.nodes[id];
  if (!n || n.radius === radius) return s;
  return { ...s, nodes: { ...s.nodes, [id]: { ...n, radius: Math.max(0.5, radius) } } };
}

export function setNodeRole(s: Sketch, id: NodeId, role: NodeRole | undefined): Sketch {
  const n = s.nodes[id];
  if (!n || n.role === role) return s;
  const next: SketchNode = { ...n };
  if (role === undefined) delete next.role;
  else next.role = role;
  return { ...s, nodes: { ...s.nodes, [id]: next } };
}

/**
 * Delete a node and repair whatever referenced it.
 *
 * A tube loses that vertex; if it drops below two vertices the tube goes too.
 * Parts bound to the node lose that binding but survive at their last solved
 * position — deleting a head tube should not delete the fork you hung on it.
 */
export function deleteNode(s: Sketch, id: NodeId): Sketch {
  if (!s.nodes[id]) return s;
  if (id === s.datum) return s; // the datum is the origin; it cannot go

  const nodes = { ...s.nodes };
  delete nodes[id];

  const tubes: Tube[] = [];
  for (const t of s.tubes) {
    if (!t.path.includes(id)) {
      tubes.push(t);
      continue;
    }
    const keep: number[] = [];
    t.path.forEach((nid, i) => {
      if (nid !== id) keep.push(i);
    });
    if (keep.length < 2) continue; // tube collapses
    tubes.push({
      ...t,
      path: keep.map((i) => t.path[i]!),
      ...(t.radii ? { radii: keep.map((i) => t.radii![i]!) } : {}),
    });
  }

  const parts = s.parts.map((p) => {
    const bindings = p.bindings.filter((b) => !(b.to.kind === 'node' && b.to.id === id));
    return bindings.length === p.bindings.length ? p : { ...p, bindings };
  });

  return pruneWelds({ ...s, nodes, tubes, parts });
}

// ---- Tubes ---------------------------------------------------------------

export interface AddTubeOpts {
  radii?: (number | null)[];
  curve?: Tube['curve'];
  color?: string;
  layer?: number;
  label?: string;
  id?: TubeId;
}

export function addTube(
  s: Sketch,
  path: NodeId[],
  opts: AddTubeOpts = {},
): { sketch: Sketch; id: TubeId } {
  if (path.length < 2) throw new Error('A tube needs at least two nodes');
  for (const id of path) if (!s.nodes[id]) throw new Error(`addTube: unknown node ${id}`);
  const id = opts.id ?? nextTubeId(s);
  const tube: Tube = {
    id,
    path: [...path],
    curve: opts.curve ?? 'straight',
    color: opts.color ?? '#e8e2d4',
    layer: opts.layer ?? 0,
    ...(opts.radii ? { radii: [...opts.radii] } : {}),
    ...(opts.label !== undefined ? { label: opts.label } : {}),
  };
  return { sketch: { ...s, tubes: [...s.tubes, tube] }, id };
}

/** Append a vertex to the end of a tube (the draw-tool's main operation). */
export function extendTube(s: Sketch, id: TubeId, node: NodeId): Sketch {
  const i = s.tubes.findIndex((t) => t.id === id);
  if (i < 0 || !s.nodes[node]) return s;
  const t = s.tubes[i]!;
  const tubes = [...s.tubes];
  tubes[i] = {
    ...t,
    path: [...t.path, node],
    ...(t.radii ? { radii: [...t.radii, null] } : {}),
  };
  return { ...s, tubes };
}

/**
 * Insert a bend into a tube at segment `segIndex`, at parameter t along it.
 * Returns the new node's id so the caller can immediately drag it.
 */
export function splitTubeAt(
  s: Sketch,
  id: TubeId,
  segIndex: number,
  t = 0.5,
): { sketch: Sketch; id: NodeId | null } {
  const ti = s.tubes.findIndex((x) => x.id === id);
  if (ti < 0) return { sketch: s, id: null };
  const tube = s.tubes[ti]!;
  if (segIndex < 0 || segIndex >= tube.path.length - 1) return { sketch: s, id: null };

  const a = s.nodes[tube.path[segIndex]!]!;
  const b = s.nodes[tube.path[segIndex + 1]!]!;
  const p = { x: a.p.x + (b.p.x - a.p.x) * t, y: a.p.y + (b.p.y - a.p.y) * t };
  const radius = a.radius + (b.radius - a.radius) * t;

  const added = addNode(s, p, { radius });
  const tubes = [...added.sketch.tubes];
  const path = [...tube.path];
  path.splice(segIndex + 1, 0, added.id);
  let radii = tube.radii;
  if (radii) {
    const r = [...radii];
    r.splice(segIndex + 1, 0, null);
    radii = r;
  }
  tubes[ti] = { ...tube, path, ...(radii ? { radii } : {}) };
  return { sketch: { ...added.sketch, tubes }, id: added.id };
}

export function setTubeRadiusAt(s: Sketch, id: TubeId, index: number, radius: number | null): Sketch {
  const i = s.tubes.findIndex((t) => t.id === id);
  if (i < 0) return s;
  const t = s.tubes[i]!;
  if (index < 0 || index >= t.path.length) return s;
  const radii = t.radii ? [...t.radii] : t.path.map(() => null);
  radii[index] = radius === null ? null : Math.max(0.5, radius);
  const tubes = [...s.tubes];
  tubes[i] = { ...t, radii };
  return { ...s, tubes };
}

export function updateTube(s: Sketch, id: TubeId, patch: Partial<Omit<Tube, 'id'>>): Sketch {
  const i = s.tubes.findIndex((t) => t.id === id);
  if (i < 0) return s;
  const tubes = [...s.tubes];
  tubes[i] = { ...tubes[i]!, ...patch };
  return { ...s, tubes };
}

export function deleteTube(s: Sketch, id: TubeId): Sketch {
  const tubes = s.tubes.filter((t) => t.id !== id);
  if (tubes.length === s.tubes.length) return s;
  return { ...s, tubes };
}

// ---- Parts ---------------------------------------------------------------

export interface AddPartOpts {
  bindings?: Binding[];
  rotation?: number;
  scale?: number;
  flipX?: boolean;
  params?: Record<string, number | string>;
  color?: string;
  layer?: number;
  id?: PartId;
}

export function addPart(
  s: Sketch,
  def: PartDefId,
  p: Vec2,
  opts: AddPartOpts = {},
): { sketch: Sketch; id: PartId } {
  const id = opts.id ?? nextPartId(s);
  const part = {
    id,
    def,
    bindings: opts.bindings ? [...opts.bindings] : [],
    p: { x: p.x, y: p.y },
    rotation: opts.rotation ?? 0,
    scale: opts.scale ?? 1,
    params: { ...(opts.params ?? {}) },
    layer: opts.layer ?? 0,
    ...(opts.flipX !== undefined ? { flipX: opts.flipX } : {}),
    ...(opts.color !== undefined ? { color: opts.color } : {}),
  };
  return { sketch: { ...s, parts: [...s.parts, part] }, id };
}

export function updatePart(
  s: Sketch,
  id: PartId,
  patch: Partial<Omit<Sketch['parts'][number], 'id'>>,
): Sketch {
  const i = s.parts.findIndex((p) => p.id === id);
  if (i < 0) return s;
  const parts = [...s.parts];
  parts[i] = { ...parts[i]!, ...patch };
  return { ...s, parts };
}

export function setPartParam(s: Sketch, id: PartId, key: string, value: number | string): Sketch {
  const i = s.parts.findIndex((p) => p.id === id);
  if (i < 0) return s;
  const p = s.parts[i]!;
  if (p.params[key] === value) return s;
  const parts = [...s.parts];
  parts[i] = { ...p, params: { ...p.params, [key]: value } };
  return { ...s, parts };
}

/** Bind one of a part's mounts to a target, replacing any existing binding
 *  for that same mount. */
export function bindPart(s: Sketch, id: PartId, binding: Binding): Sketch {
  const i = s.parts.findIndex((p) => p.id === id);
  if (i < 0) return s;
  const p = s.parts[i]!;
  const bindings = [...p.bindings.filter((b) => b.mount !== binding.mount), binding];
  const parts = [...s.parts];
  parts[i] = { ...p, bindings };
  return { ...s, parts };
}

export function unbindPart(s: Sketch, id: PartId, mount?: string): Sketch {
  const i = s.parts.findIndex((p) => p.id === id);
  if (i < 0) return s;
  const p = s.parts[i]!;
  const bindings = mount === undefined ? [] : p.bindings.filter((b) => b.mount !== mount);
  if (bindings.length === p.bindings.length) return s;
  const parts = [...s.parts];
  parts[i] = { ...p, bindings };
  return { ...s, parts };
}

export function deletePart(s: Sketch, id: PartId): Sketch {
  const parts = s.parts.filter((p) => p.id !== id);
  if (parts.length === s.parts.length) return s;
  // Anything bound *to* this part must let go.
  const cleaned = parts.map((p) => {
    const bindings = p.bindings.filter((b) => !(b.to.kind === 'part' && b.to.id === id));
    return bindings.length === p.bindings.length ? p : { ...p, bindings };
  });
  return { ...s, parts: cleaned };
}

// ---- Welds ---------------------------------------------------------------

export function addWeld(s: Sketch, a: NodeId, b: NodeId): Sketch {
  if (a === b || !s.nodes[a] || !s.nodes[b]) return s;
  const exists = s.welds.some(
    (w) => (w.a === a && w.b === b) || (w.a === b && w.b === a),
  );
  if (exists) return s;
  return { ...s, welds: [...s.welds, { a, b }] };
}

export function removeWeld(s: Sketch, a: NodeId, b: NodeId): Sketch {
  const welds = s.welds.filter(
    (w) => !((w.a === a && w.b === b) || (w.a === b && w.b === a)),
  );
  return welds.length === s.welds.length ? s : { ...s, welds };
}

// ---- Ordering and document-level ----------------------------------------

export function reorderTube(s: Sketch, id: TubeId, delta: number): Sketch {
  const i = s.tubes.findIndex((t) => t.id === id);
  if (i < 0) return s;
  const j = Math.max(0, Math.min(s.tubes.length - 1, i + delta));
  if (i === j) return s;
  const tubes = [...s.tubes];
  const [moved] = tubes.splice(i, 1);
  tubes.splice(j, 0, moved!);
  return { ...s, tubes };
}

export function reorderPart(s: Sketch, id: PartId, delta: number): Sketch {
  const i = s.parts.findIndex((p) => p.id === id);
  if (i < 0) return s;
  const j = Math.max(0, Math.min(s.parts.length - 1, i + delta));
  if (i === j) return s;
  const parts = [...s.parts];
  const [moved] = parts.splice(i, 1);
  parts.splice(j, 0, moved!);
  return { ...s, parts };
}

export function rename(s: Sketch, name: string): Sketch {
  return s.name === name ? s : { ...s, name };
}

/**
 * Re-root the sketch so `id` sits at the origin, translating everything else.
 * Used when the user promotes a different node to the datum — a
 * penny-farthing measures from the front hub, not a bottom bracket.
 */
export function setDatum(s: Sketch, id: NodeId): Sketch {
  const n = s.nodes[id];
  if (!n) return s;
  if (id === s.datum && n.p.x === 0 && n.p.y === 0) return s;
  const dx = -n.p.x;
  const dy = -n.p.y;
  const nodes: Record<string, SketchNode> = {};
  for (const [k, v] of Object.entries(s.nodes)) {
    nodes[k] = { ...v, p: { x: v.p.x + dx, y: v.p.y + dy } };
  }
  const parts = s.parts.map((p) => ({ ...p, p: { x: p.p.x + dx, y: p.p.y + dy } }));
  return { ...s, nodes, parts, datum: id };
}

export const stamp = touch;
