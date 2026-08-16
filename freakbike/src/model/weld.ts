/**
 * Weld resolution.
 *
 * A Weld records that two nodes are the same physical joint. It is stored
 * explicitly rather than inferred from coincident coordinates, because
 * inference breaks the moment the user drags one of the two nodes: the joint
 * would silently come apart, and the rigidity check would start seeing a
 * disconnected frame. Storing it means a drag *moves the joint*, which is what
 * the user meant.
 *
 * Welds form equivalence classes (union-find). One node in each class is the
 * representative, and every member is snapped to the representative's position
 * whenever the document changes.
 */

import type { NodeId, Sketch, SketchNode } from './doc';

export interface WeldGroups {
  /** node id -> representative node id */
  rep: Record<string, string>;
  /** representative id -> all member ids (including the representative) */
  members: Record<string, string[]>;
}

/**
 * Build the equivalence classes.
 *
 * The representative is chosen deterministically: a pinned node wins, then the
 * datum, then the lowest id. Determinism matters — a save/load round trip must
 * not shuffle which node's position survives.
 */
export function weldGroups(s: Sketch): WeldGroups {
  const parent: Record<string, string> = {};

  const find = (x: string): string => {
    let root = x;
    while (parent[root] !== undefined && parent[root] !== root) root = parent[root]!;
    // Path compression.
    let cur = x;
    while (parent[cur] !== undefined && parent[cur] !== cur) {
      const next = parent[cur]!;
      parent[cur] = root;
      cur = next;
    }
    return root;
  };

  for (const id of Object.keys(s.nodes)) parent[id] = id;

  for (const w of s.welds) {
    if (!(w.a in parent) || !(w.b in parent)) continue; // stale weld, ignore
    const ra = find(w.a);
    const rb = find(w.b);
    if (ra !== rb) parent[rb] = ra;
  }

  const groups: Record<string, string[]> = {};
  for (const id of Object.keys(s.nodes)) {
    const r = find(id);
    (groups[r] ??= []).push(id);
  }

  // Re-elect a stable representative per class and rewrite the map.
  const rep: Record<string, string> = {};
  const members: Record<string, string[]> = {};
  for (const ids of Object.values(groups)) {
    const sorted = [...ids].sort();
    const best =
      sorted.find((id) => s.nodes[id]?.pinned) ??
      (sorted.includes(s.datum) ? s.datum : undefined) ??
      sorted[0]!;
    members[best] = sorted;
    for (const id of sorted) rep[id] = best;
  }

  return { rep, members };
}

/**
 * Move every welded node onto its representative's position.
 *
 * Returns the same object when nothing moved, so callers can skip a store
 * update — this runs on every edit.
 */
export function applyWelds(s: Sketch): Sketch {
  if (s.welds.length === 0) return s;
  const { rep } = weldGroups(s);

  let changed = false;
  const nodes: Record<string, SketchNode> = {};
  for (const [id, n] of Object.entries(s.nodes)) {
    const r = rep[id]!;
    if (r === id) {
      nodes[id] = n;
      continue;
    }
    const target = s.nodes[r]!;
    if (n.p.x === target.p.x && n.p.y === target.p.y) {
      nodes[id] = n;
      continue;
    }
    nodes[id] = { ...n, p: { x: target.p.x, y: target.p.y } };
    changed = true;
  }
  return changed ? { ...s, nodes } : s;
}

/** True when a and b are the same joint. */
export function isWelded(s: Sketch, a: NodeId, b: NodeId): boolean {
  if (a === b) return true;
  const { rep } = weldGroups(s);
  return rep[a] !== undefined && rep[a] === rep[b];
}

/**
 * Drop welds that reference nodes which no longer exist, and self-welds.
 * Called after any deletion so stale entries never accumulate in a save file.
 */
export function pruneWelds(s: Sketch): Sketch {
  const kept = s.welds.filter((w) => w.a !== w.b && s.nodes[w.a] && s.nodes[w.b]);
  // Also de-duplicate unordered pairs.
  const seen = new Set<string>();
  const unique = kept.filter((w) => {
    const key = w.a < w.b ? `${w.a}|${w.b}` : `${w.b}|${w.a}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.length === s.welds.length ? s : { ...s, welds: unique };
}

/**
 * Connectivity classes treating welds as edges alongside tubes.
 *
 * The rigidity and "is this all one piece" checks both need this: two donor
 * frames stacked into a tall bike are only one structure *because* of the
 * welds joining them.
 */
export function connectedComponents(s: Sketch): string[][] {
  const adj: Record<string, string[]> = {};
  const link = (a: string, b: string): void => {
    (adj[a] ??= []).push(b);
    (adj[b] ??= []).push(a);
  };
  for (const id of Object.keys(s.nodes)) adj[id] ??= [];
  for (const t of s.tubes) {
    for (let i = 0; i < t.path.length - 1; i++) link(t.path[i]!, t.path[i + 1]!);
  }
  for (const w of s.welds) {
    if (s.nodes[w.a] && s.nodes[w.b]) link(w.a, w.b);
  }

  const seen = new Set<string>();
  const out: string[][] = [];
  for (const start of Object.keys(s.nodes).sort()) {
    if (seen.has(start)) continue;
    const comp: string[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of adj[cur] ?? []) {
        if (!seen.has(nb)) {
          seen.add(nb);
          stack.push(nb);
        }
      }
    }
    out.push(comp.sort());
  }
  return out;
}
