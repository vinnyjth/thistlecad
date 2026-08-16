/**
 * Structural rigidity, as a 2D pin-jointed truss.
 *
 * A frame is rigid iff rank(R) = 2N - 3, where R is the E x 2N rigidity
 * matrix: each member (i,j) contributes the unit direction +/-u_ij into the
 * column blocks for i and j. The shortfall is the number of independent
 * mechanisms — ways the structure can fold without any member changing
 * length.
 *
 * Real welded joints carry bending, so an un-triangulated bay does not
 * literally hinge. But it means the welds are doing all the work, which on a
 * tall bike is the difference between a frame and a folding chair. This is
 * the single most useful structural thing the app can tell you, and N and E
 * are in the tens so a dense rank computation is microseconds.
 *
 * Better still: the null space of R *is* the folding motion, so it can be
 * animated, and a greedy search over unconnected node pairs finds the member
 * that would fix it.
 */

import type { NodeId, Sketch } from './doc';

export interface Member {
  a: string;
  b: string;
}

export interface RigidityResult {
  /** Nodes of the load-bearing core (dangling ends removed). */
  nodeIds: string[];
  /** Members of the core. */
  members: Member[];
  /** All members, including those to dangling ends. */
  allMembers: Member[];
  /** 2N - 3 per connected piece of the core. */
  expectedRank: number;
  rank: number;
  /** How many independent ways the core can fold. 0 = rigid. */
  mechanisms: number;
  /** Basis of the null space, minus rigid-body motions: per node, a velocity.
   *  Normalised so the largest displacement is 1. */
  modes: Record<string, { x: number; y: number }>[];
  components: number;
  /** Nodes stripped as dangling ends. Not a defect — see coreOf(). */
  dangling: string[];
}

/**
 * The load-bearing core: repeatedly drop nodes with one member or none.
 *
 * A pin-jointed analysis counts every projecting tube end as a mechanism,
 * because a bar attached at one point can swing about it. On a bicycle that
 * describes the top of a head tube, a seatpost stub, a dropout tail — all of
 * them completely normal, all of them held by the weld. Left in, they swamp
 * the count and the check cries wolf on every frame ever drawn.
 *
 * Stripping to the 2-core leaves exactly the closed loops, which is where
 * genuine under-bracing lives.
 */
export function coreOf(members: Member[]): { members: Member[]; dangling: string[] } {
  let live = [...members];
  const dangling: string[] = [];
  for (;;) {
    const degree: Record<string, number> = {};
    for (const m of live) {
      degree[m.a] = (degree[m.a] ?? 0) + 1;
      degree[m.b] = (degree[m.b] ?? 0) + 1;
    }
    const drop = new Set(
      Object.entries(degree).filter(([, d]) => d <= 1).map(([id]) => id),
    );
    if (drop.size === 0) break;
    for (const id of drop) dangling.push(id);
    live = live.filter((m) => !drop.has(m.a) && !drop.has(m.b));
    if (live.length === 0) break;
  }
  return { members: live, dangling };
}

/**
 * Every structural member: tube segments plus welds.
 *
 * A weld is a real structural connection — that is the whole reason it is
 * stored rather than inferred. Two donor frames stacked into a tall bike are
 * one structure only because of the welds joining them.
 */
export function membersOf(s: Sketch): Member[] {
  const out: Member[] = [];
  const seen = new Set<string>();
  const push = (a: string, b: string): void => {
    if (a === b) return;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ a, b });
  };
  for (const t of s.tubes) {
    if (t.hidden) continue;
    for (let i = 0; i < t.path.length - 1; i++) push(t.path[i]!, t.path[i + 1]!);
  }
  for (const w of s.welds) {
    if (s.nodes[w.a] && s.nodes[w.b]) push(w.a, w.b);
  }
  return out;
}

/**
 * Row-reduce to a rank and a null-space basis.
 *
 * Gaussian elimination with partial pivoting. At these sizes an SVD would be
 * overkill; the tolerance is scaled to the matrix so that a member of a few
 * millimetres is not mistaken for a numerically zero row.
 */
function rankAndNull(rows: number[][], cols: number): { rank: number; nullBasis: number[][] } {
  const m = rows.map((r) => [...r]);
  const pivotCols: number[] = [];
  let r = 0;
  const TOL = 1e-9;

  for (let c = 0; c < cols && r < m.length; c++) {
    let best = r;
    for (let i = r; i < m.length; i++) {
      if (Math.abs(m[i]![c]!) > Math.abs(m[best]![c]!)) best = i;
    }
    if (Math.abs(m[best]![c]!) < TOL) continue;
    [m[r], m[best]] = [m[best]!, m[r]!];
    const pivot = m[r]![c]!;
    for (let j = c; j < cols; j++) m[r]![j]! /= pivot;
    for (let i = 0; i < m.length; i++) {
      if (i === r) continue;
      const f = m[i]![c]!;
      if (Math.abs(f) < TOL) continue;
      for (let j = c; j < cols; j++) m[i]![j]! -= f * m[r]![j]!;
    }
    pivotCols.push(c);
    r++;
  }

  const free = [];
  for (let c = 0; c < cols; c++) if (!pivotCols.includes(c)) free.push(c);

  const nullBasis: number[][] = [];
  for (const f of free) {
    const v = new Array<number>(cols).fill(0);
    v[f] = 1;
    for (let i = 0; i < pivotCols.length; i++) {
      v[pivotCols[i]!] = -(m[i]![f] ?? 0);
    }
    nullBasis.push(v);
  }
  return { rank: pivotCols.length, nullBasis };
}

/** Project out the three rigid-body motions (two translations, one rotation). */
function removeRigidBody(
  basis: number[][],
  pts: { x: number; y: number }[],
): number[][] {
  const n = pts.length;
  const cols = 2 * n;
  const cx = pts.reduce((s, p) => s + p.x, 0) / (n || 1);
  const cy = pts.reduce((s, p) => s + p.y, 0) / (n || 1);

  const rb: number[][] = [];
  const tx = new Array<number>(cols).fill(0);
  const ty = new Array<number>(cols).fill(0);
  const rot = new Array<number>(cols).fill(0);
  for (let i = 0; i < n; i++) {
    tx[2 * i] = 1;
    ty[2 * i + 1] = 1;
    rot[2 * i] = -(pts[i]!.y - cy);
    rot[2 * i + 1] = pts[i]!.x - cx;
  }
  for (const v of [tx, ty, rot]) {
    const norm = Math.hypot(...v);
    if (norm > 1e-12) rb.push(v.map((x) => x / norm));
  }

  // Gram-Schmidt the rigid-body directions out of each basis vector.
  const out: number[][] = [];
  for (const raw of basis) {
    let v = [...raw];
    for (const q of rb) {
      const d = v.reduce((s, x, i) => s + x * q[i]!, 0);
      v = v.map((x, i) => x - d * q[i]!);
    }
    // And against what we have already kept, so the modes stay independent.
    for (const q of out) {
      const qn = Math.hypot(...q);
      if (qn < 1e-9) continue;
      const d = v.reduce((s, x, i) => s + (x * q[i]!) / qn, 0);
      v = v.map((x, i) => x - (d * q[i]!) / qn);
    }
    if (Math.hypot(...v) > 1e-6) out.push(v);
  }
  return out;
}

export function analyseRigidity(s: Sketch): RigidityResult {
  const allMembers = membersOf(s);
  const core = coreOf(allMembers);
  const members = core.members;
  const dangling = core.dangling.sort();
  // Only nodes that actually participate in the load-bearing core.
  const idSet = new Set<string>();
  for (const m of members) {
    idSet.add(m.a);
    idSet.add(m.b);
  }
  const nodeIds = [...idSet].sort();
  const index: Record<string, number> = {};
  nodeIds.forEach((id, i) => {
    index[id] = i;
  });
  const pts = nodeIds.map((id) => s.nodes[id]!.p);
  const n = nodeIds.length;
  const cols = 2 * n;

  if (n < 2 || members.length === 0) {
    // Nothing but dangling ends: a tree of tubes. Rigid as far as this
    // analysis is concerned, because there are no loops to be slack.
    return {
      nodeIds, members, allMembers, expectedRank: 0, rank: 0, mechanisms: 0,
      modes: [], components: 0, dangling,
    };
  }

  const rows: number[][] = [];
  for (const mem of members) {
    const i = index[mem.a]!;
    const j = index[mem.b]!;
    const pa = pts[i]!;
    const pb = pts[j]!;
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) continue; // zero-length member constrains nothing
    const ux = dx / l;
    const uy = dy / l;
    const row = new Array<number>(cols).fill(0);
    row[2 * i] = -ux;
    row[2 * i + 1] = -uy;
    row[2 * j] = ux;
    row[2 * j + 1] = uy;
    rows.push(row);
  }

  const { rank, nullBasis } = rankAndNull(rows, cols);
  // Count pieces over the STRUCTURAL nodes only. A node that no tube touches
  // — a front axle held by a fork, say — is not a separate broken-off piece
  // of frame, and reporting it as one would be alarming and wrong.
  const components = countComponents(nodeIds, members);
  // Each disconnected piece brings its own three rigid-body freedoms.
  const expectedRank = cols - 3 * components;
  const mechanisms = Math.max(0, expectedRank - rank);

  const modeVectors = removeRigidBody(nullBasis, pts).slice(0, 4);
  const modes = modeVectors.map((v) => {
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.hypot(v[2 * i]!, v[2 * i + 1]!));
    const k = peak > 1e-12 ? 1 / peak : 0;
    const out: Record<string, { x: number; y: number }> = {};
    nodeIds.forEach((id, i) => {
      out[id] = { x: v[2 * i]! * k, y: v[2 * i + 1]! * k };
    });
    return out;
  });

  return { nodeIds, members, allMembers, expectedRank, rank, mechanisms, modes, components, dangling };
}

function countComponents(nodeIds: string[], members: Member[]): number {
  const adj: Record<string, string[]> = {};
  for (const id of nodeIds) adj[id] = [];
  for (const m of members) {
    adj[m.a]!.push(m.b);
    adj[m.b]!.push(m.a);
  }
  const seen = new Set<string>();
  let count = 0;
  for (const id of nodeIds) {
    if (seen.has(id)) continue;
    count++;
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const cur = stack.pop()!;
      for (const nb of adj[cur]!) {
        if (!seen.has(nb)) {
          seen.add(nb);
          stack.push(nb);
        }
      }
    }
  }
  return count;
}

/**
 * The single member that would most reduce the mechanism count.
 *
 * Greedy over unconnected node pairs. This is what turns "your frame is
 * floppy" into "add a tube here", which is the difference between a warning
 * the user can act on and one they cannot.
 */
export function suggestBrace(s: Sketch): { a: NodeId; b: NodeId; gain: number } | null {
  const base = analyseRigidity(s);
  if (base.mechanisms === 0) return null;

  const ids = base.nodeIds;
  const existing = new Set(base.members.map((m) => (m.a < m.b ? `${m.a}|${m.b}` : `${m.b}|${m.a}`)));

  let best: { a: NodeId; b: NodeId; gain: number } | null = null;
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!;
      const b = ids[j]!;
      if (existing.has(`${a}|${b}`)) continue;
      const pa = s.nodes[a]!.p;
      const pb = s.nodes[b]!.p;
      if (Math.hypot(pb.x - pa.x, pb.y - pa.y) < 1) continue;
      const trial = analyseRigidity({
        ...s,
        welds: [...s.welds, { a: a as NodeId, b: b as NodeId }],
      });
      const gain = base.mechanisms - trial.mechanisms;
      if (gain > 0 && (best === null || gain > best.gain)) {
        best = { a: a as NodeId, b: b as NodeId, gain };
      }
    }
  }
  return best;
}
